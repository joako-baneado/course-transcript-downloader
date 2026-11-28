(function () {
  "use strict";

  const CTD = typeof window !== "undefined" ? window.CTD : null;
  if (!CTD) return;

  const activeAdapter = CTD.getActiveAdapter();
  if (!activeAdapter) return;

  let stabilizeTimer = null;
  let mutationDebounceTimer = null;
  let lastCueSignature = "";
  let settledSessionUrl = "";
  let batchRunning = false;
  let toastTimeout = null;
  let latestBundlePayload = null;
  let lastUrlScope = `${location.pathname}${location.search}`;

  function resetBundleIfNavigated() {
    const scope = `${location.pathname}${location.search}`;
    if (scope !== lastUrlScope) {
      lastUrlScope = scope;
      latestBundlePayload = null;
      settledSessionUrl = "";
    }
  }

  function requestBundleFromFrames(includeTimestamps = true) {
    const iframes = CTD.queryAllDeep("iframe");
    for (const iframe of iframes) {
      try {
        if (iframe.contentWindow) {
          iframe.contentWindow.postMessage(
            {
              source: "CTD_HOST",
              type: "REQUEST_BUNDLE_EXTRACT",
              includeTimestamps
            },
            "*"
          );
        }
      } catch (_) {
        // Ignore cross-origin errors
      }
    }
  }

  function extractCurrentSession() {
    resetBundleIfNavigated();
    const videoExtracted = activeAdapter.extract();
    if (videoExtracted && videoExtracted.cues && videoExtracted.cues.length > 0) {
      return {
        contentType: "video",
        ...videoExtracted
      };
    }

    if (typeof activeAdapter.extractQuiz === "function") {
      const quizExtracted = activeAdapter.extractQuiz();
      if (quizExtracted && quizExtracted.quiz && quizExtracted.quiz.items.length > 0) {
        return quizExtracted;
      }
    }

    if (typeof activeAdapter.extractDocument === "function") {
      const docExtracted = activeAdapter.extractDocument();
      if (docExtracted && docExtracted.documentUrl) {
        return docExtracted;
      }
    }

    if (
      latestBundlePayload &&
      latestBundlePayload.markdownBody &&
      latestBundlePayload.wordCount >= 10
    ) {
      const meta =
        typeof activeAdapter.extractMetadata === "function"
          ? activeAdapter.extractMetadata()
          : { learningPath: "", course: "", module: "", title: document.title };
      return {
        contentType: "html_bundle",
        platform: activeAdapter.name,
        learningPath: meta.learningPath || "",
        course: meta.course || "",
        module: meta.module || "",
        moduleIndex: meta.moduleIndex || null,
        lessonIndex: meta.lessonIndex || null,
        title: meta.title || document.title,
        url: location.href,
        bodyMarkdown: latestBundlePayload.markdownBody,
        wordCount: latestBundlePayload.wordCount,
        videoCount: latestBundlePayload.videoCount || 0,
        subtitleCount: latestBundlePayload.subtitleCount || 0
      };
    }

    return null;
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== "https://storage.googleapis.com") return;
    if (event.data?.source !== "CTD_HTML_BUNDLE" || event.data?.type !== "BUNDLE_CONTENT") return;
    latestBundlePayload = event.data.payload || null;
    scheduleStabilizationCheck();
  });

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

  function isFullscreenActive() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  async function performDownload(extracted, { isAuto = false } = {}) {
    const state = await sendRuntimeMessage({ type: "GET_STATE" });
    const includeTimestamps = state?.settings?.includeTimestamps !== false;

    if (
      !isAuto &&
      !isFullscreenActive() &&
      extracted.contentType === "html_bundle" &&
      activeAdapter.hasHtmlBundle &&
      activeAdapter.hasHtmlBundle()
    ) {
      requestBundleFromFrames(includeTimestamps);
      await wait(250);
      const refreshed = extractCurrentSession();
      if (refreshed) {
        extracted = refreshed;
      }
    }

    const key = buildLessonKey(extracted);
    const meta = {
      title: extracted.title,
      learningPath: extracted.learningPath || "",
      course: extracted.course,
      module: extracted.module,
      platform: extracted.platform,
      url: extracted.url,
      videoUrl: extracted.videoUrl || ""
    };

    if (extracted.contentType === "document") {
      const filename = CTD.buildDownloadPath(extracted, extracted.fileExt || "pdf");
      return sendRuntimeMessage({
        type: "DOWNLOAD_TRANSCRIPT",
        key,
        filename,
        fileUrl: extracted.documentUrl,
        isDocument: true,
        meta,
        isAuto
      });
    }

    const markdown = CTD.formatMarkdown({
      ...extracted,
      includeTimestamps
    });
    const filename = CTD.buildDownloadPath(extracted);

    return sendRuntimeMessage({
      type: "DOWNLOAD_TRANSCRIPT",
      key,
      filename,
      content: markdown,
      meta,
      isAuto
    });
  }

  function formatDownloadToast(extracted) {
    if (extracted.contentType === "document") {
      return `✓ Documento guardado (.${extracted.fileExt || "pdf"}): ${extracted.title}`;
    }
    const label =
      extracted.contentType === "html_bundle"
        ? "Lectura guardada"
        : extracted.contentType === "quiz"
          ? "Quiz guardado"
          : "Transcript descargado";
    return `✓ ${label} (.md): ${extracted.title}`;
  }

  async function onTranscriptStabilized() {
    if (isFullscreenActive()) return;
    const extracted = extractCurrentSession();
    if (!extracted) return;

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
        showToast(formatDownloadToast(extracted));
      }
    }

    settledSessionUrl = `${location.pathname}${location.search}`;
  }

  function scheduleStabilizationCheck() {
    if (batchRunning || isFullscreenActive()) return;
    resetBundleIfNavigated();
    const extracted = extractCurrentSession();
    const sig = extracted
      ? extracted.contentType === "html_bundle"
        ? `${buildLessonKey(extracted)}|bundle|${extracted.wordCount}|${extracted.videoCount}`
        : extracted.contentType === "quiz"
          ? `${buildLessonKey(extracted)}|quiz|${extracted.quiz.items.length}`
          : extracted.contentType === "document"
            ? `${buildLessonKey(extracted)}|doc|${extracted.documentUrl}`
            : `${buildLessonKey(extracted)}|video|${extracted.cues.length}|${extracted.cues[0]?.text || ""}`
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

  function onDomMutation() {
    resetBundleIfNavigated();
    const currentScope = `${location.pathname}${location.search}`;
    if (batchRunning || isFullscreenActive() || settledSessionUrl === currentScope) return;
    clearTimeout(mutationDebounceTimer);
    mutationDebounceTimer = setTimeout(() => {
      scheduleStabilizationCheck();
    }, 500);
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

      if (activeAdapter.hasHtmlBundle && activeAdapter.hasHtmlBundle() && !latestBundlePayload) {
        requestBundleFromFrames(state?.settings?.includeTimestamps !== false);
      }

      const extracted = extractCurrentSession();
      if (extracted) {
        const sizeSig =
          extracted.contentType === "html_bundle"
            ? extracted.wordCount
            : extracted.contentType === "quiz"
              ? extracted.quiz.items.length
              : extracted.contentType === "document"
                ? extracted.documentUrl
                : extracted.cues.length;
        const sig = `${extracted.title}|${extracted.contentType}|${sizeSig}`;
        if (sig === prevSig) {
          stableChecks += 1;
          if (stableChecks >= 2) {
            return extracted;
          }
        } else {
          prevSig = sig;
          stableChecks = 0;
        }
      } else if (Date.now() - start > 5000 && !(activeAdapter.hasHtmlBundle && activeAdapter.hasHtmlBundle())) {
        // Likely a quiz without transcript or html_bundle
        return null;
      }

      await wait(600);
    }

    return extractCurrentSession();
  }

  async function waitForLessonChange(prevKey, maxWaitMs = 10000) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
      await wait(500);
      const extracted = extractCurrentSession();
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

  function isSameActivityUrl(candidateUrl, currentHref) {
    try {
      const a = new URL(candidateUrl, location.origin);
      const b = new URL(currentHref, location.origin);
      if (a.pathname === b.pathname) return true;
      const re = /(?:video|html_bundles|quizzes|documents)\/(\d+)/i;
      const ma = a.pathname.match(re);
      const mb = b.pathname.match(re);
      return Boolean(ma && mb && ma[1] === mb[1]);
    } catch (_) {
      return candidateUrl === currentHref;
    }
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

        if (extracted && !visited.has(currentKey)) {
          const res = await performDownload(extracted, { isAuto: false });
          if (res?.ok && !res.skipped) {
            count += 1;
            visited.add(currentKey);
            showToast(
              `${batch.mode === "module" ? "Módulo" : "Lote"} (${count}): ${extracted.title}`
            );
            await sendRuntimeMessage({
              type: "BATCH_PROGRESS",
              count,
              visitedKeys: Array.from(visited)
            });
          }
        }

        if (batch.mode === "module") {
          const remainingQueue = (batch.queue || []).filter(
            (u) => !isSameActivityUrl(u, location.href)
          );
          await sendRuntimeMessage({
            type: "BATCH_PROGRESS",
            count,
            visitedKeys: Array.from(visited),
            queue: remainingQueue
          });

          if (remainingQueue.length === 0) {
            const modLabel = batch.moduleTitle ? `'${batch.moduleTitle}'` : "actual";
            await sendRuntimeMessage({
              type: "STOP_BATCH",
              reason: `Módulo ${modLabel} completado (${count} sesiones descargadas).`
            });
            showToast(`✓ Módulo completado (${count} sesiones)`);
            break;
          }

          const nextUrl = remainingQueue[0];
          showToast(`Módulo (${count}): avanzando a la siguiente sesión...`);
          await wait(700);
          location.assign(nextUrl);
          break;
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
    onDomMutation();
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    (async () => {
      switch (msg?.type) {
        case "GET_PAGE_STATUS": {
          const state = await sendRuntimeMessage({ type: "GET_STATE" });
          if (activeAdapter.hasHtmlBundle && activeAdapter.hasHtmlBundle() && !latestBundlePayload) {
            requestBundleFromFrames(state?.settings?.includeTimestamps !== false);
            await wait(350);
          }

          const extracted = extractCurrentSession();
          const fallbackMeta =
            typeof activeAdapter.extractMetadata === "function"
              ? activeAdapter.extractMetadata()
              : { learningPath: "", course: "", module: "", title: document.title };
          const moduleInfo =
            typeof activeAdapter.getCurrentModuleInfo === "function"
              ? activeAdapter.getCurrentModuleInfo()
              : { moduleTitle: fallbackMeta.module || "", activities: [] };
          const key = extracted ? buildLessonKey(extracted) : "";
          const alreadyDownloaded = Boolean(key && state?.downloadedHistory?.[key]);

          sendResponse({
            ok: true,
            supported: true,
            platform: activeAdapter.name,
            hasTranscript: Boolean(extracted),
            contentType: extracted?.contentType || null,
            cueCount: extracted?.cues ? extracted.cues.length : 0,
            quizCount: extracted?.quiz?.items ? extracted.quiz.items.length : 0,
            fileExt: extracted?.fileExt || "",
            wordCount: extracted?.wordCount || 0,
            videoCount: extracted?.videoCount || 0,
            subtitleCount: extracted?.subtitleCount || 0,
            title: extracted?.title || fallbackMeta.title || document.title,
            learningPath: extracted?.learningPath || fallbackMeta.learningPath || "",
            course: extracted?.course || fallbackMeta.course || "",
            module: extracted?.module || moduleInfo.moduleTitle || fallbackMeta.module || "",
            moduleUrls: moduleInfo.activities.map((a) => a.url),
            alreadyDownloaded,
            hasNext: Boolean(activeAdapter.getNextControl())
          });
          break;
        }

        case "MANUAL_DOWNLOAD": {
          const state = await sendRuntimeMessage({ type: "GET_STATE" });
          if (activeAdapter.hasHtmlBundle && activeAdapter.hasHtmlBundle() && !latestBundlePayload) {
            requestBundleFromFrames(state?.settings?.includeTimestamps !== false);
            for (let i = 0; i < 6 && !latestBundlePayload; i++) {
              await wait(250);
            }
          }

          const extracted = extractCurrentSession();
          if (!extracted) {
            sendResponse({ ok: false, error: "No se detectó contenido ni transcript en esta sesión." });
            break;
          }
          const res = await performDownload(extracted, { isAuto: false });
          if (res?.ok) {
            showToast(formatDownloadToast(extracted));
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
  setTimeout(async () => {
    try {
      const state = await sendRuntimeMessage({ type: "GET_STATE" });
      if (state?.batchState?.active && state.batchState.mode === "module" && !batchRunning) {
        runBatchStep();
      }
    } catch (_) {
      // Ignore extension context errors
    }
  }, 1000);
})();
