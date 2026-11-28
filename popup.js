"use strict";

const els = {
  platformPill: document.getElementById("platform-pill"),
  toggleAuto: document.getElementById("toggle-auto"),
  toggleTimestamps: document.getElementById("toggle-timestamps"),
  toggleDocuments: document.getElementById("toggle-documents"),
  sessionCourse: document.getElementById("session-course"),
  sessionTitle: document.getElementById("session-title"),
  sessionCues: document.getElementById("session-cues"),
  btnDownloadNow: document.getElementById("btn-download-now"),
  btnBatchModule: document.getElementById("btn-batch-module"),
  btnBatch: document.getElementById("btn-batch"),
  statusMsg: document.getElementById("status-msg"),
  historyList: document.getElementById("history-list"),
  btnClearHistory: document.getElementById("btn-clear-history")
};

let currentTabId = null;
let pageSupported = false;
let batchActive = false;
let batchMode = "course";
let currentModuleTitle = "";
let currentModuleUrls = [];

function showStatus(text) {
  if (!text) {
    els.statusMsg.hidden = true;
    els.statusMsg.textContent = "";
    return;
  }
  els.statusMsg.hidden = false;
  els.statusMsg.textContent = text;
}

function renderHistory(historyList = []) {
  els.historyList.innerHTML = "";
  const recent = historyList.slice(0, 5);
  if (recent.length === 0) {
    const li = document.createElement("li");
    li.className = "history-empty";
    li.textContent = "Aún no hay descargas registradas.";
    els.historyList.appendChild(li);
    return;
  }

  for (const item of recent) {
    const li = document.createElement("li");
    li.className = "history-item";

    const title = document.createElement("div");
    title.className = "history-item-title";
    title.textContent = item.title || "Sesión";

    const sub = document.createElement("div");
    sub.className = "history-item-sub";
    const scope = [item.course, item.module].filter(Boolean).join(" › ");
    sub.textContent = scope || item.filename || "";

    li.appendChild(title);
    li.appendChild(sub);
    els.historyList.appendChild(li);
  }
}

function renderBatchButton(batchState) {
  batchActive = Boolean(batchState?.active);
  batchMode = batchState?.mode === "module" ? "module" : "course";

  const moduleReady = pageSupported && currentModuleUrls.length > 0;

  if (batchActive && batchMode === "module") {
    els.btnBatchModule.classList.remove("btn-secondary");
    els.btnBatchModule.classList.add("btn-danger");
    els.btnBatchModule.disabled = false;
    els.btnBatchModule.textContent = `Detener módulo (${batchState.count || 0})`;

    els.btnBatch.classList.remove("btn-danger");
    els.btnBatch.classList.add("btn-secondary");
    els.btnBatch.disabled = true;
    els.btnBatch.textContent = "Descargar curso en lote";
  } else if (batchActive) {
    els.btnBatch.classList.remove("btn-secondary");
    els.btnBatch.classList.add("btn-danger");
    els.btnBatch.disabled = false;
    els.btnBatch.textContent = `Detener descarga en lote (${batchState.count || 0})`;

    els.btnBatchModule.classList.remove("btn-danger");
    els.btnBatchModule.classList.add("btn-secondary");
    els.btnBatchModule.disabled = true;
    els.btnBatchModule.textContent = moduleReady
      ? `Descargar módulo actual (${currentModuleUrls.length})`
      : "Descargar módulo actual";
  } else {
    els.btnBatch.classList.remove("btn-danger");
    els.btnBatch.classList.add("btn-secondary");
    els.btnBatch.disabled = !pageSupported;
    els.btnBatch.textContent = "Descargar curso en lote";

    els.btnBatchModule.classList.remove("btn-danger");
    els.btnBatchModule.classList.add("btn-secondary");
    els.btnBatchModule.disabled = !moduleReady;
    els.btnBatchModule.textContent = moduleReady
      ? `Descargar módulo actual (${currentModuleUrls.length})`
      : "Descargar módulo actual";
  }

  if (batchState?.lastError && !batchActive) {
    showStatus(batchState.lastError);
  }
}

async function refreshState() {
  const state = await chrome.runtime.sendMessage({ type: "GET_STATE" });
  if (state?.ok) {
    els.toggleAuto.checked = state.settings.autoDownload;
    els.toggleTimestamps.checked = state.settings.includeTimestamps;
    els.toggleDocuments.checked = state.settings.downloadDocuments;
    renderHistory(state.historyList);
    renderBatchButton(state.batchState);
  }
}

async function refreshPageStatus() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  currentTabId = tab?.id ?? null;

  if (typeof currentTabId !== "number") {
    els.platformPill.textContent = "Sin pestaña";
    els.sessionTitle.textContent = "No hay pestaña activa.";
    return;
  }

  try {
    const res = await chrome.tabs.sendMessage(currentTabId, { type: "GET_PAGE_STATUS" });
    if (res?.ok && res.supported) {
      pageSupported = true;
      els.platformPill.textContent = res.platform;
      els.platformPill.className = "pill pill-active";

      const scope = [res.course, res.module].filter(Boolean).join(" › ");
      els.sessionCourse.textContent = scope || res.platform;
      els.sessionTitle.textContent = res.title || "Sesión actual";

      currentModuleTitle = res.module || "";
      currentModuleUrls = Array.isArray(res.moduleUrls) ? res.moduleUrls : [];

      if (res.hasTranscript) {
        if (res.contentType === "html_bundle") {
          const videoPart = res.videoCount > 0 ? ` · ${res.videoCount} video(s)` : "";
          els.sessionCues.textContent = `Lectura interactiva · ${res.wordCount} palabras${videoPart}${
            res.alreadyDownloaded ? " · Ya descargado" : ""
          }`;
          els.btnDownloadNow.textContent = "Descargar sesión actual (.md)";
        } else if (res.contentType === "quiz") {
          els.sessionCues.textContent = `Quiz · ${res.quizCount} preguntas${
            res.alreadyDownloaded ? " · Ya descargado" : ""
          }`;
          els.btnDownloadNow.textContent = "Descargar sesión actual (.md)";
        } else if (res.contentType === "document") {
          const ext = res.fileExt || "pdf";
          els.sessionCues.textContent = `Documento (.${ext})${
            res.alreadyDownloaded ? " · Ya descargado" : ""
          }`;
          els.btnDownloadNow.textContent = `Descargar documento (.${ext})`;
        } else {
          els.sessionCues.textContent = `${res.cueCount} líneas detectadas${
            res.alreadyDownloaded ? " · Ya descargado" : ""
          }`;
          els.btnDownloadNow.textContent = "Descargar sesión actual (.md)";
        }
        els.btnDownloadNow.disabled = false;
      } else {
        els.sessionCues.textContent = "Sin contenido ni transcript detectado en esta sesión";
        els.btnDownloadNow.textContent = "Descargar sesión actual (.md)";
        els.btnDownloadNow.disabled = true;
      }

      await refreshState();
      return;
    }
  } catch (_) {
    // Content script not injected on this host
  }

  pageSupported = false;
  currentModuleTitle = "";
  currentModuleUrls = [];
  els.platformPill.textContent = "Página no compatible";
  els.platformPill.className = "pill pill-muted";
  els.sessionCourse.textContent = "Plataformas soportadas: Google Skills";
  els.sessionTitle.textContent = "Abre una sesión de curso en skills.google";
  els.sessionCues.textContent = "—";
  els.btnDownloadNow.disabled = true;
  if (!batchActive) {
    els.btnBatch.disabled = true;
    els.btnBatchModule.disabled = true;
  }
}

els.toggleAuto.addEventListener("change", async () => {
  await chrome.runtime.sendMessage({
    type: "UPDATE_SETTINGS",
    autoDownload: els.toggleAuto.checked
  });
});

els.toggleTimestamps.addEventListener("change", async () => {
  await chrome.runtime.sendMessage({
    type: "UPDATE_SETTINGS",
    includeTimestamps: els.toggleTimestamps.checked
  });
});

els.toggleDocuments.addEventListener("change", async () => {
  await chrome.runtime.sendMessage({
    type: "UPDATE_SETTINGS",
    downloadDocuments: els.toggleDocuments.checked
  });
});

els.btnDownloadNow.addEventListener("click", async () => {
  if (typeof currentTabId !== "number") return;
  els.btnDownloadNow.disabled = true;
  showStatus("Descargando transcript...");
  try {
    const res = await chrome.tabs.sendMessage(currentTabId, { type: "MANUAL_DOWNLOAD" });
    if (res?.ok) {
      showStatus(`Guardado en Descargas/${res.filename}`);
      await refreshState();
      await refreshPageStatus();
    } else {
      showStatus(res?.error || "No se pudo descargar el transcript.");
    }
  } catch (err) {
    showStatus("Error al comunicarse con la página.");
  } finally {
    els.btnDownloadNow.disabled = false;
  }
});

els.btnBatchModule.addEventListener("click", async () => {
  if (batchActive && batchMode === "module") {
    await chrome.runtime.sendMessage({ type: "STOP_BATCH", reason: "Descarga de módulo detenida." });
    await refreshState();
    return;
  }

  if (typeof currentTabId !== "number" || currentModuleUrls.length === 0) return;
  showStatus(`Iniciando descarga del módulo (${currentModuleUrls.length} sesiones)...`);
  await chrome.runtime.sendMessage({
    type: "START_BATCH",
    tabId: currentTabId,
    mode: "module",
    moduleTitle: currentModuleTitle,
    queue: currentModuleUrls
  });
  await refreshState();
});

els.btnBatch.addEventListener("click", async () => {
  if (batchActive) {
    await chrome.runtime.sendMessage({ type: "STOP_BATCH", reason: "Detenido por el usuario." });
    await refreshState();
    return;
  }

  if (typeof currentTabId !== "number") return;
  showStatus("Iniciando descarga por lote...");
  await chrome.runtime.sendMessage({ type: "START_BATCH", tabId: currentTabId, mode: "course" });
  await refreshState();
});

els.btnClearHistory.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "CLEAR_HISTORY" });
  showStatus("Historial limpiado.");
  await refreshState();
  await refreshPageStatus();
});

chrome.storage.onChanged.addListener(() => {
  refreshState().catch(() => {});
});

(async () => {
  await refreshState();
  await refreshPageStatus();
})();
