(function startTweetOutline() {
  "use strict";

  const OUTLINE_ID = "x-zen-outline";
  const SCAN_DELAY_MS = 140;
  const DISCONNECTED_GRACE_MS = 2000;
  const TOP_READING_OFFSET_PX = 96;
  const { POST_SELECTOR, getPostLandmark, isPageMutation } = globalThis.X_ZEN;
  const { getAnchorLabel } = globalThis.X_ZEN_OUTLINE_LABELS;
  const entriesByKey = new Map();
  const fallbackKeys = new WeakMap();
  let outlineEntries = [];
  let nextAnchorNumber = 1;
  let nextFallbackKey = 1;
  let scanTimer;
  let staleCleanupTimer;
  let activeFrame;
  let currentEntry;

  function isPromoted(article) {
    return (
      article.hasAttribute("data-x-zen-ad") ||
      Boolean(getPostLandmark(article, "promoted")?.textContent.trim())
    );
  }

  function isTrackable(article) {
    return (
      article.isConnected &&
      !isPromoted(article) &&
      Boolean(article.closest('[data-testid="primaryColumn"], main')) &&
      !article.parentElement?.closest(POST_SELECTOR)
    );
  }

  function getArticleKey(article) {
    const ownStatusId = article
      .getAttribute("data-href")
      ?.match(/\/status\/(\d+)/)?.[1];
    if (ownStatusId) return `status:${ownStatusId}`;

    const statusLink =
      article.querySelector('a[href*="/status/"] time')?.closest("a") ??
      article.querySelector('a[href*="/status/"]');
    const statusId = statusLink
      ?.getAttribute("href")
      ?.match(/\/status\/(\d+)/)?.[1];
    if (statusId) return `status:${statusId}`;

    let fallbackKey = fallbackKeys.get(article);
    if (!fallbackKey) {
      fallbackKey = `dom:${nextFallbackKey++}`;
      fallbackKeys.set(article, fallbackKey);
    }
    return fallbackKey;
  }

  function ensureOutline() {
    if (!document.body) return null;

    let outline = document.querySelector(`#${OUTLINE_ID}`);
    if (outline) return outline;

    outline = document.createElement("nav");
    outline.id = OUTLINE_ID;
    outline.setAttribute("aria-label", "Tweet outline");
    outline.dataset.empty = "true";
    outline.innerHTML = `
      <button type="button" class="x-zen-outline-anchor x-zen-outline-current" data-active="true" aria-current="true" hidden>
        <span class="x-zen-outline-label"></span>
      </button>
      <div class="x-zen-outline-track"></div>
    `;
    outline
      .querySelector(".x-zen-outline-current")
      .addEventListener("click", () => {
        if (currentEntry) navigateToEntry(currentEntry);
      });
    outline
      .querySelector(".x-zen-outline-track")
      .addEventListener("scroll", scheduleActiveUpdate, { passive: true });
    document.body.append(outline);
    return outline;
  }

  function updateAnchorLabel(entry) {
    const label = getAnchorLabel(
      entry.article,
      entry.button.dataset.anchorNumber
    );
    const labelElement = entry.button.querySelector(".x-zen-outline-label");
    if (labelElement.textContent === label) return;
    labelElement.textContent = label;
    entry.button.setAttribute("aria-label", `Go to post: ${label}`);
    entry.button.title = label;
  }

  function rememberPosition(entry) {
    if (
      !isTrackable(entry.article) ||
      getArticleKey(entry.article) !== entry.key
    ) return;
    const rect = entry.article.getBoundingClientRect();
    entry.lastKnownTop = window.scrollY + rect.top;
    return rect;
  }

  function navigateToEntry(entry) {
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";
    rememberPosition(entry);
    if (!Number.isFinite(entry.lastKnownTop)) return;
    window.scrollTo({
      top: Math.max(0, entry.lastKnownTop - TOP_READING_OFFSET_PX),
      behavior
    });
  }

  function updateCurrentAnchor(entry) {
    const button = document.querySelector(".x-zen-outline-current");
    const track = document.querySelector(".x-zen-outline-track");
    if (!button || !track) return;
    if (currentEntry !== entry) {
      if (currentEntry) {
        currentEntry.button.dataset.active = "false";
        currentEntry.button.removeAttribute("aria-current");
      }
      if (entry) {
        entry.button.dataset.active = "true";
        entry.button.setAttribute("aria-current", "true");
      }
      currentEntry = entry;
    }
    const entryIsVisible = Boolean(
      entry &&
        entry.button.dataset.disconnected !== "true" &&
        entry.button.offsetTop >= track.scrollTop &&
        entry.button.offsetTop + entry.button.offsetHeight <=
          track.scrollTop + track.clientHeight
    );
    const hidden = !entry || entryIsVisible;
    if (button.hidden !== hidden) button.hidden = hidden;
    if (hidden || button.title === entry.button.title) return;

    const label = entry.button.title;
    button.querySelector(".x-zen-outline-label").textContent = label;
    button.setAttribute("aria-label", `Current post: ${label}`);
    button.title = label;
  }

  function createEntry(article, key) {
    const button = document.createElement("button");
    const entry = { article, button, disconnectedAt: null, key, lastKnownTop: null };
    button.type = "button";
    button.className = "x-zen-outline-anchor";
    button.dataset.anchorNumber = String(nextAnchorNumber++);
    const label = document.createElement("span");
    label.className = "x-zen-outline-label";
    button.append(label);
    button.addEventListener("click", () => {
      updateCurrentAnchor(entry);
      navigateToEntry(entry);
    });
    return entry;
  }

  function updateActiveAnchor() {
    activeFrame = undefined;
    let nearestEntry;
    let nearestDistance = Number.POSITIVE_INFINITY;

    for (const entry of outlineEntries) {
      if (entry.disconnectedAt !== null) continue;
      const rect = rememberPosition(entry);
      if (!rect) continue;
      const distance =
        rect.top <= TOP_READING_OFFSET_PX && rect.bottom >= TOP_READING_OFFSET_PX
          ? 0
          : Math.min(
              Math.abs(rect.top - TOP_READING_OFFSET_PX),
              Math.abs(rect.bottom - TOP_READING_OFFSET_PX)
            );
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestEntry = entry;
      }
    }

    updateCurrentAnchor(nearestEntry);
  }

  function scheduleActiveUpdate() {
    if (activeFrame === undefined) {
      activeFrame = window.requestAnimationFrame(updateActiveAnchor);
    }
  }

  function reconcileTrack(track) {
    outlineEntries.forEach(({ button }, index) => {
      const currentButton = track.children[index];
      if (currentButton !== button) {
        track.insertBefore(button, currentButton ?? null);
      }
    });
  }

  function scanTweets() {
    scanTimer = undefined;
    const outline = ensureOutline();
    if (!outline) return;

    const currentKeys = new Set();
    const currentEntries = [];
    for (const article of document.querySelectorAll(POST_SELECTOR)) {
      if (!isTrackable(article)) continue;
      const key = getArticleKey(article);
      if (currentKeys.has(key)) continue;
      currentKeys.add(key);
      let entry = entriesByKey.get(key);
      if (!entry) {
        entry = createEntry(article, key);
        entriesByKey.set(key, entry);
      } else {
        entry.article = article;
      }

      if (entry.disconnectedAt !== null) {
        entry.disconnectedAt = null;
        entry.button.dataset.disconnected = "false";
      }
      updateAnchorLabel(entry);
      currentEntries.push(entry);
    }

    window.clearTimeout(staleCleanupTimer);
    let nextCleanupDelay = Number.POSITIVE_INFINITY;
    const now = Date.now();
    for (const entry of outlineEntries) {
      if (currentKeys.has(entry.key)) continue;

      if (entry.disconnectedAt === null) {
        entry.disconnectedAt = now;
        entry.button.dataset.disconnected = "true";
      }
      const remaining = DISCONNECTED_GRACE_MS - (now - entry.disconnectedAt);
      if (remaining <= 0 || isPromoted(entry.article)) {
        entry.button.remove();
        entriesByKey.delete(entry.key);
      } else {
        currentEntries.push(entry);
        nextCleanupDelay = Math.min(nextCleanupDelay, remaining);
      }
    }
    if (Number.isFinite(nextCleanupDelay)) {
      staleCleanupTimer = window.setTimeout(scheduleScan, nextCleanupDelay);
    }

    outlineEntries = currentEntries;
    reconcileTrack(outline.querySelector(".x-zen-outline-track"));

    outline.dataset.empty = String(outlineEntries.length === 0);
    updateActiveAnchor();
  }

  function scheduleScan() {
    if (scanTimer === undefined) {
      scanTimer = window.setTimeout(scanTweets, SCAN_DELAY_MS);
    }
  }

  const observer = new MutationObserver((records) => {
    if (records.some(isPageMutation)) scheduleScan();
  });
  const observerOptions = {
    attributes: true,
    attributeFilter: ["data-x-zen-ad", "data-href", "data-testid", "aria-labelledby", "href", "id", "role"],
    characterData: true,
    childList: true,
    subtree: true
  };

  function resumeOutline() {
    observer.observe(document.documentElement, observerOptions);
    scheduleScan();
  }

  window.addEventListener("scroll", scheduleActiveUpdate, { passive: true });
  window.addEventListener("resize", scheduleActiveUpdate, { passive: true });
  window.addEventListener(
    "pagehide",
    () => {
      observer.disconnect();
      window.clearTimeout(scanTimer);
      scanTimer = undefined;
      window.clearTimeout(staleCleanupTimer);
      staleCleanupTimer = undefined;
      if (activeFrame !== undefined) window.cancelAnimationFrame(activeFrame);
      activeFrame = undefined;
    }
  );
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) resumeOutline();
  });
  resumeOutline();
})();
