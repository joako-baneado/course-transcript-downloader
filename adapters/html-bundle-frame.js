(function () {
  "use strict";

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "NAV", "FOOTER"]);
  const UI_BUTTON_RE = /^(play|pause|mute|unmute|fullscreen|exit fullscreen|close|continue|next|previous|back|submit|show transcript|hide transcript|captions|subtitles|settings|replay|skip)$/i;
  const TIME_STATUS_RE = /^\d{1,2}:\d{2}(?::\d{2})?\s*\/\s*\d{1,2}:\d{2}(?::\d{2})?$/;
  const VTT_TIMING_RE = /(?:(\d{1,2}):)?(\d{2}):(\d{2})\.\d{3}\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})\.\d{3}/;

  function normalizeText(text) {
    return (text || "").replace(/\s+/g, " ").trim();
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

  function getDirectOrInlineText(el) {
    const parts = [];
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        parts.push(node.nodeValue || "");
        return;
      }
      if (node.nodeType !== 1) return;
      if (SKIP_TAGS.has(node.tagName)) return;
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
          getDirectOrInlineText(cell).replace(/\|/g, "\\|")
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

  async function extractVideoBlock(videoEl, includeTimestamps) {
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
            return { markdown: `### Video\n\n${parsed}`, hasSubtitles: true };
          }
        }
      } catch (_) {}
    }

    const src = videoEl.currentSrc || videoEl.getAttribute("src") || "";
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

  async function extractDomToMarkdown(rootEl, { includeTimestamps = true } = {}) {
    if (!rootEl) {
      return { markdownBody: "", wordCount: 0, videoCount: 0, subtitleCount: 0 };
    }
    const blocks = [];
    let lastBlock = "";
    let videoCount = 0;
    let subtitleCount = 0;
    const pushBlock = (text) => {
      const cleaned = (text || "").trim();
      if (!cleaned || cleaned === lastBlock) return;
      lastBlock = cleaned;
      blocks.push(cleaned);
    };
    const walk = async (node) => {
      if (!node || node.nodeType !== 1) return;
      const tag = node.tagName;
      if (SKIP_TAGS.has(tag)) return;
      if (node.getAttribute && node.getAttribute("aria-hidden") === "true") return;
      if (node.hidden) return;
      if (tag === "BUTTON" && isUiOnlyText(getDirectOrInlineText(node))) return;
      if (/^H[1-4]$/.test(tag)) {
        const text = getDirectOrInlineText(node);
        if (text && !isUiOnlyText(text)) {
          const level = Math.min(4, Math.max(2, parseInt(tag[1], 10) + 1));
          pushBlock(`${"#".repeat(level)} ${text}`);
        }
        return;
      }
      if (tag === "P") {
        const text = getDirectOrInlineText(node);
        if (text && !isUiOnlyText(text)) pushBlock(text);
        return;
      }
      if (tag === "BLOCKQUOTE") {
        const text = getDirectOrInlineText(node);
        if (text && !isUiOnlyText(text)) pushBlock(`> ${text}`);
        return;
      }
      if (tag === "UL" || tag === "OL") {
        const items = Array.from(node.children)
          .filter((c) => c.tagName === "LI")
          .map((li, idx) => {
            const text = getDirectOrInlineText(li);
            if (!text || isUiOnlyText(text)) return "";
            return tag === "OL" ? `${idx + 1}. ${text}` : `- ${text}`;
          })
          .filter(Boolean);
        if (items.length > 0) pushBlock(items.join("\n"));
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
          const rawSrc = node.getAttribute("src") || "";
          const src = rawSrc.replace(/https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/([A-Za-z0-9_-]{11}).*/i, "https://www.youtube.com/watch?v=$1");
          const title = node.getAttribute("title") || "Video embebido";
          pushBlock(src ? `> [${title}](${src})` : `> *${title}*`);
        }
        return;
      }
      if (node.shadowRoot) {
        for (const child of Array.from(node.shadowRoot.children)) await walk(child);
      }
      const children = Array.from(node.children || []);
      if (children.length === 0 || !hasBlockChildren(node)) {
        const leafText = getDirectOrInlineText(node);
        if (leafText && !isUiOnlyText(leafText) && leafText.length >= 20) {
          pushBlock(leafText);
          return;
        }
      }
      for (const child of children) await walk(child);
    };
    await walk(rootEl);
    const markdownBody = blocks.join("\n\n");
    const wordCount = markdownBody ? markdownBody.split(/\s+/).filter(Boolean).length : 0;
    return { markdownBody, wordCount, videoCount, subtitleCount };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { parseVtt, extractDomToMarkdown };
  }
})();
