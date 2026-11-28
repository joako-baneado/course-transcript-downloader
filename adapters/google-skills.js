(function () {
  "use strict";

  const CTD = typeof window !== "undefined" ? window.CTD : null;
  if (!CTD) return;

  const TIMESTAMP_RE = /^\d{1,2}:\d{2}(?::\d{2})?$/;
  const TRANSCRIPT_HEADING_RE = /^(transcript|transcripci[oó]n)$/i;
  const NEXT_LABEL_RE = /^(next|siguiente)$/i;

  function normalizeText(text) {
    return (text || "").replace(/\s+/g, " ").trim();
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.offsetParent === null && getComputedStyle(el).position !== "fixed") {
      // Elements inside shadow DOM may still have getClientRects
      return el.getClientRects().length > 0;
    }
    return true;
  }

  /**
   * Find ancestor node through light DOM and shadowRoot boundaries.
   */
  function getParentOrHost(node) {
    if (!node) return null;
    if (node.parentElement) return node.parentElement;
    const root = node.getRootNode && node.getRootNode();
    if (root && root.host) return root.host;
    return null;
  }

  function extractTextExcludingIcons(el) {
    const parts = [];
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        parts.push(node.nodeValue || "");
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName;
      if (tag === "QL-ICON" || tag === "QL-ICON-BUTTON" || tag === "SVG") return;
      for (const child of node.childNodes) {
        walk(child);
      }
    };
    walk(el);
    return normalizeText(parts.join(" "));
  }

  function extractBreadcrumbs() {
    const selectors = [
      'nav[aria-label*="breadcrumb" i] li',
      'nav[aria-label*="breadcrumb" i] a',
      '[class*="breadcrumb" i] li',
      '[class*="breadcrumb" i] a',
      'ql-breadcrumbs a',
      'ql-breadcrumbs span'
    ];

    const rawElements = CTD.queryAllDeep(selectors.join(", "));
    const items = [];
    const seen = new Set();

    for (const el of rawElements) {
      if (el.tagName === "QL-ICON" || el.tagName === "QL-ICON-BUTTON") continue;
      if (el.tagName !== "LI" && el.closest && el.closest("li.breadcrumb-item")) continue;
      const text = extractTextExcludingIcons(el);
      if (!text) continue;
      if (/^(home|inicio|>|\/|›|chevron_right|arrow_forward|navigate_next|home_filled)$/i.test(text)) {
        continue;
      }
      if (seen.has(text)) continue;
      seen.add(text);
      items.push(text);
    }

    return items;
  }

  let cachedModulesSource = null;
  let cachedModules = null;

  function extractCourseModules() {
    const menuEl =
      document.querySelector("ql-contents-menu") || CTD.queryAllDeep("ql-contents-menu")[0];
    if (!menuEl) return [];

    if (Array.isArray(menuEl.modules)) {
      if (cachedModulesSource === menuEl.modules && cachedModules) {
        return cachedModules;
      }
      cachedModulesSource = menuEl.modules;
      cachedModules = menuEl.modules.map((mod, modIdx) => ({
        id: String(mod.id || ""),
        index: modIdx + 1,
        title: normalizeText(mod.title || ""),
        activities: (mod.steps || [])
          .flatMap((step) => step.activities || [])
          .map((a, actIdx) => ({
            id: String(a.id || ""),
            index: actIdx + 1,
            type: a.type || "",
            title: normalizeText(a.title || ""),
            href: a.href || "",
            disabled: Boolean(a.disabled || a.isLocked)
          }))
      }));
      return cachedModules;
    }

    const rawAttr = menuEl.getAttribute ? menuEl.getAttribute("modules") : "";
    if (!rawAttr) return [];

    if (cachedModulesSource === rawAttr && cachedModules) {
      return cachedModules;
    }

    let rawModules = null;
    try {
      rawModules = JSON.parse(rawAttr);
    } catch (_) {
      rawModules = null;
    }

    if (!Array.isArray(rawModules)) return [];

    cachedModulesSource = rawAttr;
    cachedModules = rawModules.map((mod, modIdx) => ({
      id: String(mod.id || ""),
      index: modIdx + 1,
      title: normalizeText(mod.title || ""),
      activities: (mod.steps || [])
        .flatMap((step) => step.activities || [])
        .map((a, actIdx) => ({
          id: String(a.id || ""),
          index: actIdx + 1,
          type: a.type || "",
          title: normalizeText(a.title || ""),
          href: a.href || "",
          disabled: Boolean(a.disabled || a.isLocked)
        }))
    }));
    return cachedModules;
  }

  function extractActivityIdFromPath(pathname) {
    const m = String(pathname || "").match(/(?:video|html_bundles|quizzes|documents)\/(\d+)/i);
    return m ? m[1] : "";
  }

  function findCurrentModule(modules, title = "") {
    if (!Array.isArray(modules) || modules.length === 0) return null;
    const currentPath = typeof location !== "undefined" ? location.pathname : "";
    const currentId = extractActivityIdFromPath(currentPath);
    const normalizedTitle = normalizeText(title).toLowerCase();

    for (const mod of modules) {
      for (const act of mod.activities || []) {
        if (act.href && currentPath && act.href === currentPath) {
          return { module: mod, moduleIndex: mod.index, lessonIndex: act.index };
        }
        if (currentId && act.id && String(act.id) === currentId) {
          return { module: mod, moduleIndex: mod.index, lessonIndex: act.index };
        }
      }
    }

    if (normalizedTitle) {
      for (const mod of modules) {
        for (const act of mod.activities || []) {
          if (act.title && act.title.toLowerCase() === normalizedTitle) {
            return { module: mod, moduleIndex: mod.index, lessonIndex: act.index };
          }
        }
      }
    }

    return null;
  }

  function extractMetadata() {
    const crumbs = extractBreadcrumbs();
    let learningPath = "";
    let course = "";
    let title = "";

    if (crumbs.length >= 3) {
      learningPath = crumbs[0];
      course = crumbs[crumbs.length - 2];
      title = crumbs[crumbs.length - 1];
    } else if (crumbs.length === 2) {
      course = crumbs[0];
      title = crumbs[1];
    } else if (crumbs.length === 1) {
      title = crumbs[0];
    }

    // Fallback for title via Contents dropdown trigger
    if (!title) {
      const contentsCandidates = CTD.queryAllDeep(
        '[aria-label*="Contents" i], button[aria-haspopup], ql-select, [role="combobox"]'
      );
      for (const el of contentsCandidates) {
        const text = normalizeText(el.textContent);
        if (text && !/^contents$/i.test(text) && text.length < 140) {
          title = text;
          break;
        }
      }
    }

    if (!title) {
      const h1s = CTD.queryAllDeep("h1");
      for (const h1 of h1s) {
        const t = normalizeText(h1.textContent);
        if (t && !TRANSCRIPT_HEADING_RE.test(t)) {
          title = t;
          break;
        }
      }
    }

    if (!title) {
      title = normalizeText(
        document.title
          .replace(/\s*\|\s*(Google Skills|Google Cloud Skills Boost|Qwiklabs).*$/i, "")
      ) || "Untitled Session";
    }

    const modules = extractCourseModules();
    const match = findCurrentModule(modules, title);
    const module = match ? match.module.title : "";
    const moduleIndex = match ? match.moduleIndex : null;
    const lessonIndex = match ? match.lessonIndex : null;

    return { learningPath, course, module, moduleIndex, lessonIndex, title };
  }

  function countTimestampDescendants(container) {
    const descendants = CTD.getAllElementsDeep(container);
    let count = 0;
    for (const el of descendants) {
      if (el.children && el.children.length > 0) continue;
      const text = normalizeText(el.textContent);
      if (TIMESTAMP_RE.test(text)) {
        count += 1;
      }
    }
    return count;
  }

  function findTranscriptContainer() {
    const allElements = CTD.getAllElementsDeep(document.body || document);

    // Strategy 1: Heading or label literally reading "Transcript" / "Transcripción"
    for (const el of allElements) {
      if (el.children && el.children.length > 0) continue;
      const text = normalizeText(el.textContent);
      if (!TRANSCRIPT_HEADING_RE.test(text)) continue;

      let ancestor = getParentOrHost(el);
      for (let depth = 0; depth < 6 && ancestor; depth++) {
        if (countTimestampDescendants(ancestor) >= 2) {
          return ancestor;
        }
        ancestor = getParentOrHost(ancestor);
      }
    }

    // Strategy 2: Explicit transcript container attributes/elements
    const namedContainers = CTD.queryAllDeep(
      '[class*="transcript" i], [id*="transcript" i], [aria-label*="transcript" i], ql-transcript'
    );
    for (const container of namedContainers) {
      if (countTimestampDescendants(container) >= 2) {
        return container;
      }
    }

    // Strategy 3: Broad fallback grouping leaf timestamp elements
    const tsLeaves = [];
    for (const el of allElements) {
      if (el.children && el.children.length > 0) continue;
      const text = normalizeText(el.textContent);
      if (TIMESTAMP_RE.test(text)) {
        tsLeaves.push(el);
      }
    }

    if (tsLeaves.length >= 3) {
      // Find lowest common ancestor of first and last timestamp leaf
      const ancestors = new Set();
      let cur = tsLeaves[0];
      while (cur) {
        ancestors.add(cur);
        cur = getParentOrHost(cur);
      }
      cur = tsLeaves[tsLeaves.length - 1];
      while (cur) {
        if (ancestors.has(cur) && cur !== document.body && cur !== document.documentElement) {
          return cur;
        }
        cur = getParentOrHost(cur);
      }
    }

    return null;
  }

  function getTextExcluding(rootEl, excludedEl) {
    const parts = [];
    const walk = (node) => {
      if (!node || node === excludedEl) return;
      if (node.nodeType === 3) {
        parts.push(node.nodeValue || "");
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.shadowRoot) {
        for (const child of node.shadowRoot.childNodes) {
          walk(child);
        }
      }
      for (const child of node.childNodes) {
        walk(child);
      }
    };
    walk(rootEl);
    return normalizeText(parts.join(" "));
  }

  function extractCuesFromContainer(container) {
    if (!container) return [];
    const descendants = CTD.getAllElementsDeep(container);
    const tsElements = descendants.filter((el) => {
      if (el.children && el.children.length > 0) return false;
      return TIMESTAMP_RE.test(normalizeText(el.textContent));
    });

    const tsSet = new Set(tsElements);
    const cues = [];
    let lastKey = "";

    for (const tsEl of tsElements) {
      const time = normalizeText(tsEl.textContent);

      // Walk up 1-3 levels to find the cue row containing tsEl + text, without another timestamp
      let row = getParentOrHost(tsEl);
      let chosenRow = null;

      for (let step = 0; step < 3 && row && row !== container; step++) {
        const rowDescendants = CTD.getAllElementsDeep(row);
        const tsInsideRow = rowDescendants.filter((d) => tsSet.has(d)).length;
        if (tsInsideRow > 1) break;

        const candidateText = getTextExcluding(row, tsEl);
        if (candidateText.length > 0) {
          chosenRow = row;
          break;
        }
        row = getParentOrHost(row);
      }

      if (!chosenRow) continue;

      const text = getTextExcluding(chosenRow, tsEl);
      if (!text) continue;

      const dedupeKey = `${time}|${text}`;
      if (dedupeKey === lastKey) continue;
      lastKey = dedupeKey;

      cues.push({ time, text });
    }

    return cues;
  }

  function extractVideoUrl() {
    const iframes = CTD.queryAllDeep(
      'iframe[src*="youtube"], iframe[src*="youtu.be"], iframe[src*="vimeo"]'
    );
    for (const iframe of iframes) {
      const normalized = CTD.normalizeVideoUrl(iframe.getAttribute("src") || "");
      if (normalized) return normalized;
    }

    const ytElements = CTD.queryAllDeep("[video-id], [data-video-id], ql-youtube-video");
    for (const el of ytElements) {
      const candidate =
        (el.getAttribute && (el.getAttribute("video-id") || el.getAttribute("data-video-id"))) ||
        el.videoId ||
        "";
      if (typeof candidate === "string" && /^[A-Za-z0-9_-]{11}$/.test(candidate.trim())) {
        return `https://www.youtube.com/watch?v=${candidate.trim()}`;
      }
    }

    const links = CTD.queryAllDeep('a[href*="youtube.com/watch"], a[href*="youtu.be/"]');
    for (const link of links) {
      const normalized = CTD.normalizeVideoUrl(link.href || "");
      if (normalized) return normalized;
    }

    return "";
  }

  function parseJsonProp(el, propName, attrName) {
    if (el && el[propName] && typeof el[propName] === "object") {
      return el[propName];
    }
    const raw =
      el && el.getAttribute
        ? el.getAttribute(attrName) || el.getAttribute(attrName.toLowerCase())
        : "";
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function extractQuizData() {
    const quickQuiz = document.querySelector("ql-quiz");
    if (!quickQuiz && !/\/quizzes\//i.test(location.pathname)) {
      return null;
    }
    const quizEl = quickQuiz || CTD.queryAllDeep("ql-quiz")[0];
    if (!quizEl) return null;

    const quizVersion = parseJsonProp(quizEl, "quizVersion", "quizVersion");
    if (!quizVersion || !Array.isArray(quizVersion.quizItems) || quizVersion.quizItems.length === 0) {
      return null;
    }

    const quizResponse = parseJsonProp(quizEl, "quizResponse", "quizResponse") || {};
    const respByItemId = new Map();
    if (Array.isArray(quizResponse.itemResponses)) {
      for (const r of quizResponse.itemResponses) {
        if (r && r.quizItemId != null) {
          respByItemId.set(String(r.quizItemId), r);
        }
      }
    }

    const items = quizVersion.quizItems.map((item) => {
      const resp = respByItemId.get(String(item.id)) || {};
      const selectedIds = [];
      if (resp.choiceId != null) selectedIds.push(String(resp.choiceId));
      if (Array.isArray(resp.choiceIds)) {
        for (const cid of resp.choiceIds) {
          if (cid != null) selectedIds.push(String(cid));
        }
      }

      return {
        id: String(item.id || ""),
        itemType: item.itemType || "multiple-choice",
        stem: item.stem || "",
        options: Array.isArray(item.options)
          ? item.options.map((o) => ({ id: String(o.id || ""), title: o.title || "" }))
          : [],
        selectedIds,
        isSubmitted: Boolean(resp.isSubmitted || quizResponse.isSubmitted),
        isCorrect: typeof resp.isCorrect === "boolean" ? resp.isCorrect : undefined,
        feedback: resp.feedback || ""
      };
    });

    return {
      passingPercentage:
        typeof quizVersion.passingPercentage === "number"
          ? quizVersion.passingPercentage
          : undefined,
      isSubmitted: Boolean(quizResponse.isSubmitted),
      items
    };
  }

  function extractDocumentExtension(rawUrl) {
    try {
      const u = new URL(rawUrl);
      const disp = u.searchParams.get("response-content-disposition") || "";
      const dispMatch = disp.match(/filename[^=]*=\s*"?[^";]+\.(pdf|docx?|pptx?|xlsx?|txt|csv)"?/i);
      if (dispMatch) return dispMatch[1].toLowerCase();

      const ctype = (u.searchParams.get("response-content-type") || "").toLowerCase();
      if (ctype.includes("pdf")) return "pdf";
      if (ctype.includes("wordprocessingml") || ctype.includes("msword")) return "docx";
      if (ctype.includes("presentationml") || ctype.includes("powerpoint")) return "pptx";
      if (ctype.includes("spreadsheetml") || ctype.includes("excel")) return "xlsx";

      const pathMatch = u.pathname.match(/\.(pdf|docx?|pptx?|xlsx?|txt|csv)$/i);
      if (pathMatch) return pathMatch[1].toLowerCase();
    } catch (_) {
      // Ignore malformed URLs
    }
    return "pdf";
  }

  function extractDocumentUrl() {
    const quick = document.querySelector(
      '.download-document ql-button[href], .download-document a[href], iframe.document-iframe[src]'
    );
    const candidates = quick
      ? [quick]
      : /\/documents\//i.test(location.pathname)
        ? CTD.queryAllDeep(
            '.download-document ql-button[href], .download-document a[href], iframe.document-iframe[src]'
          )
        : [];

    for (const el of candidates) {
      const raw =
        (el.getAttribute && (el.getAttribute("href") || el.getAttribute("src"))) ||
        el.href ||
        el.src ||
        "";
      const trimmed = String(raw || "").trim();
      if (/^https?:\/\//i.test(trimmed)) {
        return trimmed;
      }
    }
    return "";
  }

  function isElementDisabled(el) {
    if (!el) return true;
    if (el.disabled === true) return true;
    if (el.getAttribute && el.getAttribute("aria-disabled") === "true") return true;
    if (el.hasAttribute && el.hasAttribute("disabled")) return true;
    return false;
  }

  CTD.registerAdapter({
    id: "google-skills",
    name: "Google Skills",

    matches(url) {
      try {
        const host = new URL(url).hostname.toLowerCase();
        return (
          host === "skills.google" ||
          host.endsWith(".skills.google") ||
          host === "cloudskillsboost.google" ||
          host.endsWith(".cloudskillsboost.google")
        );
      } catch (_) {
        return false;
      }
    },

    extractMetadata() {
      return extractMetadata();
    },

    getCurrentModuleInfo() {
      const meta = extractMetadata();
      const modules = extractCourseModules();
      const match = findCurrentModule(modules, meta.title);
      const currentMod = match ? match.module : null;
      if (!currentMod) {
        return { moduleTitle: meta.module || "", activities: [] };
      }

      const downloadable = (currentMod.activities || [])
        .filter((a) => a.href && !a.disabled)
        .map((a) => {
          let url = a.href;
          try {
            url = new URL(a.href, location.origin).href;
          } catch (_) {
            // Keep raw href
          }
          return {
            id: a.id,
            type: a.type,
            title: a.title,
            url
          };
        });

      return {
        moduleTitle: currentMod.title,
        activities: downloadable
      };
    },

    hasHtmlBundle() {
      return (
        CTD.queryAllDeep(
          'ql-iframe.html-bundle-iframe, ql-iframe[src*="cloud-training"], iframe[src*="cloud-training"]'
        ).length > 0
      );
    },

    extractQuiz() {
      const quiz = extractQuizData();
      if (!quiz) return null;
      const meta = extractMetadata();
      return {
        contentType: "quiz",
        platform: "Google Skills",
        learningPath: meta.learningPath,
        course: meta.course,
        module: meta.module,
        moduleIndex: meta.moduleIndex,
        lessonIndex: meta.lessonIndex,
        title: meta.title,
        url: location.href,
        quiz
      };
    },

    extractDocument() {
      const documentUrl = extractDocumentUrl();
      if (!documentUrl) return null;
      const meta = extractMetadata();
      return {
        contentType: "document",
        platform: "Google Skills",
        learningPath: meta.learningPath,
        course: meta.course,
        module: meta.module,
        moduleIndex: meta.moduleIndex,
        lessonIndex: meta.lessonIndex,
        title: meta.title,
        url: location.href,
        documentUrl,
        fileExt: extractDocumentExtension(documentUrl)
      };
    },

    extract() {
      if (/\/(html_bundles|quizzes|documents)\//i.test(location.pathname)) {
        return null;
      }
      const container = findTranscriptContainer();
      const cues = extractCuesFromContainer(container);

      if (!cues || cues.length === 0) {
        return null;
      }

      const meta = extractMetadata();
      return {
        platform: "Google Skills",
        learningPath: meta.learningPath,
        course: meta.course,
        module: meta.module,
        moduleIndex: meta.moduleIndex,
        lessonIndex: meta.lessonIndex,
        title: meta.title,
        url: location.href,
        videoUrl: extractVideoUrl(),
        cues
      };
    },

    getNextControl() {
      const candidates = CTD.queryAllDeep('button, a, [role="button"], ql-button');
      for (const el of candidates) {
        if (!isVisible(el) || isElementDisabled(el)) continue;

        const text = normalizeText(el.textContent).replace(/[→➔➜►▶]/g, "").trim();
        const aria = normalizeText(el.getAttribute ? el.getAttribute("aria-label") : "");

        if (NEXT_LABEL_RE.test(text) || /^next\b/i.test(aria) || /\bsiguiente\b/i.test(aria)) {
          return el;
        }
      }
      return null;
    },

    getContentsItems() {
      return [];
    }
  });
})();
