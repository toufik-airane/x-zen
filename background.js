(function startBackground() {
  "use strict";

  const ENABLED_KEY = "hourlyBellEnabled";
  const ALARM_NAME = "x-zen-hourly-bell";
  const PLAY_MESSAGE = "x-zen-play-hourly-bell";
  const STOP_MESSAGE = "x-zen-stop-hourly-bell";
  const PREVIEW_MESSAGE = "x-zen-preview-hourly-bell";
  const WAKE_MESSAGE = "x-zen-wake-hourly-bell";
  const OFFSCREEN_DOCUMENT_PATH = "offscreen.html";
  const HOUR_MS = 60 * 60 * 1000;
  let offscreenCreation;
  let bellRevision = 0;
  let alarmSync = Promise.resolve();

  // The sound toggle lives in session storage so it resets each browser
  // session; expose it to content scripts so x.com can render the button.
  runSafely(exposeSessionStorage(), "expose the bell setting");

  function exposeSessionStorage() {
    return chrome.storage.session.setAccessLevel({
      accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS"
    });
  }

  function getNextHour(timestamp = Date.now()) {
    // Not all local time zones are a whole number of hours from UTC.
    const localTime = timestamp - new Date(timestamp).getTimezoneOffset() * 60000;
    return timestamp + HOUR_MS - localTime % HOUR_MS;
  }

  function runSafely(task, action) {
    void task.catch((error) => {
      console.error(`x-zen could not ${action}`, error);
    });
  }

  function syncAlarm() {
    // Serialize updates so a slow enable cannot recreate an alarm after disable.
    alarmSync = alarmSync.catch(() => {}).then(async () => {
      const revision = bellRevision;
      const result = await chrome.storage.session.get(ENABLED_KEY);
      await chrome.alarms.clearAll();
      if (revision === bellRevision && result[ENABLED_KEY] === true) {
        await chrome.alarms.create(ALARM_NAME, {
          periodInMinutes: 60,
          when: getNextHour()
        });
      }
    });
    return alarmSync;
  }

  function getOffscreenContexts() {
    return chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH)]
    });
  }

  function ensureOffscreenDocument() {
    if (!offscreenCreation) {
      offscreenCreation = (async () => {
        const contexts = await getOffscreenContexts();
        if (contexts.length > 0) return;
        await chrome.offscreen.createDocument({
          url: OFFSCREEN_DOCUMENT_PATH,
          reasons: ["AUDIO_PLAYBACK"],
          justification: "Play the user-enabled hourly singing-bowl bell."
        });
      })().finally(() => {
        offscreenCreation = undefined;
      });
    }
    return offscreenCreation;
  }

  async function playBellIfEnabled() {
    const revision = bellRevision;
    const result = await chrome.storage.session.get(ENABLED_KEY);
    if (revision !== bellRevision || result[ENABLED_KEY] !== true) return;
    await ensureOffscreenDocument();
    const latest = await chrome.storage.session.get(ENABLED_KEY);
    if (revision !== bellRevision || latest[ENABLED_KEY] !== true) return;
    await chrome.runtime.sendMessage({ type: PLAY_MESSAGE });
  }

  async function stopBell() {
    const revision = bellRevision;
    const contexts = await getOffscreenContexts();
    if (revision === bellRevision && contexts.length > 0) {
      await chrome.runtime.sendMessage({ type: STOP_MESSAGE });
    }
  }

  chrome.runtime.onInstalled.addListener(() => {
    runSafely(syncAlarm(), "schedule the hourly bell");
  });

  chrome.runtime.onStartup.addListener(() => {
    runSafely(syncAlarm(), "restore the hourly bell");
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "session" && changes[ENABLED_KEY]) {
      bellRevision += 1;
      runSafely(syncAlarm(), "update the hourly bell");
      if (changes[ENABLED_KEY].newValue !== true) {
        runSafely(stopBell(), "stop the hourly bell");
      }
    }
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== ALARM_NAME) return;
    runSafely(playBellIfEnabled(), "play the hourly bell");
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === PREVIEW_MESSAGE) {
      runSafely(playBellIfEnabled(), "play the bell preview");
    } else if (message?.type === WAKE_MESSAGE) {
      // Content scripts call this before reading session storage: expose it,
      // confirm, then let the sender retry.
      exposeSessionStorage().then(
        () => sendResponse(true),
        () => sendResponse(false)
      );
      return true;
    }
  });

  runSafely(syncAlarm(), "initialize the hourly bell");
})();
