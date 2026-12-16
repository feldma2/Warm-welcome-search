(function () {
  "use strict";

  if (window.__warmIntrosCompanionLoaded) return;
  window.__warmIntrosCompanionLoaded = true;

  const utils = window.WarmIntrosConnectionUtils;
  let running = false;
  let source = null;
  let timer = null;
  let quietRounds = 0;

  function notify(type, extra) {
    chrome.runtime.sendMessage({ type, source, ...extra }).catch(() => {});
  }

  async function setCaptureState() {
    await chrome.storage.local.set({ capture: { running, source } });
  }

  async function scan() {
    if (!source) return 0;
    const found = utils.extractConnections(document, source, window.location.href);
    const stored = await chrome.storage.local.get({ connections: [] });
    const connections = utils.mergeConnections(stored.connections, found);
    await chrome.storage.local.set({ connections });
    notify("warm-intros:progress", { found: found.length, total: connections.length });
    return connections.length;
  }

  async function stopCapture(reason) {
    running = false;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    await setCaptureState();
    const total = await scan();
    notify("warm-intros:stopped", { reason, total });
  }

  async function captureRound() {
    if (!running) return;
    await scan();

    const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 8;
    quietRounds = atBottom ? quietRounds + 1 : 0;
    if (quietRounds >= 5) {
      await stopCapture("bottom");
      return;
    }

    window.scrollBy(0, Math.max(500, window.innerHeight * 0.85));
    timer = setTimeout(() => void captureRound(), 1000);
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "warm-intros:start" && !running) {
      source = message.source;
      running = true;
      quietRounds = 0;
      void setCaptureState();
      notify("warm-intros:started");
      void captureRound();
    }
    if (message.type === "warm-intros:stop") {
      void stopCapture("user");
    }
    if (message.type === "warm-intros:scan") {
      void scan();
    }
  });
})();
