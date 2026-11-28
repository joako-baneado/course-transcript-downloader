"use strict";

const DEFAULT_SETTINGS = {
  autoDownload: true,
  includeTimestamps: true,
  downloadDocuments: true
};

const DEFAULT_BATCH_STATE = {
  active: false,
  mode: "course",
  tabId: null,
  moduleTitle: "",
  queue: [],
  count: 0,
  visitedKeys: [],
  lastError: null
};

async function getStorageData() {
  const data = await chrome.storage.local.get([
    "autoDownload",
    "includeTimestamps",
    "downloadDocuments",
    "downloadedHistory",
    "batchState"
  ]);

  return {
    settings: {
      autoDownload:
        typeof data.autoDownload === "boolean" ? data.autoDownload : DEFAULT_SETTINGS.autoDownload,
      includeTimestamps:
        typeof data.includeTimestamps === "boolean"
          ? data.includeTimestamps
          : DEFAULT_SETTINGS.includeTimestamps,
      downloadDocuments:
        typeof data.downloadDocuments === "boolean"
          ? data.downloadDocuments
          : DEFAULT_SETTINGS.downloadDocuments
    },
    downloadedHistory: data.downloadedHistory || {},
    batchState: data.batchState || { ...DEFAULT_BATCH_STATE }
  };
}

function flashBadge(tabId, text = "OK", color = "#16a34a") {
  if (typeof tabId !== "number") return;
  try {
    chrome.action.setBadgeBackgroundColor({ color, tabId });
    chrome.action.setBadgeText({ text, tabId });
    setTimeout(() => {
      chrome.action.setBadgeText({ text: "", tabId });
    }, 3000);
  } catch (_) {
    // Tab may have closed
  }
}

async function handleDownloadTranscript(msg, sender) {
  const { key, filename, content, fileUrl, isDocument, meta, isAuto } = msg;
  const { settings, downloadedHistory } = await getStorageData();

  if (isAuto && !settings.autoDownload) {
    return { ok: true, skipped: true, reason: "auto_disabled" };
  }

  if (isAuto && isDocument && !settings.downloadDocuments) {
    return { ok: true, skipped: true, reason: "documents_disabled" };
  }

  if (isAuto && key && downloadedHistory[key]) {
    return { ok: true, skipped: true, reason: "already_downloaded" };
  }

  const downloadUrl =
    fileUrl && /^https?:\/\//i.test(fileUrl)
      ? fileUrl
      : `data:text/markdown;charset=utf-8,${encodeURIComponent(content)}`;

  const downloadId = await chrome.downloads.download({
    url: downloadUrl,
    filename,
    saveAs: false,
    conflictAction: isAuto ? "uniquify" : "overwrite"
  });

  if (key) {
    downloadedHistory[key] = {
      title: meta?.title || "Untitled",
      course: meta?.course || "",
      module: meta?.module || "",
      platform: meta?.platform || "",
      filename,
      url: meta?.url || "",
      downloadedAt: Date.now()
    };
    await chrome.storage.local.set({ downloadedHistory });
  }

  if (sender && sender.tab && typeof sender.tab.id === "number") {
    flashBadge(sender.tab.id, "OK");
  }

  return { ok: true, skipped: false, downloadId, filename };
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get([
    "autoDownload",
    "includeTimestamps",
    "downloadDocuments"
  ]);
  const patch = {};
  if (typeof existing.autoDownload !== "boolean") patch.autoDownload = DEFAULT_SETTINGS.autoDownload;
  if (typeof existing.includeTimestamps !== "boolean") {
    patch.includeTimestamps = DEFAULT_SETTINGS.includeTimestamps;
  }
  if (typeof existing.downloadDocuments !== "boolean") {
    patch.downloadDocuments = DEFAULT_SETTINGS.downloadDocuments;
  }
  if (Object.keys(patch).length > 0) {
    await chrome.storage.local.set(patch);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg?.type) {
      case "DOWNLOAD_TRANSCRIPT": {
        const result = await handleDownloadTranscript(msg, sender);
        sendResponse(result);
        break;
      }

      case "GET_STATE": {
        const { settings, downloadedHistory, batchState } = await getStorageData();
        const historyList = Object.entries(downloadedHistory)
          .map(([key, item]) => ({ key, ...item }))
          .sort((a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0));
        sendResponse({ ok: true, settings, historyList, downloadedHistory, batchState });
        break;
      }

      case "UPDATE_SETTINGS": {
        const patch = {};
        if (typeof msg.autoDownload === "boolean") patch.autoDownload = msg.autoDownload;
        if (typeof msg.includeTimestamps === "boolean") {
          patch.includeTimestamps = msg.includeTimestamps;
        }
        if (typeof msg.downloadDocuments === "boolean") {
          patch.downloadDocuments = msg.downloadDocuments;
        }
        await chrome.storage.local.set(patch);
        const state = await getStorageData();
        sendResponse({ ok: true, settings: state.settings });
        break;
      }

      case "CLEAR_HISTORY": {
        await chrome.storage.local.set({ downloadedHistory: {} });
        sendResponse({ ok: true });
        break;
      }

      case "START_BATCH": {
        const batchState = {
          active: true,
          mode: msg.mode === "module" ? "module" : "course",
          tabId: msg.tabId,
          moduleTitle: msg.moduleTitle || "",
          queue: Array.isArray(msg.queue) ? msg.queue : [],
          count: 0,
          visitedKeys: [],
          lastError: null
        };
        await chrome.storage.local.set({ batchState });
        if (typeof msg.tabId === "number") {
          chrome.tabs.sendMessage(msg.tabId, { type: "BATCH_TICK" }).catch(() => {});
        }
        sendResponse({ ok: true, batchState });
        break;
      }

      case "STOP_BATCH": {
        const { batchState } = await getStorageData();
        const nextState = {
          ...batchState,
          active: false,
          lastError: msg.reason || null
        };
        await chrome.storage.local.set({ batchState: nextState });
        if (typeof nextState.tabId === "number") {
          chrome.tabs.sendMessage(nextState.tabId, { type: "BATCH_STOPPED" }).catch(() => {});
        }
        sendResponse({ ok: true, batchState: nextState });
        break;
      }

      case "BATCH_PROGRESS": {
        const { batchState } = await getStorageData();
        const nextState = {
          ...batchState,
          ...(typeof msg.active === "boolean" ? { active: msg.active } : {}),
          ...(typeof msg.count === "number" ? { count: msg.count } : {}),
          ...(Array.isArray(msg.visitedKeys) ? { visitedKeys: msg.visitedKeys } : {}),
          ...(Array.isArray(msg.queue) ? { queue: msg.queue } : {}),
          ...(msg.lastError !== undefined ? { lastError: msg.lastError } : {})
        };
        await chrome.storage.local.set({ batchState: nextState });
        sendResponse({ ok: true, batchState: nextState });
        break;
      }

      default:
        sendResponse({ ok: false, error: "Unknown message type" });
    }
  })().catch((err) => {
    sendResponse({ ok: false, error: err?.message || String(err) });
  });

  return true;
});
