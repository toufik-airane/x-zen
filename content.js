(function startXZen() {
  "use strict";

  const { defaults, sanitize, storageKey } = globalThis.X_ZEN;
  const HOME_COOLDOWN_MS = 4000;
  const BACKGROUND_ASSET_PATH = "assets/backgrounds/peaceful-plants.jpg";
  const HOME_LINK_SELECTOR =
    'a[data-testid="AppTabBar_Home_Link"], a[href="/home"][role="link"], nav[aria-label="Primary"] a[href="/home"]';
  const NEW_POSTS_PILL_SELECTOR =
    '[data-testid="primaryColumn"] [data-testid="pillLabel"]';
  const POST_SELECTOR =
    'article[data-testid="tweet"], [role="article"][data-href][aria-labelledby]';
  const HOME_BUTTON_ID = "x-zen-home";
  const REFRESH_BUTTON_ID = "x-zen-refresh";
  const REFRESH_COOLDOWN_KEY = "refreshCooldownUntil";
  const CORE_INTERFACE_SELECTORS = Object.freeze([
    "#x-zen-refresh",
    "#x-zen-home",
    "#x-zen-sound",
    "#x-zen-pomodoro",
    "#x-zen-weather"
  ]);
  const UI_REVEAL_FALLBACK_MS = 1000;
  const MEDIA_VIEWER_PATH_PATTERN =
    /\/(?:[^/]+\/status\/\d+\/(?:photo|video)\/\d+|[^/]+\/(?:photo|header_photo))\/?$/;
  const MEDIA_VIEWER_SELECTOR =
    '[role="dialog"] [data-testid="swipe-to-dismiss"]';
  const HOVER_CARD_SELECTOR =
    '[data-testid="HoverCard"], [data-base-ui-portal] > [role="presentation"][data-open] > [data-base-ui-focusable][data-open]:has(.x-avatar):has(a[href$="/following"]):has(a[href$="/verified_followers"])';
  const POMODORO_DURATION_BY_CODE = Object.freeze({
    Digit1: 15,
    Digit2: 30,
    Digit3: 45,
    Numpad1: 15,
    Numpad2: 30,
    Numpad3: 45
  });
  const AD_LABELS = new Set([
    "Ad",
    "Promoted",
    "Sponsored",
    "Advertisement",
    "Anzeige",
    "Gesponsert",
    "Publicidad",
    "Promocionado",
    "Publicité",
    "Sponsorisé",
    "Annuncio",
    "Promosso",
    "Advertentie",
    "Gesponsord",
    "Anúncio",
    "Promovido",
    "広告",
    "プロモーション",
    "광고"
  ]);
  let adScanFrame;
  let forwardingRefresh = false;
  let refreshCooldownUntil = 0;
  let cooldownTimer;
  let interfaceReadyTimer;
  let revealFallbackTimer;
  let revealFrame;
  let waitingForNewPosts = false;
  let newPostsWaitTimer;
  function isExtensionContextAlive() {
    return typeof chrome !== "undefined" && Boolean(chrome.runtime?.id);
  }

  const cooldownReady = chrome.storage.local
    .get(REFRESH_COOLDOWN_KEY)
    .then((result) => {
      const storedValue = Number(result[REFRESH_COOLDOWN_KEY]);
      refreshCooldownUntil = Number.isFinite(storedValue) ? storedValue : 0;
    })
    .catch(() => {});

  function applySettings(value) {
    if (!isExtensionContextAlive()) return;
    const settings = sanitize(value);
    document.documentElement.dataset.xZenHideRightRail = String(
      settings.hideRightRail
    );
    document.documentElement.style.setProperty(
      "--x-zen-feed-width",
      `${settings.feedWidth}px`
    );
    document.documentElement.style.setProperty(
      "--x-zen-post-text-size",
      `${settings.postTextSize}px`
    );
    document.documentElement.style.setProperty(
      "--x-zen-peaceful-background",
      `url("${chrome.runtime.getURL(BACKGROUND_ASSET_PATH)}")`
    );
  }

  function updateMediaViewerState() {
    const mediaViewerOpen =
      MEDIA_VIEWER_PATH_PATTERN.test(location.pathname) ||
      Boolean(document.querySelector(MEDIA_VIEWER_SELECTOR));
    document.documentElement.dataset.xZenMediaViewer = String(mediaViewerOpen);
    const hoverCardOpen = Boolean(document.querySelector(HOVER_CARD_SELECTOR));
    document.documentElement.dataset.xZenHoverCard = String(hoverCardOpen);
  }

  function shakeButton(button) {
    button.classList.remove("x-zen-shake");
    void button.offsetWidth;
    button.classList.add("x-zen-shake");
    window.setTimeout(() => button.classList.remove("x-zen-shake"), 450);
  }

  function showCooldown(trigger) {
    const controls = new Set([
      trigger,
      document.querySelector(`#${HOME_BUTTON_ID}`),
      document.querySelector(`#${REFRESH_BUTTON_ID}`)
    ]);
    controls.delete(null);
    for (const control of controls) control.dataset.cooling = "true";
    window.clearTimeout(cooldownTimer);
    const remainingMs = Math.max(0, refreshCooldownUntil - Date.now());
    cooldownTimer = window.setTimeout(() => {
      for (const control of controls) control.dataset.cooling = "false";
    }, remainingMs);
  }

  function getNewPostsButton() {
    if (location.pathname !== "/home") return null;
    return document
      .querySelector(NEW_POSTS_PILL_SELECTOR)
      ?.closest('button, [role="button"]') ??
      document.querySelector(
        '[data-app-frame] main div:has(+ ul > li[data-index]) > button'
      );
  }

  function clearNewPostsWait() {
    waitingForNewPosts = false;
    window.clearTimeout(newPostsWaitTimer);
    newPostsWaitTimer = undefined;
  }

  function clickHomeLink(homeLink) {
    forwardingRefresh = true;
    try {
      homeLink.click();
    } finally {
      forwardingRefresh = false;
    }
  }

  function refreshPendingPosts() {
    const pendingButton = getNewPostsButton();
    if (!pendingButton) return false;
    if (pendingButton.closest?.("[data-app-frame]")) {
      clearNewPostsWait();
      pendingButton.click();
      return true;
    }
    const homeLink = document.querySelector(HOME_LINK_SELECTOR);
    if (!homeLink) return false;
    clearNewPostsWait();
    clickHomeLink(homeLink);
    return true;
  }

  function waitForNewPostsButton() {
    clearNewPostsWait();
    waitingForNewPosts = true;
    newPostsWaitTimer = window.setTimeout(
      clearNewPostsWait,
      HOME_COOLDOWN_MS
    );
  }

  async function tryRefresh(trigger) {
    await cooldownReady;
    if (!isExtensionContextAlive()) {
      location.reload();
      return;
    }
    if (Date.now() < refreshCooldownUntil) {
      shakeButton(trigger);
      return;
    }

    refreshCooldownUntil = Date.now() + HOME_COOLDOWN_MS;
    showCooldown(trigger);
    try {
      await chrome.storage.local.set({
        [REFRESH_COOLDOWN_KEY]: refreshCooldownUntil
      });
    } catch (error) {
      // Reloaded extensions leave old scripts in open tabs. Storage can throw
      // synchronously here, before there is a Promise to attach a catch to.
      if (!isExtensionContextAlive() || error?.message?.includes("Extension context invalidated")) {
        clearNewPostsWait();
        location.reload();
        return;
      }
      // Other storage failures retain the in-tab cooldown.
    }
    if (!isExtensionContextAlive()) {
      location.reload();
      return;
    }

    if (refreshPendingPosts()) return;
    const homeLink = document.querySelector(HOME_LINK_SELECTOR);
    if (homeLink) {
      if (location.pathname === "/home") {
        waitForNewPostsButton();
      }
      clickHomeLink(homeLink);
    } else if (location.pathname !== "/home") {
      location.assign("/home");
    }
  }

  function activateHome(trigger) {
    if (location.pathname === "/home" && window.scrollY > 0) {
      clearNewPostsWait();
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      return;
    }
    return tryRefresh(trigger);
  }

  function createFloatingControl({ id, label, path, shortcut, title }) {
    const button = document.createElement("button");
    button.id = id;
    button.type = "button";
    button.setAttribute("aria-label", label);
    if (shortcut) button.setAttribute("aria-keyshortcuts", shortcut);
    button.title = title;
    button.innerHTML = `
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="${path}"/>
      </svg>
    `;
    button.addEventListener("click", () =>
      id === HOME_BUTTON_ID ? activateHome(button) : tryRefresh(button)
    );
    document.body.append(button);
    cooldownReady.then(() => {
      if (Date.now() < refreshCooldownUntil) showCooldown(button);
    });
    return button;
  }

  function ensureRefreshButton() {
    if (!document.body || document.querySelector(`#${REFRESH_BUTTON_ID}`)) {
      return;
    }

    createFloatingControl({
      id: REFRESH_BUTTON_ID,
      label: "Refresh Home feed",
      path: "M19.5 6.4V3.5a1 1 0 1 1 2 0v5.2a1 1 0 0 1-1 1h-5.2a1 1 0 1 1 0-2h2.8A7.5 7.5 0 1 0 19 16a1 1 0 1 1 1.86.73A9.5 9.5 0 1 1 19.5 6.4Z",
      shortcut: "Alt+R",
      title: "Refresh Home feed (Alt/Option + R)"
    });
  }

  function ensureHomeButton() {
    if (!document.body) return;

    let button = document.querySelector(`#${HOME_BUTTON_ID}`);
    if (!button) {
      button = createFloatingControl({
        id: HOME_BUTTON_ID,
        label: "Home",
        path: "M12 2 2.5 9.2v12.3h7.1v-7h4.8v7h7.1V9.2L12 2Zm7.7 17.7h-3.5v-7H7.8v7H4.3v-9.6L12 4.3l7.7 5.8v9.6Z",
        title: "Home"
      });
    }

    const isHome = location.pathname === "/home";
    button.dataset.active = String(isHome);
    if (isHome) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }

  function ensureInterfaceControls() {
    ensureHomeButton();
    ensureRefreshButton();
    scheduleInterfaceReveal();
  }

  function revealInterface() {
    if (document.documentElement.dataset.xZenUiReady === "true") return;
    window.clearTimeout(revealFallbackTimer);
    revealFallbackTimer = undefined;
    window.clearInterval(interfaceReadyTimer);
    interfaceReadyTimer = undefined;
    if (revealFrame !== undefined) return;
    revealFrame = window.requestAnimationFrame(() => {
      revealFrame = window.requestAnimationFrame(() => {
        revealFrame = undefined;
        document.documentElement.dataset.xZenUiReady = "true";
      });
    });
  }

  function scheduleInterfaceReveal() {
    if (document.documentElement.dataset.xZenUiReady === "true") return;
    const primaryColumn = document.querySelector('[data-testid="primaryColumn"], main');
    const coreReady = CORE_INTERFACE_SELECTORS.every((selector) =>
      document.querySelector(selector)
    );
    if (!primaryColumn || !coreReady) return;

    const feedHasContent = Boolean(
      primaryColumn.querySelector(POST_SELECTOR)
    );
    if (feedHasContent) {
      revealInterface();
    } else if (revealFallbackTimer === undefined) {
      revealFallbackTimer = window.setTimeout(
        revealInterface,
        UI_REVEAL_FALLBACK_MS
      );
    }
  }

  function handleHomeClick(event) {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const homeLink = event.target.closest?.(HOME_LINK_SELECTOR);
    if (!homeLink) {
      return;
    }

    if (forwardingRefresh) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    activateHome(homeLink);
  }

  function isEditableTarget(target) {
    return (
      target instanceof Element &&
      Boolean(
        target.closest(
          'input, textarea, select, [contenteditable="true"], [role="textbox"]'
        )
      )
    );
  }

  function clickPomodoroControl(selector) {
    const control = document.querySelector(`#x-zen-pomodoro ${selector}`);
    if (!control) return false;
    control.click();
    return true;
  }

  function handleKeyboardShortcut(event) {
    if (
      !event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.repeat ||
      isEditableTarget(event.target)
    ) {
      return;
    }

    let handled = false;

    if (event.code === "KeyR") {
      ensureInterfaceControls();
      const refreshButton = document.querySelector(`#${REFRESH_BUTTON_ID}`);
      if (refreshButton) {
        tryRefresh(refreshButton);
        handled = true;
      }
    } else if (event.code === "KeyP") {
      handled = clickPomodoroControl(".x-zen-pomodoro-toggle");
    } else {
      const duration = POMODORO_DURATION_BY_CODE[event.code];
      if (duration) {
        handled = clickPomodoroControl(`[data-minutes="${duration}"]`);
      }
    }

    if (handled) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function isPromotedPost(article) {
    if (article.matches('[role="article"][data-href][aria-labelledby]')) {
      const landmarkIds = article.getAttribute("aria-labelledby").split(/\s+/);
      const landmark = (suffix) => {
        const id = landmarkIds.find((value) => value.endsWith(suffix));
        const element = id ? document.getElementById(id) : null;
        return element && article.contains(element) ? element : null;
      };
      if (landmark("-promoted")?.textContent.trim()) return true;
      // Some sponsored cards omit the disclosure and timestamp. Require an
      // ad-click identifier in the post's own attachments, never its text.
      if (landmark("-time")) return false;
      const attachments = landmark("-attachments");
      return [...(attachments?.querySelectorAll('a[href*="twclid="]') ?? [])].some(
        (link) => {
          if (link.closest(POST_SELECTOR) !== article) return false;
          try {
            const url = new URL(link.getAttribute("href"), location.origin);
            return /^https?:$/.test(url.protocol) && Boolean(url.searchParams.get("twclid"));
          } catch {
            return false;
          }
        }
      );
    }

    return [...article.querySelectorAll("span")].some(
      (span) =>
        AD_LABELS.has(span.textContent.trim()) &&
        !span.closest('[data-testid="tweetText"], [data-testid="User-Name"]')
    );
  }

  function markPromotedPosts() {
    adScanFrame = undefined;
    const promotedRows = new Set();
    for (const article of document.querySelectorAll(POST_SELECTOR)) {
      const isAd = isPromotedPost(article);
      article.toggleAttribute("data-x-zen-ad", isAd);
      const row = article.closest("li[data-index]");
      if (isAd && row) promotedRows.add(row);
    }
    // Recycled virtual rows must lose the marker when their post changes.
    for (const row of document.querySelectorAll("li[data-index][data-x-zen-ad]")) {
      if (!promotedRows.has(row)) row.removeAttribute("data-x-zen-ad");
    }
    for (const row of promotedRows) row.toggleAttribute("data-x-zen-ad", true);
  }

  function scheduleAdScan() {
    updateMediaViewerState();
    ensureInterfaceControls();
    if (waitingForNewPosts) refreshPendingPosts();
    if (adScanFrame === undefined) {
      adScanFrame = window.requestAnimationFrame(markPromotedPosts);
    }
  }

  applySettings(defaults);
  updateMediaViewerState();

  chrome.storage.sync
    .get(storageKey)
    .then((result) => {
      applySettings(result[storageKey]);
    })
    .catch(() => {});

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "sync" && changes[storageKey]) {
      applySettings(changes[storageKey].newValue);
    }
  });

  function handleNavigation() {
    if (location.pathname !== "/home") clearNewPostsWait();
    scheduleAdScan();
  }

  window.addEventListener("popstate", handleNavigation);
  window.navigation?.addEventListener("currententrychange", handleNavigation);

  document.addEventListener("click", handleHomeClick, true);
  window.addEventListener("keydown", handleKeyboardShortcut, true);
  window.addEventListener(
    "pagehide",
    () => {
      window.clearTimeout(revealFallbackTimer);
      revealFallbackTimer = undefined;
      clearNewPostsWait();
      window.clearInterval(interfaceReadyTimer);
      interfaceReadyTimer = undefined;
      window.cancelAnimationFrame(revealFrame);
      revealFrame = undefined;
      window.cancelAnimationFrame(adScanFrame);
      adScanFrame = undefined;
    }
  );
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    if (document.documentElement.dataset.xZenUiReady !== "true") {
      interfaceReadyTimer = window.setInterval(scheduleInterfaceReveal, 25);
    }
    scheduleAdScan();
  });
  new MutationObserver((records) => {
    if (records.some(({ target }) => {
      const element = target.nodeType === 1 ? target : target.parentElement;
      return !element?.closest('[id^="x-zen-"]');
    })) scheduleAdScan();
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["aria-labelledby", "data-href", "data-open", "href", "id"]
  });
  interfaceReadyTimer = window.setInterval(scheduleInterfaceReveal, 25);
  scheduleAdScan();
  ensureInterfaceControls();
})();
