(function defineXZenSettings(global) {
  "use strict";

  const defaults = Object.freeze({
    feedWidth: 900,
    postTextSize: 18,
    hideRightRail: true
  });

  function normalizeFeedWidth(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return defaults.feedWidth;
    }

    const clamped = Math.min(1200, Math.max(560, value));
    return Math.round(clamped / 20) * 20;
  }

  function normalizePostTextSize(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return defaults.postTextSize;
    }
    return Math.round(Math.min(24, Math.max(15, value)));
  }

  function sanitize(value) {
    return {
      feedWidth: normalizeFeedWidth(value?.feedWidth),
      postTextSize: normalizePostTextSize(value?.postTextSize),
      hideRightRail:
        typeof value?.hideRightRail === "boolean"
          ? value.hideRightRail
          : defaults.hideRightRail
    };
  }

  global.X_ZEN = Object.freeze({
    defaults,
    sanitize,
    storageKey: "settings"
  });
})(globalThis);
