(function () {
  "use strict";

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "NAV", "FOOTER"]);
  const OUTER_SKIP_WIDGET_TAGS = new Set([
    "BODY", "HTML", "MAIN", "ARTICLE", "BUTTON", "A", "SUMMARY", "SPAN", "I", "QL-ICON"
  ]);
  const UI_BUTTON_RE = /^(play|pause|mute|unmute|fullscreen|exit fullscreen|close|continue|next|previous|back|submit|show transcript|hide transcript|transcript|transcripci[oó]n|captions|subtitles|settings|replay|skip)$/i;
  const TRANSCRIPT_ATTR_RE = /transcript|transcripci[oó]n/i;
  const TIME_STATUS_RE = /^\d{1,2}:\d{2}(?::\d{2})?\s*\/\s*\d{1,2}:\d{2}(?::\d{2})?$/;
  const VTT_TIMING_RE = /(?:(\d{1,2}):)?(\d{2}):(\d{2})\.\d{3}\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})\.\d{3}/;

  function normalizeText(text) {
    return (text || "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\s+([.,;:!?])/g, "$1")
      .replace(/\(\s+/g, "(")
      .replace(/\s+\)/g, ")");
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isFullscreenActive() {
    return Boolean(
      typeof document !== "undefined" &&
        (document.fullscreenElement || document.webkitFullscreenElement)
    );
  }

  function getAttr(el, name) {
    if (!el || typeof el.getAttribute !== "function") return "";
    return el.getAttribute(name) || "";
  }

  function getClassString(el) {
    return el && typeof el.className === "string" ? el.className : "";
  }

  function findAllNodes(root, predicate, results = []) {
    if (!root || root.nodeType !== 1) return results;
    if (SKIP_TAGS.has(root.tagName)) return results;
    if (root.shadowRoot) {
      for (const c of Array.from(root.shadowRoot.children || [])) {
        if (predicate(c)) results.push(c);
        findAllNodes(c, predicate, results);
      }
    }
    for (const c of Array.from(root.children || [])) {
      if (predicate(c)) results.push(c);
      findAllNodes(c, predicate, results);
    }
    return results;
  }

  function normalizeVideoUrl(rawUrl) {
    if (typeof rawUrl !== "string") return "";
    const trimmed = rawUrl.trim();
    if (!trimmed) return "";
    try {
      const u = new URL(trimmed);
      const host = u.hostname.toLowerCase();
      if (host.includes("youtube.com") || host.includes("youtube-nocookie.com")) {
        const embedMatch = u.pathname.match(/\/embed\/([A-Za-z0-9_-]{11})/);
        if (embedMatch) return `https://www.youtube.com/watch?v=${embedMatch[1]}`;
        const v = u.searchParams.get("v");
        if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) {
          return `https://www.youtube.com/watch?v=${v}`;
        }
      }
      if (host === "youtu.be") {
        const shortMatch = u.pathname.match(/\/([A-Za-z0-9_-]{11})/);
        if (shortMatch) return `https://www.youtube.com/watch?v=${shortMatch[1]}`;
      }
      return /^https?:\/\//i.test(trimmed) ? trimmed : "";
    } catch (_) {
      return "";
    }
  }

  function formatCueTimestamp(match) {
    const hours = match[1] ? parseInt(match[1], 10) : 0;
    const mins = match[2];
    const secs = match[3];
    if (hours > 0) {
      return `${String(hours).padStart(2, "0")}:${mins}:${secs}`;
    }
    return `${mins}:${secs}`;
  }

  function stripVttTags(text) {
    return normalizeText(text.replace(/<[^>]+>/g, " "));
  }

  /**
   * Parse WebVTT text into formatted Markdown cues or paragraphs.
   */
  function parseVtt(vttText, includeTimestamps = true) {
    if (typeof vttText !== "string" || !vttText.trim()) return "";

    const lines = vttText.replace(/\r\n?/g, "\n").split("\n");
    const cues = [];
    let currentTime = null;
    let buffer = [];
    let lastCueKey = "";

    const flushCue = () => {
      if (currentTime !== null && buffer.length > 0) {
        const text = stripVttTags(buffer.join(" "));
        if (text) {
          const key = `${currentTime}|${text}`;
          if (key !== lastCueKey) {
            lastCueKey = key;
            cues.push({ time: currentTime, text });
          }
        }
      }
      currentTime = null;
      buffer = [];
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        flushCue();
        continue;
      }
      if (/^WEBVTT/i.test(line) || /^(NOTE|STYLE|REGION)\b/i.test(line)) {
        continue;
      }
      const timingMatch = line.match(VTT_TIMING_RE);
      if (timingMatch) {
        flushCue();
        currentTime = formatCueTimestamp(timingMatch);
        continue;
      }
      if (currentTime !== null) {
        buffer.push(line);
      }
    }
    flushCue();

    if (cues.length === 0) return "";

    if (includeTimestamps) {
      return cues.map((c) => `- **${c.time}** — ${c.text}`).join("\n");
    }

    const paragraphs = [];
    let pBuf = [];
    for (const cue of cues) {
      pBuf.push(cue.text);
      if (pBuf.length >= 4 || (/[.!?]$/.test(cue.text) && pBuf.length >= 2)) {
        paragraphs.push(pBuf.join(" "));
        pBuf = [];
      }
    }
    if (pBuf.length > 0) {
      paragraphs.push(pBuf.join(" "));
    }
    return paragraphs.join("\n\n");
  }

  function isUiOnlyText(text) {
    if (!text) return true;
    if (TIME_STATUS_RE.test(text)) return true;
    if (UI_BUTTON_RE.test(text)) return true;
    return false;
  }

  function getDirectOrInlineText(el, { preserveLinks = false } = {}) {
    const parts = [];
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        parts.push(node.nodeValue || "");
        return;
      }
      if (node.nodeType !== 1) return;
      if (SKIP_TAGS.has(node.tagName)) return;

      if (preserveLinks && node.tagName === "A") {
        const rawHref = (getAttr(node, "href") || node.href || "").trim();
        const linkText = getDirectOrInlineText(node, { preserveLinks: false });
        if (/^https?:\/\//i.test(rawHref) && linkText) {
          parts.push(`[${linkText}](${rawHref})`);
          return;
        }
      }

      if (node.shadowRoot) {
        for (const c of node.shadowRoot.childNodes) walk(c);
      }
      for (const c of node.childNodes) walk(c);
    };
    walk(el);
    return normalizeText(parts.join(" "));
  }

  function formatTable(tableEl) {
    const rows = Array.from(tableEl.querySelectorAll("tr"));
    if (rows.length === 0) return "";

    const matrix = rows
      .map((tr) =>
        Array.from(tr.querySelectorAll("th, td")).map((cell) =>
          getDirectOrInlineText(cell, { preserveLinks: true }).replace(/\|/g, "\\|")
        )
      )
      .filter((r) => r.length > 0 && r.some((c) => c.length > 0));

    if (matrix.length === 0) return "";

    const colCount = Math.max(...matrix.map((r) => r.length));
    const padRow = (r) => {
      const copy = r.slice();
      while (copy.length < colCount) copy.push("");
      return `| ${copy.join(" | ")} |`;
    };

    const header = padRow(matrix[0]);
    const sep = `| ${Array(colCount).fill("---").join(" | ")} |`;
    const body = matrix.slice(1).map(padRow);
    return [header, sep, ...body].join("\n");
  }

  function formatVideoTranscriptSection(transcriptBody, src = "") {
    const parts = ["---", "", "### Transcript del video"];
    if (src) {
      parts.push("", `> Video: ${src}`);
    }
    parts.push("", transcriptBody, "", "---");
    return parts.join("\n");
  }

  async function extractVideoBlock(videoEl, includeTimestamps) {
    const rawSrc = videoEl.currentSrc || videoEl.getAttribute("src") || "";
    const src = normalizeVideoUrl(rawSrc) || rawSrc;

    const tracks = Array.from(videoEl.querySelectorAll("track"));
    const subTrack =
      tracks.find((t) => /^(subtitles|captions)$/i.test(t.kind || "") && t.src) ||
      tracks.find((t) => t.src);

    if (subTrack && subTrack.src) {
      try {
        const resp = await fetch(subTrack.src);
        if (resp.ok) {
          const vtt = await resp.text();
          const parsed = parseVtt(vtt, includeTimestamps);
          if (parsed) {
            return { markdown: formatVideoTranscriptSection(parsed, src), hasSubtitles: true };
          }
        }
      } catch (_) {
        // Ignore CORS/fetch failures on subtitle track
      }
    }

    if (videoEl.textTracks && videoEl.textTracks.length > 0) {
      for (const tt of Array.from(videoEl.textTracks)) {
        const cues = tt.cues ? Array.from(tt.cues) : [];
        if (cues.length > 0) {
          const lines = cues
            .map((c) => {
              const txt = stripVttTags(c.text || "");
              if (!txt) return "";
              if (includeTimestamps && typeof c.startTime === "number") {
                const mins = String(Math.floor(c.startTime / 60)).padStart(2, "0");
                const secs = String(Math.floor(c.startTime % 60)).padStart(2, "0");
                return `- **${mins}:${secs}** — ${txt}`;
              }
              return txt;
            })
            .filter(Boolean);
          if (lines.length > 0) {
            const body = lines.join(includeTimestamps ? "\n" : "\n\n");
            return {
              markdown: formatVideoTranscriptSection(body, src),
              hasSubtitles: true
            };
          }
        }
      }
    }

    const title = videoEl.getAttribute("title") || videoEl.getAttribute("aria-label") || "";
    const label = title ? `Video embebido: ${title}` : "Video embebido";
    return {
      markdown: src ? `> *${label}* ([fuente](${src}))` : `> *${label}*`,
      hasSubtitles: false
    };
  }

  function isVideoIframe(iframeEl) {
    const src = iframeEl.getAttribute("src") || "";
    return /(youtube\.com|youtu\.be|vimeo\.com|brightcove|jwplayer|wistia)/i.test(src);
  }

  function hasBlockChildren(el) {
    const blockTags = new Set([
      "H1", "H2", "H3", "H4", "H5", "H6",
      "P", "UL", "OL", "BLOCKQUOTE", "TABLE", "VIDEO", "IFRAME",
      "SECTION", "ARTICLE", "MAIN", "DIV"
    ]);
    for (const child of el.children || []) {
      if (blockTags.has(child.tagName)) return true;
      if (child.shadowRoot) return true;
    }
    return false;
  }

  function isTranscriptContainer(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (
      tag === "BUTTON" ||
      tag === "A" ||
      tag === "SUMMARY" ||
      tag === "BODY" ||
      tag === "HTML" ||
      tag === "MAIN" ||
      tag === "ARTICLE"
    ) {
      return false;
    }

    if (tag === "DETAILS") {
      const summary = el.querySelector && el.querySelector("summary");
      if (summary && TRANSCRIPT_ATTR_RE.test(getDirectOrInlineText(summary))) {
        return true;
      }
    }

    const id = el.id || "";
    const cls = getClassString(el);
    const aria = getAttr(el, "aria-label");
    return TRANSCRIPT_ATTR_RE.test(`${id} ${cls} ${aria}`);
  }

  function isFlipcardContainer(el) {
    if (!el || el.nodeType !== 1 || OUTER_SKIP_WIDGET_TAGS.has(el.tagName)) return false;
    const cls = getClassString(el);
    const id = el.id || "";
    return /flip-?card/i.test(`${cls} ${id}`);
  }

  function isTabsContainer(el) {
    if (!el || el.nodeType !== 1 || OUTER_SKIP_WIDGET_TAGS.has(el.tagName)) return false;
    const directChildren = Array.from(el.children || []);
    const hasDirectTablist = directChildren.some(
      (c) => getAttr(c, "role") === "tablist" || /tablist/i.test(getClassString(c))
    );
    if (hasDirectTablist) return true;

    const cls = getClassString(el);
    if (/\btabs?\b/i.test(cls)) {
      const tablists = findAllNodes(el, (c) => getAttr(c, "role") === "tablist");
      const tabs = findAllNodes(el, (c) => getAttr(c, "role") === "tab");
      return tablists.length > 0 || tabs.length >= 2;
    }
    return false;
  }

  function isCarouselContainer(el) {
    if (!el || el.nodeType !== 1 || OUTER_SKIP_WIDGET_TAGS.has(el.tagName)) return false;
    if (getAttr(el, "aria-roledescription") === "carousel") return true;
    const cls = getClassString(el);
    const id = el.id || "";
    if (!/(carousel|slider|narrative)/i.test(`${cls} ${id}`)) return false;
    // Avoid matching small inner controls/tracks inside a parent carousel
    if (/(track|dots|indicators|controls|arrows|nav|btn|button|item|slide)/i.test(cls)) {
      return false;
    }
    return true;
  }

  function isAccordionContainer(el) {
    if (!el || el.nodeType !== 1 || OUTER_SKIP_WIDGET_TAGS.has(el.tagName)) return false;
    const cls = getClassString(el);
    const id = el.id || "";
    if (/(accordion-item|accordion-header|accordion-body|accordion-panel)/i.test(cls)) {
      return false;
    }
    if (/accordion/i.test(`${cls} ${id}`)) return true;
    return false;
  }

  function isProgressiveContainer(el) {
    if (!el || el.nodeType !== 1 || OUTER_SKIP_WIDGET_TAGS.has(el.tagName)) return false;
    const cls = getClassString(el);
    const id = el.id || "";
    if (!/(flowchart|timeline|step-?by-?step|stepper|process|reveal|progressive|branching)/i.test(`${cls} ${id}`)) {
      return false;
    }
    if (/(item|btn|button|icon|header|body|text|title)/i.test(cls)) {
      return false;
    }
    return true;
  }

  function isInsideExcludedControl(el, stopAt) {
    let cur = el ? el.parentElement : null;
    while (cur && cur !== stopAt) {
      if (
        cur.tagName === "NAV" ||
        cur.tagName === "HEADER" ||
        cur.tagName === "FOOTER" ||
        getAttr(cur, "role") === "tablist" ||
        isCarouselContainer(cur) ||
        isTranscriptContainer(cur)
      ) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  async function expandRevealButtonsInRoot(rootEl) {
    const buttons = findAllNodes(rootEl, (c) => {
      if (c.tagName !== "BUTTON" && getAttr(c, "role") !== "button") return false;
      if (c.hidden || c.disabled || getAttr(c, "aria-disabled") === "true") return false;
      if (isInsideExcludedControl(c, rootEl)) return false;

      const cls = getClassString(c);
      const aria = getAttr(c, "aria-label");
      const title = getAttr(c, "title");
      const text = getDirectOrInlineText(c);
      const combined = `${cls} ${aria} ${title} ${text}`;

      if (/(prev|back|close|transcript|play|pause|mute|fullscreen|settings|submit|feedback)/i.test(combined)) {
        return false;
      }
      return (
        /^(continue|next|show more|reveal|next step|reveal next|arrow_downward|expand_more)$/i.test(text || aria) ||
        /(reveal-btn|continue-btn|next-step|flowchart.*btn|down-arrow|arrow-down)/i.test(combined)
      );
    });

    for (const btn of buttons) {
      if (typeof btn.click !== "function") continue;
      let prevLen = getDirectOrInlineText(rootEl).length;
      let stagnant = 0;
      for (let i = 0; i < 12; i++) {
        if (btn.hidden || btn.disabled || getAttr(btn, "aria-disabled") === "true") break;
        btn.click();
        await wait(160);
        const curLen = getDirectOrInlineText(rootEl).length;
        if (curLen <= prevLen) {
          stagnant += 1;
          if (stagnant >= 2) break;
        } else {
          stagnant = 0;
          prevLen = curLen;
        }
      }
    }
  }

  function formatDuplicatedLeadText(text) {
    const m = text.match(/^(.{2,45}?)\s+\1\s+(.+)$/i);
    if (m) {
      return `**${m[1].trim()}:** ${m[2].trim()}`;
    }
    return text;
  }

  function collectLeafTexts(rootEl) {
    const parts = [];
    const seen = new Set();
    const walkLeaves = (node) => {
      if (!node || node.nodeType !== 1 || SKIP_TAGS.has(node.tagName)) return;
      if (node.tagName === "BUTTON") {
        const b = getDirectOrInlineText(node);
        if (isUiOnlyText(b)) return;
      }
      const children = Array.from(node.children || []);
      if (children.length === 0 || !hasBlockChildren(node)) {
        const txt = getDirectOrInlineText(node, { preserveLinks: true });
        if (txt && !isUiOnlyText(txt)) {
          const key = txt.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            parts.push(txt);
          }
          return;
        }
      }
      if (node.shadowRoot) {
        for (const c of Array.from(node.shadowRoot.children || [])) walkLeaves(c);
      }
      for (const c of children) walkLeaves(c);
    };
    walkLeaves(rootEl);
    return parts;
  }

  /**
   * Convert DOM tree (including open shadowRoots, widgets, and embedded videos) to Markdown.
   */
  async function extractDomToMarkdown(
    rootEl,
    { includeTimestamps = true, allowInteractiveClick = false } = {}
  ) {
    if (!rootEl) {
      return { markdownBody: "", wordCount: 0, videoCount: 0, subtitleCount: 0 };
    }

    if (allowInteractiveClick && !isFullscreenActive()) {
      await expandRevealButtonsInRoot(rootEl);
    }

    const blocks = [];
    let lastBlock = "";
    let videoCount = 0;
    let subtitleCount = 0;
    const visitedProgressive = new Set();

    const createPusher = (targetList) => {
      let localLast = "";
      return (text) => {
        const cleaned = (text || "").trim();
        if (!cleaned || cleaned === localLast) return;
        localLast = cleaned;
        if (targetList === blocks) {
          if (cleaned === lastBlock) return;
          lastBlock = cleaned;
        }
        targetList.push(cleaned);
      };
    };

    const pushMainBlock = createPusher(blocks);

    const extractSubtreeBlocks = async (el, insideTranscript = false, ignoreHidden = true) => {
      const subBlocks = [];
      const pushSub = createPusher(subBlocks);
      if (el.shadowRoot) {
        for (const child of Array.from(el.shadowRoot.children || [])) {
          await walk(child, pushSub, insideTranscript, ignoreHidden);
        }
      }
      for (const child of Array.from(el.children || [])) {
        await walk(child, pushSub, insideTranscript, ignoreHidden);
      }
      if (subBlocks.length === 0) {
        const fallback = getDirectOrInlineText(el, { preserveLinks: true });
        if (fallback && !isUiOnlyText(fallback)) {
          pushSub(fallback);
        }
      }
      return subBlocks.join("\n\n");
    };

    const extractFlipcards = (container, pushBlock) => {
      let cards = findAllNodes(container, (c) => {
        if (c.tagName === "LI") return true;
        const cls = getClassString(c);
        return /(flip-?card-item|flipcard__item|card-item|\bcard\b)/i.test(cls);
      });
      // Keep top-most matching card elements (no nested card inside card)
      const cardSet = new Set(cards);
      cards = cards.filter((c) => {
        let p = c.parentElement;
        while (p && p !== container) {
          if (cardSet.has(p)) return false;
          p = p.parentElement;
        }
        return true;
      });
      if (cards.length === 0) {
        cards = Array.from(container.children || []).filter(
          (c) => !SKIP_TAGS.has(c.tagName)
        );
      }
      if (cards.length === 0) return false;

      const listLines = [];
      const multiBlocks = [];

      for (const card of cards) {
        const parts = collectLeafTexts(card);
        if (parts.length === 0) continue;
        if (parts.length === 1) {
          const formatted = formatDuplicatedLeadText(parts[0]);
          listLines.push(`- ${formatted}`);
        } else {
          const title = parts[0];
          const bodyParts = parts.slice(1).filter((p) => p.toLowerCase() !== title.toLowerCase());
          if (bodyParts.length === 0) {
            listLines.push(`- **${title}**`);
          } else if (bodyParts.length === 1 && !bodyParts[0].includes("\n")) {
            listLines.push(`- **${title}:** ${bodyParts[0]}`);
          } else {
            multiBlocks.push(`#### ${title}\n\n${bodyParts.join("\n\n")}`);
          }
        }
      }

      if (listLines.length === 0 && multiBlocks.length === 0) return false;
      if (listLines.length > 0) pushBlock(listLines.join("\n"));
      for (const mb of multiBlocks) pushBlock(mb);
      return true;
    };

    const extractTabs = async (container, pushBlock, insideTranscript) => {
      const tabs = findAllNodes(container, (c) => getAttr(c, "role") === "tab");
      const panels = findAllNodes(container, (c) => getAttr(c, "role") === "tabpanel");
      if (tabs.length === 0) return false;

      if (panels.length >= tabs.length && panels.length > 0) {
        for (let i = 0; i < tabs.length; i++) {
          const label = getDirectOrInlineText(tabs[i]) || `Tab ${i + 1}`;
          const body = await extractSubtreeBlocks(panels[i], insideTranscript, true);
          if (body) {
            pushBlock(`#### ${label}\n\n${body}`);
          }
        }
        return true;
      }

      // Dynamic React tabs: click through each tab only when interactive clicking is explicitly allowed
      if (!allowInteractiveClick || isFullscreenActive()) return false;

      const originalActive = tabs.find((t) => getAttr(t, "aria-selected") === "true") || tabs[0];
      let extractedAny = false;
      for (let i = 0; i < tabs.length; i++) {
        const tab = tabs[i];
        const label = getDirectOrInlineText(tab) || `Tab ${i + 1}`;
        if (typeof tab.click === "function") {
          tab.click();
          await wait(120);
        }
        const activePanels = findAllNodes(
          container,
          (c) => getAttr(c, "role") === "tabpanel" && !c.hidden
        );
        const panel = activePanels[0] || panels[i] || panels[0];
        if (panel) {
          const body = await extractSubtreeBlocks(panel, insideTranscript, true);
          if (body) {
            pushBlock(`#### ${label}\n\n${body}`);
            extractedAny = true;
          }
        }
      }
      if (originalActive && typeof originalActive.click === "function") {
        originalActive.click();
      }
      return extractedAny;
    };

    const extractCarousel = async (container, pushBlock, insideTranscript) => {
      let slides = findAllNodes(container, (c) => {
        const cls = getClassString(c);
        if (/cloned/i.test(cls)) return false;
        const role = getAttr(c, "role");
        const roledesc = getAttr(c, "aria-roledescription");
        return (
          role === "group" ||
          roledesc === "slide" ||
          /(^|[-_ ])(slide|carousel-item|narrative-item)($|[-_ ])/i.test(cls)
        );
      });

      const slideSet = new Set(slides);
      slides = slides.filter((s) => {
        let p = s.parentElement;
        while (p && p !== container) {
          if (slideSet.has(p)) return false;
          p = p.parentElement;
        }
        return true;
      });

      const seenBodies = new Set();
      const emitSlide = (body, idx) => {
        const trimmed = (body || "").trim();
        if (!trimmed || seenBodies.has(trimmed)) return false;
        seenBodies.add(trimmed);
        if (/^#{2,4}\s/.test(trimmed)) {
          pushBlock(trimmed);
        } else {
          pushBlock(`#### Slide ${idx + 1}\n\n${trimmed}`);
        }
        return true;
      };

      let count = 0;
      if (slides.length >= 2) {
        for (let i = 0; i < slides.length; i++) {
          const body = await extractSubtreeBlocks(slides[i], insideTranscript, true);
          if (emitSlide(body, count)) count += 1;
        }
        return count > 0;
      }

      if (!allowInteractiveClick || isFullscreenActive()) {
        // Read-only fallback: extract whatever slide content is currently visible without clicking arrows/dots
        if (slides.length === 1) {
          const body = await extractSubtreeBlocks(slides[0], insideTranscript, true);
          if (emitSlide(body, 0)) return true;
        }
        return false;
      }

      // Dynamic single-slide carousel: step via dots or Next button (only during explicit extraction)
      const dots = findAllNodes(container, (c) => {
        if (c.tagName !== "BUTTON" && getAttr(c, "role") !== "tab") return false;
        const cls = getClassString(c);
        const aria = getAttr(c, "aria-label");
        return /(dot|indicator)/i.test(cls) || /slide/i.test(aria);
      });

      if (dots.length >= 2) {
        const origDot = dots.find((d) => getAttr(d, "aria-selected") === "true") || dots[0];
        for (let i = 0; i < Math.min(dots.length, 15); i++) {
          if (typeof dots[i].click === "function") {
            dots[i].click();
            await wait(150);
          }
          const currentSlides = findAllNodes(
            container,
            (c) =>
              getAttr(c, "aria-roledescription") === "slide" ||
              /(slide|narrative-item)/i.test(getClassString(c))
          );
          const target = currentSlides[0] || container;
          const body = await extractSubtreeBlocks(target, insideTranscript, true);
          if (emitSlide(body, count)) count += 1;
        }
        if (origDot && typeof origDot.click === "function") origDot.click();
        return count > 0;
      }

      const nextBtn = findAllNodes(container, (c) => {
        if (c.tagName !== "BUTTON" && getAttr(c, "role") !== "button") return false;
        const cls = getClassString(c);
        const aria = getAttr(c, "aria-label");
        return /\bnext\b/i.test(`${cls} ${aria}`);
      })[0];

      if (nextBtn && typeof nextBtn.click === "function") {
        for (let i = 0; i < 15; i++) {
          const currentSlides = findAllNodes(
            container,
            (c) =>
              getAttr(c, "aria-roledescription") === "slide" ||
              /(slide|narrative-item)/i.test(getClassString(c))
          );
          const target = currentSlides[0] || container;
          const body = await extractSubtreeBlocks(target, insideTranscript, true);
          const isNew = emitSlide(body, count);
          if (isNew) count += 1;
          if (nextBtn.disabled || getAttr(nextBtn, "aria-disabled") === "true") break;
          nextBtn.click();
          await wait(150);
          if (!isNew && i > 0) break;
        }
        return count > 0;
      }

      return false;
    };

    const extractAccordion = async (container, pushBlock, insideTranscript) => {
      const triggers = findAllNodes(
        container,
        (c) => getAttr(c, "aria-expanded") === "true" || getAttr(c, "aria-expanded") === "false"
      );
      if (triggers.length === 0) return false;

      let extractedAny = false;
      for (const trigger of triggers) {
        const title = getDirectOrInlineText(trigger);
        if (!title || isUiOnlyText(title)) continue;

        const controlsId = getAttr(trigger, "aria-controls");
        let panel = null;
        if (controlsId && container.ownerDocument) {
          panel = container.ownerDocument.getElementById(controlsId);
        }
        if (!panel && trigger.parentElement) {
          panel =
            trigger.nextElementSibling ||
            trigger.parentElement.nextElementSibling ||
            null;
        }

        const wasCollapsed = getAttr(trigger, "aria-expanded") === "false";
        if (
          !panel &&
          allowInteractiveClick &&
          !isFullscreenActive() &&
          wasCollapsed &&
          typeof trigger.click === "function"
        ) {
          trigger.click();
          await wait(100);
          if (controlsId && container.ownerDocument) {
            panel = container.ownerDocument.getElementById(controlsId);
          }
          if (!panel && trigger.parentElement) {
            panel = trigger.nextElementSibling || trigger.parentElement.nextElementSibling || null;
          }
        }

        if (panel) {
          const body = await extractSubtreeBlocks(panel, insideTranscript, true);
          if (body) {
            pushBlock(`#### ${title}\n\n${body}`);
            extractedAny = true;
          }
        }

        if (
          allowInteractiveClick &&
          !isFullscreenActive() &&
          wasCollapsed &&
          getAttr(trigger, "aria-expanded") === "true" &&
          typeof trigger.click === "function"
        ) {
          trigger.click();
        }
      }
      return extractedAny;
    };

    const extractProgressive = async (container, pushBlock, insideTranscript) => {
      if (visitedProgressive.has(container)) return false;
      visitedProgressive.add(container);

      if (allowInteractiveClick && !isFullscreenActive()) {
        const revealBtn = findAllNodes(container, (c) => {
          if (c.tagName !== "BUTTON" && getAttr(c, "role") !== "button") return false;
          if (c.hidden || c.disabled || getAttr(c, "aria-disabled") === "true") return false;
          const cls = getClassString(c);
          const aria = getAttr(c, "aria-label");
          const title = getAttr(c, "title");
          const text = getDirectOrInlineText(c);
          const combined = `${cls} ${aria} ${title} ${text}`;
          if (/(prev|back|close|transcript|play|pause|mute|fullscreen)/i.test(combined)) {
            return false;
          }
          return /(next|reveal|continue|more|expand|down|arrow|step|show)/i.test(combined);
        })[0];

        if (revealBtn && typeof revealBtn.click === "function") {
          let prevLen = getDirectOrInlineText(container).length;
          let stagnant = 0;
          for (let i = 0; i < 15; i++) {
            if (revealBtn.hidden || revealBtn.disabled || getAttr(revealBtn, "aria-disabled") === "true") {
              break;
            }
            revealBtn.click();
            await wait(160);
            const curLen = getDirectOrInlineText(container).length;
            if (curLen <= prevLen) {
              stagnant += 1;
              if (stagnant >= 2) break;
            } else {
              stagnant = 0;
              prevLen = curLen;
            }
          }
        }
      }

      const body = await extractSubtreeBlocks(container, insideTranscript, true);
      if (body) {
        pushBlock(body);
        return true;
      }
      return false;
    };

    const walk = async (node, pushBlock, insideTranscript = false, ignoreHidden = false) => {
      if (!node || node.nodeType !== 1) return;
      const tag = node.tagName;
      if (SKIP_TAGS.has(tag)) return;
      if (!ignoreHidden) {
        if (getAttr(node, "aria-hidden") === "true") return;
        if (node.hidden) return;
      }

      if (!insideTranscript && isTranscriptContainer(node)) {
        const transcriptBlocks = [];
        const pushTranscriptBlock = createPusher(transcriptBlocks);

        if (node.shadowRoot) {
          for (const child of Array.from(node.shadowRoot.children)) {
            await walk(child, pushTranscriptBlock, true, true);
          }
        }
        for (const child of Array.from(node.children || [])) {
          if (tag === "DETAILS" && child.tagName === "SUMMARY") continue;
          await walk(child, pushTranscriptBlock, true, true);
        }

        if (transcriptBlocks.length > 0) {
          subtitleCount += 1;
          pushMainBlock(formatVideoTranscriptSection(transcriptBlocks.join("\n\n")));
        }
        return;
      }

      if (isFlipcardContainer(node)) {
        if (extractFlipcards(node, pushBlock)) return;
      }

      if (isTabsContainer(node)) {
        if (await extractTabs(node, pushBlock, insideTranscript)) return;
      }

      if (isCarouselContainer(node)) {
        if (await extractCarousel(node, pushBlock, insideTranscript)) return;
      }

      if (isAccordionContainer(node)) {
        if (await extractAccordion(node, pushBlock, insideTranscript)) return;
      }

      if (isProgressiveContainer(node)) {
        if (await extractProgressive(node, pushBlock, insideTranscript)) return;
      }

      if (tag === "BUTTON" || (insideTranscript && tag === "SUMMARY")) {
        const btnText = getDirectOrInlineText(node);
        if (isUiOnlyText(btnText)) return;
      }

      if (/^H[1-4]$/.test(tag)) {
        const text = getDirectOrInlineText(node);
        if (text && !isUiOnlyText(text)) {
          const level = Math.min(4, Math.max(2, parseInt(tag[1], 10) + 1));
          pushBlock(`${"#".repeat(level)} ${text}`);
        }
        return;
      }

      if (tag === "P") {
        const text = getDirectOrInlineText(node, { preserveLinks: true });
        if (text && !isUiOnlyText(text)) {
          pushBlock(text);
        }
        return;
      }

      if (tag === "BLOCKQUOTE") {
        const text = getDirectOrInlineText(node, { preserveLinks: true });
        if (text && !isUiOnlyText(text)) {
          pushBlock(`> ${text}`);
        }
        return;
      }

      if (tag === "UL" || tag === "OL") {
        const items = Array.from(node.children)
          .filter((c) => c.tagName === "LI")
          .map((li, idx) => {
            const rawText = getDirectOrInlineText(li, { preserveLinks: true });
            if (!rawText || isUiOnlyText(rawText)) return "";
            const text = formatDuplicatedLeadText(rawText);
            return tag === "OL" ? `${idx + 1}. ${text}` : `- ${text}`;
          })
          .filter(Boolean);
        if (items.length > 0) {
          pushBlock(items.join("\n"));
        }
        return;
      }

      if (tag === "TABLE") {
        const tbl = formatTable(node);
        if (tbl) pushBlock(tbl);
        return;
      }

      if (tag === "VIDEO") {
        videoCount += 1;
        const vid = await extractVideoBlock(node, includeTimestamps);
        if (vid.hasSubtitles) subtitleCount += 1;
        pushBlock(vid.markdown);
        return;
      }

      if (tag === "IFRAME") {
        if (isVideoIframe(node)) {
          videoCount += 1;
          const rawSrc = getAttr(node, "src");
          const src = normalizeVideoUrl(rawSrc) || rawSrc;
          const title = getAttr(node, "title") || "Video embebido";
          pushBlock(src ? `> [${title}](${src})` : `> *${title}*`);
        }
        return;
      }

      if (node.shadowRoot) {
        for (const child of Array.from(node.shadowRoot.children)) {
          await walk(child, pushBlock, insideTranscript, ignoreHidden);
        }
      }

      const children = Array.from(node.children || []);
      if (children.length === 0 || !hasBlockChildren(node)) {
        const leafText = getDirectOrInlineText(node, { preserveLinks: true });
        if (leafText && !isUiOnlyText(leafText) && leafText.length >= 20) {
          pushBlock(leafText);
          return;
        }
      }

      for (const child of children) {
        await walk(child, pushBlock, insideTranscript, ignoreHidden);
      }
    };

    await walk(rootEl, pushMainBlock, false, false);

    const markdownBody = blocks.join("\n\n");
    const wordCount = markdownBody
      ? markdownBody.split(/\s+/).filter(Boolean).length
      : 0;

    return { markdownBody, wordCount, videoCount, subtitleCount };
  }

  // Browser iframe runtime
  if (typeof window !== "undefined" && typeof document !== "undefined" && window !== window.top) {
    let lastPostedSig = "";
    let debounceTimer = null;
    let currentIncludeTimestamps = true;
    let isExtracting = false;
    let ignoreMutationsUntil = 0;
    const interactedUrls = new Set();

    async function extractAndPost(force = false, allowClick = false) {
      if (isExtracting || isFullscreenActive()) return;
      isExtracting = true;
      const canClickNow = allowClick && !isFullscreenActive() && !interactedUrls.has(location.href);
      if (canClickNow) {
        interactedUrls.add(location.href);
      }
      try {
        const rootEl = document.querySelector("main, article, [role='main']") || document.body;
        const result = await extractDomToMarkdown(rootEl, {
          includeTimestamps: currentIncludeTimestamps,
          allowInteractiveClick: canClickNow
        });
        if (!result.markdownBody || result.wordCount < 5) return;

        const sig = `${location.href}|${result.wordCount}|${result.videoCount}|${result.markdownBody.slice(0, 120)}`;
        if (!force && sig === lastPostedSig) return;
        lastPostedSig = sig;

        window.top.postMessage(
          {
            source: "CTD_HTML_BUNDLE",
            type: "BUNDLE_CONTENT",
            payload: {
              frameUrl: location.href,
              ...result
            }
          },
          "*"
        );
      } finally {
        if (canClickNow) {
          ignoreMutationsUntil = Date.now() + 2500;
        }
        isExtracting = false;
      }
    }

    function scheduleExtract() {
      if (isExtracting || isFullscreenActive() || Date.now() < ignoreMutationsUntil) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        extractAndPost(false, false).catch(() => {});
      }, 1000);
    }

    window.addEventListener("message", (event) => {
      if (event.data?.source === "CTD_HOST" && event.data?.type === "REQUEST_BUNDLE_EXTRACT") {
        if (typeof event.data.includeTimestamps === "boolean") {
          currentIncludeTimestamps = event.data.includeTimestamps;
        }
        extractAndPost(true, true).catch(() => {});
      }
    });

    window.addEventListener("hashchange", scheduleExtract);

    const observer = new MutationObserver(scheduleExtract);
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }

    setTimeout(() => {
      extractAndPost(false, false).catch(() => {});
    }, 1000);
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { parseVtt, extractDomToMarkdown };
  }
})();
