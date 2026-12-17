(function defineXZen(global) {
  "use strict";

  const defaults = Object.freeze({
    feedWidth: 900,
    postTextSize: 18,
    hideRightRail: true
  });

  function normalizeFeedWidth(value) {
    if (!Number.isFinite(value)) return defaults.feedWidth;

    const clamped = Math.min(1200, Math.max(560, value));
    return Math.round(clamped / 20) * 20;
  }

  function normalizePostTextSize(value) {
    if (!Number.isFinite(value)) return defaults.postTextSize;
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

  function getPostLandmark(
    article,
    suffix,
    ids = article.getAttribute("aria-labelledby")?.split(/\s+/)
  ) {
    if (!ids) return null;
    for (const id of ids) {
      if (!id.endsWith(`-${suffix}`)) continue;
      const element = article.ownerDocument.getElementById(id);
      if (element && article.contains(element)) return element;
    }
    return null;
  }

  function isPageMutation({ target }) {
    const element = target.nodeType === 1 ? target : target.parentElement;
    return !element?.closest('[id^="x-zen-"]');
  }

  global.X_ZEN = Object.freeze({
    POST_SELECTOR: 'article[data-testid="tweet"], [role="article"][data-href]',
    defaults,
    getPostLandmark,
    isPageMutation,
    sanitize,
    storageKey: "settings"
  });
})(globalThis);
