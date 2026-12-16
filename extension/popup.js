(function () {
  "use strict";

  const utils = window.WarmIntrosConnectionUtils;
  const startButton = document.getElementById("start");
  const stopButton = document.getElementById("stop");
  const exportButton = document.getElementById("export");
  const clearButton = document.getElementById("clear");
  const status = document.getElementById("site-status");
  const progress = document.getElementById("progress");
  const count = document.getElementById("count");
  let connections = [];
  let currentTab = null;
  let currentSource = null;

  function render() {
    count.textContent = String(connections.length);
    exportButton.disabled = connections.length === 0;
    clearButton.disabled = connections.length === 0;
    startButton.hidden = !currentSource;
    if (currentSource === "linkedin") {
      status.textContent = "LinkedIn connections page ready. Start capture, then leave the tab open while it scrolls.";
    } else if (currentSource === "facebook") {
      status.textContent = "Facebook friends page ready. Start capture, then leave the tab open while it scrolls.";
    }
  }

  async function refreshTab() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    currentTab = tabs[0] || null;
    currentSource = currentTab && currentTab.url ? utils.detectSource(currentTab.url) : null;
    render();
  }

  async function refreshStorage() {
    const stored = await chrome.storage.local.get({ connections: [], capture: { running: false } });
    connections = stored.connections;
    stopButton.hidden = !stored.capture.running;
    render();
  }

  startButton.addEventListener("click", async () => {
    if (!currentTab || !currentSource) return;
    startButton.disabled = true;
    progress.textContent = "";
    try {
      await chrome.scripting.executeScript({
        target: { tabId: currentTab.id },
        files: ["connection-utils.js", "content.js"],
      });
      await chrome.tabs.sendMessage(currentTab.id, {
        type: "warm-intros:start",
        source: currentSource,
      });
      stopButton.hidden = false;
      startButton.hidden = true;
      progress.textContent = "Capturing the names and profile links loaded on the page…";
    } catch {
      progress.textContent = "This page couldn't be read. Reopen your own connections page and try again.";
    } finally {
      startButton.disabled = false;
    }
  });

  stopButton.addEventListener("click", async () => {
    if (!currentTab) return;
    try {
      await chrome.tabs.sendMessage(currentTab.id, { type: "warm-intros:stop" });
      progress.textContent = "Capture stopped. You can download your CSV now.";
    } catch {
      progress.textContent = "Capture stopped when its page was closed. Your saved contacts are still here.";
    }
    stopButton.hidden = true;
    startButton.hidden = !currentSource;
  });

  exportButton.addEventListener("click", () => {
    const blob = new Blob([utils.connectionsToCsv(connections)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `warm-intros-connections-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    progress.textContent = "CSV downloaded. Upload it in Warm Intros.";
  });

  clearButton.addEventListener("click", async () => {
    if (!window.confirm("Remove all contacts saved by this extension?")) return;
    await chrome.storage.local.set({ connections: [] });
    connections = [];
    progress.textContent = "Saved contacts cleared.";
    render();
  });

  document.getElementById("lookup").addEventListener("click", () => {
    void chrome.tabs.create({ url: chrome.runtime.getURL("lookup.html") });
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "warm-intros:progress") {
      progress.textContent = `Capture running… ${message.total} contacts saved.`;
    }
    if (message.type === "warm-intros:stopped") {
      stopButton.hidden = true;
      startButton.hidden = !currentSource;
      progress.textContent = `Capture finished. ${message.total} contacts are ready to download.`;
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.connections) {
      connections = changes.connections.newValue || [];
      render();
    }
  });

  void refreshTab();
  void refreshStorage();
})();
