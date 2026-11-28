(function (root) {
  "use strict";

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "IFRAME"]);

  const CTD = {
    adapters: [],

    /**
     * Register a platform transcript adapter.
     */
    registerAdapter(adapter) {
      if (!adapter || typeof adapter.matches !== "function" || typeof adapter.extract !== "function") {
        throw new Error("Invalid adapter definition");
      }
      this.adapters.push(adapter);
    },

    /**
     * Return the first adapter matching the given URL.
     */
    getActiveAdapter(url = typeof location !== "undefined" ? location.href : "") {
      for (const adapter of this.adapters) {
        try {
          if (adapter.matches(url)) {
            return adapter;
          }
        } catch (_) {
          // Ignore malformed URL checks
        }
      }
      return null;
    },

    /**
     * Query all elements matching selector across light DOM and open shadowRoots.
     */
    queryAllDeep(selector, rootNode = document) {
      const results = [];
      const visited = new Set();

      const walk = (node) => {
        if (!node || visited.has(node)) return;
        visited.add(node);

        if (typeof node.querySelectorAll === "function") {
          try {
            const matched = node.querySelectorAll(selector);
            for (const el of matched) {
              results.push(el);
            }
          } catch (_) {
            // Invalid selector guard
          }
        }

        const children = node.children || (node.childNodes ? Array.from(node.childNodes) : []);
        for (const child of children) {
          if (child.nodeType !== 1) continue;
          if (child.shadowRoot) {
            walk(child.shadowRoot);
          }
          walk(child);
        }
      };

      walk(rootNode);
      return Array.from(new Set(results));
    },

    /**
     * Collect all elements across light DOM and open shadowRoots, skipping non-content tags.
     */
    getAllElementsDeep(rootNode = document) {
      const results = [];
      const visited = new Set();

      const walk = (node) => {
        if (!node || visited.has(node)) return;
        visited.add(node);

        const children = node.children || (node.childNodes ? Array.from(node.childNodes) : []);
        for (const child of children) {
          if (child.nodeType !== 1) continue;
          if (SKIP_TAGS.has(child.tagName)) continue;

          results.push(child);
          if (child.shadowRoot) {
            walk(child.shadowRoot);
          }
          walk(child);
        }
      };

      if (rootNode && rootNode.nodeType === 1 && !SKIP_TAGS.has(rootNode.tagName)) {
        results.push(rootNode);
        if (rootNode.shadowRoot) {
          walk(rootNode.shadowRoot);
        }
      }
      walk(rootNode);
      return results;
    },

    /**
     * Sanitize a string for safe cross-platform file and folder names.
     */
    sanitizePathSegment(str, maxLen = 80) {
      if (typeof str !== "string") return "untitled";
      const cleaned = str
        .replace(/[\u0000-\u001F\u007F]/g, "")
        .replace(/[<>:"/\\|?*]/g, "-")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^[.\s]+|[.\s]+$/g, "");

      if (!cleaned) return "untitled";
      if (cleaned.length <= maxLen) return cleaned;
      return cleaned.slice(0, maxLen).replace(/[.\s]+$/g, "") || "untitled";
    },

    /**
     * Build relative download path under Chrome's Downloads directory.
     */
    buildDownloadPath(meta = {}) {
      const lesson = this.sanitizePathSegment(meta.title || "session");
      if (meta.course && String(meta.course).trim()) {
        return `${this.sanitizePathSegment(meta.course)}/${lesson}.md`;
      }
      return `Transcripts/${lesson}.md`;
    },

    /**
     * Normalize YouTube embed/short URLs into standard watch URLs.
     */
    normalizeVideoUrl(rawUrl) {
      if (typeof rawUrl !== "string") return "";
      const trimmed = rawUrl.trim();
      if (!trimmed) return "";
      try {
        const u = new URL(trimmed);
        const host = u.hostname.toLowerCase();
        if (host.includes("youtube.com") || host.includes("youtube-nocookie.com")) {
          const embedMatch = u.pathname.match(/\/embed\/([A-Za-z0-9_-]{11})/);
          if (embedMatch) {
            return `https://www.youtube.com/watch?v=${embedMatch[1]}`;
          }
          const v = u.searchParams.get("v");
          if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) {
            return `https://www.youtube.com/watch?v=${v}`;
          }
        }
        if (host === "youtu.be") {
          const shortMatch = u.pathname.match(/\/([A-Za-z0-9_-]{11})/);
          if (shortMatch) {
            return `https://www.youtube.com/watch?v=${shortMatch[1]}`;
          }
        }
        return /^https?:\/\//i.test(trimmed) ? trimmed : "";
      } catch (_) {
        return "";
      }
    },

    /**
     * Format extracted transcript or interactive reading data into Markdown.
     */
    formatMarkdown({
      title = "Untitled Session",
      learningPath = "",
      course = "",
      module = "",
      platform = "",
      url = "",
      videoUrl = "",
      cues = [],
      bodyMarkdown = "",
      contentType = "video",
      includeTimestamps = true,
      date = new Date().toISOString().slice(0, 10)
    } = {}) {
      const lines = [`# ${title || "Untitled Session"}`, ""];

      if (learningPath) lines.push(`- **Ruta:** ${learningPath}`);
      if (course) lines.push(`- **Curso:** ${course}`);
      if (module) lines.push(`- **Módulo:** ${module}`);
      if (platform) lines.push(`- **Plataforma:** ${platform}`);
      lines.push(
        contentType === "html_bundle"
          ? "- **Tipo:** Lectura interactiva"
          : "- **Tipo:** Video (Transcript)"
      );
      if (url) lines.push(`- **URL:** ${url}`);
      const normalizedVideo = this.normalizeVideoUrl(videoUrl);
      if (normalizedVideo) lines.push(`- **Video:** ${normalizedVideo}`);
      lines.push(`- **Fecha:** ${date}`);

      if (bodyMarkdown && String(bodyMarkdown).trim()) {
        let body = String(bodyMarkdown).trim();
        const normalizedTitle = String(title || "").trim().toLowerCase();
        if (normalizedTitle) {
          const firstHeadingMatch = body.match(/^#{2,3}\s+([^\r\n]+)(?:\r?\n){1,2}/);
          if (
            firstHeadingMatch &&
            firstHeadingMatch[1].trim().toLowerCase() === normalizedTitle
          ) {
            body = body.slice(firstHeadingMatch[0].length).trim();
          }
        }
        lines.push("", "---", "", body, "");
        return lines.join("\n");
      }

      lines.push("", "---", "", "## Transcript", "");

      if (!Array.isArray(cues) || cues.length === 0) {
        lines.push("_Sin contenido de transcript._");
      } else if (includeTimestamps) {
        for (const cue of cues) {
          const time = (cue.time || "").trim();
          const text = (cue.text || "").replace(/\s+/g, " ").trim();
          if (!text) continue;
          if (time) {
            lines.push(`- **${time}** — ${text}`);
          } else {
            lines.push(`- ${text}`);
          }
        }
      } else {
        const paragraphs = [];
        let buffer = [];
        for (const cue of cues) {
          const text = (cue.text || "").replace(/\s+/g, " ").trim();
          if (!text) continue;
          buffer.push(text);
          if (buffer.length >= 4 || /[.!?]$/.test(text) && buffer.length >= 2) {
            paragraphs.push(buffer.join(" "));
            buffer = [];
          }
        }
        if (buffer.length > 0) {
          paragraphs.push(buffer.join(" "));
        }
        lines.push(paragraphs.join("\n\n"));
      }

      lines.push("");
      return lines.join("\n");
    }
  };

  if (typeof window !== "undefined") {
    window.CTD = CTD;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = CTD;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
