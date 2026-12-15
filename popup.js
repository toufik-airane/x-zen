(function startPopup() {
  "use strict";

  const { defaults, sanitize, storageKey } = globalThis.X_ZEN;
  const toggle = document.querySelector("#hide-right-rail");
  const feedWidth = document.querySelector("#feed-width");
  const feedWidthValue = document.querySelector("#feed-width-value");
  const postTextSize = document.querySelector("#post-text-size");
  const postTextSizeValue = document.querySelector("#post-text-size-value");
  const status = document.querySelector("#status");
  let statusTimer;
  let currentSettings;
  const controls = [toggle, feedWidth, postTextSize];

  function setControlsDisabled(disabled) {
    for (const control of controls) control.disabled = disabled;
  }

  function showStatus(message, persistent = false) {
    window.clearTimeout(statusTimer);
    status.textContent = message;
    if (!persistent) {
      statusTimer = window.setTimeout(() => {
        status.textContent = "";
      }, 1400);
    }
  }

  function renderSettings() {
    toggle.checked = currentSettings.hideRightRail;
    feedWidth.value = String(currentSettings.feedWidth);
    feedWidthValue.value = `${currentSettings.feedWidth} px`;
    postTextSize.value = String(currentSettings.postTextSize);
    postTextSizeValue.value = `${currentSettings.postTextSize} px`;
  }

  async function saveSettings(change, message) {
    if (!currentSettings || toggle.disabled) return;
    const nextSettings = sanitize({ ...currentSettings, ...change });
    setControlsDisabled(true);
    try {
      await chrome.storage.sync.set({ [storageKey]: nextSettings });
      currentSettings = nextSettings;
      showStatus(message);
    } catch {
      showStatus("Could not save settings. Try again.", true);
    } finally {
      renderSettings();
      setControlsDisabled(false);
    }
  }

  setControlsDisabled(true);
  chrome.storage.sync.get(storageKey).then((result) => {
    currentSettings = sanitize(result[storageKey] ?? defaults);
    renderSettings();
    setControlsDisabled(false);
  }).catch(() => {
    showStatus("Could not load settings. Reopen the popup to try again.", true);
  });

  toggle.addEventListener("change", () => {
    saveSettings(
      { hideRightRail: toggle.checked },
      toggle.checked ? "Right rail removed" : "Right rail restored"
    );
  });

  feedWidth.addEventListener("input", () => {
    feedWidthValue.value = `${feedWidth.value} px`;
  });

  feedWidth.addEventListener("change", () => {
    saveSettings({ feedWidth: Number(feedWidth.value) }, "Feed width updated");
  });

  postTextSize.addEventListener("input", () => {
    postTextSizeValue.value = `${postTextSize.value} px`;
  });

  postTextSize.addEventListener("change", () => {
    saveSettings(
      { postTextSize: Number(postTextSize.value) },
      "Post text size updated"
    );
  });
})();
