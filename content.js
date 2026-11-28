(function () {
  "use strict";

  const CTD = typeof window !== "undefined" ? window.CTD : null;
  if (!CTD) return;

  const activeAdapter = CTD.getActiveAdapter();
  if (!activeAdapter) return;

  let stabilizeTimer = null;
  let lastCueSignature = "";
  let batchRunning = false;
  let toastTimeout = null;

  function buildLessonKey(extracted) {
    const baseUrl = `${location.origin}${location.pathname}${location.search}`;
    const titlePart = extracted?.title ? `::${extracted.title}` : "";
    return `${baseUrl}${titlePart}`;
  }

  function showToast(message, isError = false) {
    let toast = document.getElementById("ctd-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "ctd-toast";
      Object.assign(toast.style, {
        position: "fixed",
        bottom: "18px",
        left: "18px",
        zIndex: "2147483647",
        padding: "10px 14px",
        borderRadius: "8px",
        fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
        fontSize: "13px",
        fontWeight: "500",
        color: "#ffffff",
        boxShadow: "0 4px 14px rgba(0, 0, 0, 0.22)",
        transition: "opacity 0.25s ease",
        pointerEvents: "none"
      });
      document.body.appendChild(toast);
    }

    toast.style.background = isError ? "#dc2626" : "#1e293b";
    toast.textContent = message;
    toast.style.opacity = "1";

    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toast.style.opacity = "0";
    }, 3000);
  }

  async function sendRuntimeMessage(payload) {
    return chrome.runtime.sendMessage(payload);
  }

  async function performDownload(extracted, { isAuto = false } = {}) {
    const state = await sendRuntimeMessage({ type: "GET_STATE" });
    const includeTimestamps = state?.settings?.includeTimestamps !== false;

    const markdown = CTD.formatMarkdown({
      ...extracted,
      includeTimestamps
    });
    const filename = CTD.buildDownloadPath(extracted);
    const key = buildLessonKey(extracted);

    return sendRuntimeMessage({
      type: "DOWNLOAD_TRANSCRIPT",
      key,
      filename,
      content: markdown,
      meta: {
        title: extracted.title,
        learningPath: extracted.learningPath || "",
        course: extracted.course,
        module: extracted.module,
        platform: extracted.platform,
        url: extracted.url
      },
      isAuto
    });
  }

  async function onTranscriptStabilized() {
    const extracted = activeAdapter.extract();
    if (!extracted || extracted.cues.length === 0) return;

    const state = await sendRuntimeMessage({ type: "GET_STATE" });
    if (state?.batchState?.active) {
      if (!batchRunning) {
        runBatchStep();
      }
      return;
    }

    if (state?.settings?.autoDownload) {
      const res = await performDownload(extracted, { isAuto: true });
      if (res?.ok && !res.skipped) {
        showToast(`✓ Transcript descargado (.md): ${extracted.title}`);
      }
    }
  }

  function scheduleStabilizationCheck() {
    const extracted = activeAdapter.extract();
    const sig = extracted
      ? `${buildLessonKey(extracted)}|${extracted.cues.length}|${extracted.cues[0]?.text || ""}`
      : "";

    if (sig && sig !== lastCueSignature) {
      lastCueSignature = sig;
      clearTimeout(stabilizeTimer);
      stabilizeTimer = setTimeout(() => {
        onTranscriptStabilized().catch(() => {});
      }, 1200);
    } else if (!sig) {
      lastCueSignature = "";
      clearTimeout(stabilizeTimer);
    }
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitForStableTranscript(maxWaitMs = 8000) {
    const start = Date.now();
    let prevSig = "";
    let stableChecks = 0;

    while (Date.now() - start < maxWaitMs) {
      const state = await sendRuntimeMessage({ type: "GET_STATE" });
      if (!state?.batchState?.active) return null;

      const extracted = activeAdapter.extract();
      if (extracted && extracted.cues.length > 0) {
        const sig = `${extracted.title}|${extracted.cues.length}`;
        if (sig === prevSig) {
          stableChecks += 1;
          if (stableChecks >= 2) {
            return extracted;
          }
        } else {
          prevSig = sig;
          stableChecks = 0;
        }
      } else if (Date.now() - start > 4000) {
        // Likely a reading or quiz without transcript
        return null;
      }

      await wait(600);
    }

    return activeAdapter.extract();
  }

  async function waitForLessonChange(prevKey, maxWaitMs = 10000) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
      await wait(500);
      const extracted = activeAdapter.extract();
      const currentUrl = `${location.origin}${location.pathname}${location.search}`;
      const currentKey = extracted
        ? buildLessonKey(extracted)
        : currentUrl;

      if (currentKey !== prevKey) {
        return true;
      }
    }
    return false;
  }

  async function runBatchStep() {
    if (batchRunning) return;
    batchRunning = true;

    try {
      while (true) {
        const state = await sendRuntimeMessage({ type: "GET_STATE" });
        const batch = state?.batchState;
        if (!batch?.active) break;

        const visited = new Set(batch.visitedKeys || []);
        let count = batch.count || 0;

        const extracted = await waitForStableTranscript(8000);
        const currentKey = extracted
          ? buildLessonKey(extracted)
          : `${location.origin}${location.pathname}${location.search}`;

        if (extracted && extracted.cues.length > 0 && !visited.has(currentKey)) {
          const res = await performDownload(extracted, { isAuto: false });
          if (res?.ok && !res.skipped) {
            count += 1;
            visited.add(currentKey);
            showToast(`Lote (${count}): ${extracted.title}`);
            await sendRuntimeMessage({
              type: "BATCH_PROGRESS",
              count,
              visitedKeys: Array.from(visited)
            });
          }
        }

        const nextBtn = activeAdapter.getNextControl();
        if (!nextBtn) {
          await sendRuntimeMessage({
            type: "STOP_BATCH",
            reason: "Fin del curso o botón 'Next' deshabilitado."
          });
          showToast(`✓ Lote finalizado (${count} transcripts descargados)`);
          break;
        }

        nextBtn.click();
        const changed = await waitForLessonChange(currentKey, 10000);
        if (!changed) {
          await sendRuntimeMessage({
            type: "STOP_BATCH",
            reason: "No se detectó cambio de sesión tras pulsar 'Next'."
          });
          showToast(`✓ Lote detenido (${count} transcripts descargados)`);
          break;
        }

        await wait(1500);
      }
    } catch (err) {
      await sendRuntimeMessage({
        type: "STOP_BATCH",
        reason: err?.message || "Error en descarga por lote"
      });
      showToast("Error en descarga por lote", true);
    } finally {
      batchRunning = false;
    }
  }

  // SPA navigation hooks
  const origPushState = history.pushState;
  history.pushState = function (...args) {
    const ret = origPushState.apply(this, args);
    setTimeout(scheduleStabilizationCheck, 400);
    return ret;
  };

  const origReplaceState = history.replaceState;
  history.replaceState = function (...args) {
    const ret = origReplaceState.apply(this, args);
    setTimeout(scheduleStabilizationCheck, 400);
    return ret;
  };

  window.addEventListener("popstate", () => {
    setTimeout(scheduleStabilizationCheck, 400);
  });

  const observer = new MutationObserver(() => {
    scheduleStabilizationCheck();
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    (async () => {
      switch (msg?.type) {
        case "GET_PAGE_STATUS": {
          const extracted = activeAdapter.extract();
          const state = await sendRuntimeMessage({ type: "GET_STATE" });
          const key = extracted ? buildLessonKey(extracted) : "";
          const alreadyDownloaded = Boolean(key && state?.downloadedHistory?.[key]);
          sendResponse({
            ok: true,
            supported: true,
            platform: activeAdapter.name,
            hasTranscript: Boolean(extracted && extracted.cues.length > 0),
            cueCount: extracted ? extracted.cues.length : 0,
            title: extracted?.title || document.title,
            learningPath: extracted?.learningPath || "",
            course: extracted?.course || "",
            module: extracted?.module || "",
            alreadyDownloaded,
            hasNext: Boolean(activeAdapter.getNextControl())
          });
          break;
        }

        case "MANUAL_DOWNLOAD": {
          const extracted = activeAdapter.extract();
          if (!extracted || extracted.cues.length === 0) {
            sendResponse({ ok: false, error: "No se detectó ningún transcript en esta sesión." });
            break;
          }
          const res = await performDownload(extracted, { isAuto: false });
          if (res?.ok) {
            showToast(`✓ Transcript descargado (.md): ${extracted.title}`);
          }
          sendResponse(res);
          break;
        }

        case "BATCH_TICK": {
          runBatchStep();
          sendResponse({ ok: true });
          break;
        }

        case "BATCH_STOPPED": {
          batchRunning = false;
          sendResponse({ ok: true });
          break;
        }

        default:
          sendResponse({ ok: false });
      }
    })().catch((err) => {
      sendResponse({ ok: false, error: err?.message || String(err) });
    });

    return true;
  });

  // Initial check on load (handles auto-download & resuming batch after full page navigation)
  setTimeout(scheduleStabilizationCheck, 800);
})();
