import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const sharedSource = await readFile(new URL("../shared.js", import.meta.url), "utf8");
const contentSource = await readFile(
  new URL("../content.js", import.meta.url),
  "utf8"
);

function createContentHarness({
  pathname = "/home",
  pendingPosts,
  posts = [],
  marked = new Set(),
  scrollY = 0,
  searchFieldRendered,
  setCooldown = () => {},
  loadSettings = async () => ({})
} = {}) {
  let documentClickHandler;
  let documentMouseDownHandler;
  let exploreClicks = 0;
  let searchBlurs = 0;
  let searchFocuses = 0;
  let storageListener;
  let feed;
  let homeClicks = 0;
  let reloads = 0;
  const observerCallbacks = new Set();
  const windowListeners = new Map();
  const navigationListeners = new Map();
  const frames = new Map();
  const timers = new Map();
  let nextTimer = 1;
  let adScans = 0;

  const pendingPostsButton = {
    click() {}
  };
  function createPendingPostsLabel() {
    return {
      closest(selector) {
        assert.equal(selector, 'button, [role="button"]');
        return pendingPostsButton;
      }
    };
  }
  let pendingPostsLabel =
    pendingPosts === true ? createPendingPostsLabel() : null;
  const homeLink = {
    dataset: {},
    click() {
      homeClicks += 1;
      if (pendingPosts === "after-home-click" && !pendingPostsLabel) {
        pendingPostsLabel = createPendingPostsLabel();
        for (const callback of observerCallbacks) callback([{ target: documentElement }]);
      }
    }
  };
  const exploreLink = {
    click() { exploreClicks += 1; }
  };
  const searchField = {
    expanded: false,
    blur() { searchBlurs += 1; },
    focus() { searchFocuses += 1; },
    getAttribute(name) {
      assert.equal(name, "aria-expanded");
      return this.expanded ? "true" : null;
    },
    getClientRects() { return searchFieldRendered ? [{}] : []; },
    matches(selector) { return selector === '[role="search"] input'; }
  };
  const documentElement = {
    dataset: {},
    nodeType: 1,
    closest() { return null; },
    style: { setProperty() {} }
  };
  const document = {
    body: null,
    documentElement,
    addEventListener(type, handler) {
      if (type === "click") documentClickHandler = handler;
      if (type === "mousedown") documentMouseDownHandler = handler;
    },
    querySelector(selector) {
      if (selector.includes('data-testid="pillLabel"')) {
        return pendingPostsLabel;
      }
      if (selector.includes("AppTabBar_Home_Link")) return homeLink;
      if (selector.includes("AppTabBar_Explore_Link")) return exploreLink;
      if (selector === '[role="search"] input') {
        return searchFieldRendered === undefined ? null : searchField;
      }
      if (selector.includes("primaryColumn")) return feed;
      if (document.body && selector.startsWith("#x-zen-")) {
        return { dataset: {}, setAttribute() {}, removeAttribute() {} };
      }
      return null;
    },
    querySelectorAll(selector) {
      if (selector === "[data-x-zen-ad]") return marked;
      if (selector.includes('article[data-testid="tweet"]')) {
        adScans += 1;
        return posts;
      }
      return [];
    }
  };
  const window = {
    scrollY,
    scrollTo({ top }) { this.scrollY = top; },
    addEventListener(type, handler) {
      windowListeners.set(type, handler);
    },
    navigation: {
      addEventListener(type, handler) {
        navigationListeners.set(type, handler);
      }
    },
    cancelAnimationFrame(id) { frames.delete(id); },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(callback) {
      const id = nextTimer++;
      frames.set(id, callback);
      return id;
    },
    setTimeout(callback, delay) {
      const id = nextTimer++;
      timers.set(id, { callback, delay });
      return id;
    }
  };
  const chrome = {
    runtime: { id: "test", getURL: (path) => `chrome-extension://test/${path}` },
    storage: {
      local: {
        get: async () => ({}),
        set: setCooldown
      },
      onChanged: { addListener(handler) { storageListener = handler; } },
      sync: { get: loadSettings }
    }
  };
  class MutationObserver {
    constructor(callback) {
      this.callback = callback;
    }

    observe() {
      observerCallbacks.add(this.callback);
    }
  }
  const location = {
    assign() {},
    origin: "https://x.com",
    pathname,
    reload() { reloads += 1; }
  };

  class Element {}
  Object.setPrototypeOf(searchField, Element.prototype);
  const context = vm.createContext({
    URL,
    Element,
    MutationObserver,
    chrome,
    document,
    location,
    window
  });
  vm.runInContext(sharedSource, context);
  vm.runInContext(contentSource, context);

  return {
    documentElement,
    changeSettings(newValue) { storageListener({ settings: { newValue } }, "sync"); },
    mount(hasPosts) {
      document.body = {};
      feed = hasPosts === undefined ? null : { querySelector: () => hasPosts ? {} : null };
      this.mutate();
    },
    elapse(ms) {
      for (const [id, { callback, delay }] of timers) {
        if (delay > ms) continue;
        timers.delete(id);
        callback();
      }
      this.flushFrames();
      this.flushFrames();
    },
    get scrollY() { return window.scrollY; },
    get adScans() { return adScans; },
    get homeClicks() { return homeClicks; },
    get exploreClicks() { return exploreClicks; },
    get searchBlurs() { return searchBlurs; },
    get searchFocuses() { return searchFocuses; },
    pressSearchField({ focused = true, expanded = false, button = 0 } = {}) {
      searchField.expanded = expanded;
      document.activeElement = focused ? searchField : null;
      documentMouseDownHandler({ button, target: searchField });
    },
    renderSearchField() { searchFieldRendered = true; },
    pressKey(key, modifiers = {}) {
      let prevented = false;
      windowListeners.get("keydown")({
        altKey: false,
        ctrlKey: false,
        key,
        metaKey: false,
        repeat: false,
        shiftKey: false,
        target: {},
        preventDefault() { prevented = true; },
        stopImmediatePropagation() {},
        ...modifiers
      });
      return prevented;
    },
    invalidate() { chrome.runtime.id = undefined; },
    navigate(path, type = "currententrychange") {
      location.pathname = path;
      (type === "popstate" ? windowListeners : navigationListeners).get(type)?.({});
    },
    dispatch(type, event) { windowListeners.get(type)?.(event); },
    mutate(target = documentElement) {
      for (const callback of observerCallbacks) callback([{ target }]);
    },
    addPendingPosts() { pendingPostsLabel = createPendingPostsLabel(); },
    flushFrames() {
      const pending = [...frames.values()];
      frames.clear();
      for (const callback of pending) callback();
    },
    async clickHome() {
      assert.equal(typeof documentClickHandler, "function");
      let prevented = false;
      let stopped = false;
      documentClickHandler({
        altKey: false,
        button: 0,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        preventDefault() { prevented = true; },
        stopImmediatePropagation() { stopped = true; },
        target: {
          closest(selector) {
            return selector.includes("AppTabBar_Home_Link") ? homeLink : null;
          }
        }
      });
      await new Promise((resolve) => setImmediate(resolve));
      return { homeClicks, prevented, reloads, stopped };
    }
  };
}

async function runHomeClick(options) {
  return createContentHarness(options).clickHome();
}

assert.deepEqual(await runHomeClick({ pendingPosts: true }), {
  homeClicks: 1,
  prevented: true,
  reloads: 0,
  stopped: true
});
assert.deepEqual(await runHomeClick({ pendingPosts: false }), {
  homeClicks: 1,
  prevented: true,
  reloads: 0,
  stopped: true
});
assert.deepEqual(await runHomeClick({ pendingPosts: "after-home-click" }), {
  homeClicks: 2,
  prevented: true,
  reloads: 0,
  stopped: true
});
assert.deepEqual(
  await runHomeClick({ pathname: "/notifications", pendingPosts: true }),
  {
    homeClicks: 1,
    prevented: true,
    reloads: 0,
    stopped: true
  }
);

const scrolledHome = createContentHarness({ scrollY: 1200, pendingPosts: true });
assert.equal((await scrolledHome.clickHome()).homeClicks, 0, "first Home click must not refresh");
assert.equal(scrolledHome.scrollY, 0, "first Home click returns to top");
assert.equal((await scrolledHome.clickHome()).homeClicks, 1, "second click refreshes without a scroll-only cooldown");
const scrolledOtherRoute = createContentHarness({ pathname: "/notifications", scrollY: 800 });
assert.equal((await scrolledOtherRoute.clickHome()).homeClicks, 1, "Home still navigates from other routes");

const staleContext = createContentHarness();
staleContext.invalidate();
assert.equal((await staleContext.clickHome()).reloads, 1, "a stale tab reloads to reconnect");
assert.equal(staleContext.homeClicks, 0);
for (const setCooldown of [
  () => { throw new Error("Extension context invalidated."); },
  () => Promise.reject(new Error("Extension context invalidated."))
]) {
  const invalidatedDuringWrite = createContentHarness({ setCooldown });
  const result = await invalidatedDuringWrite.clickHome();
  assert.equal(result.reloads, 1, "both synchronous and asynchronous invalidation recover");
  assert.equal(result.homeClicks, 0, "stale code must not forward the click");
}
const failedStorage = createContentHarness({
  setCooldown: () => { throw new Error("Storage unavailable"); }
});
assert.equal((await failedStorage.clickHome()).homeClicks, 1, "ordinary write failures retain local refresh behavior");

function adFixture({ timestamp = false, promoted = "", href, nested = false, attachment = true } = {}) {
  const marked = new Set();
  const landmarks = new Map();
  const marker = {
    toggleAttribute(name, enabled) {
      if (name === "data-x-zen-ad" && enabled) marked.add(this);
    },
    removeAttribute(name) {
      if (name === "data-x-zen-ad") marked.delete(this);
    }
  };
  const row = { ...marker };
  const post = {
    ...marker,
    matches: () => true,
    getAttribute: () => "post-promoted post-time post-text post-attachments",
    ownerDocument: { getElementById: (id) => landmarks.get(id) },
    contains: (element) => [...landmarks.values()].includes(element),
    closest: () => row,
    parentElement: { closest: () => nested ? {} : null }
  };
  const link = {
    href,
    getAttribute() { return this.href; },
    closest: () => nested ? {} : post
  };
  if (promoted) landmarks.set("post-promoted", { textContent: promoted });
  if (timestamp) landmarks.set("post-time", { textContent: "1h" });
  landmarks.set("post-text", { textContent: href ?? "" });
  if (attachment) landmarks.set("post-attachments", {
    querySelectorAll: () => href === undefined ? [] : [link]
  });
  const posts = [post];
  const harness = createContentHarness({ posts, marked });
  harness.flushFrames();
  return {
    harness, link, posts,
    get hidden() { return marked.has(post); },
    get rowHidden() { return marked.has(row); }
  };
}

const unlabeledAd = adFixture({ href: "https://example.com/?twclid=paid-click" });
assert.equal(unlabeledAd.hidden, true, "unlabeled sponsored card is hidden");
assert.equal(unlabeledAd.rowHidden, true);
unlabeledAd.link.href = "https://example.com/organic";
unlabeledAd.harness.mutate();
unlabeledAd.harness.flushFrames();
assert.equal(unlabeledAd.hidden, false, "recycled organic card is restored");
assert.equal(unlabeledAd.rowHidden, false);
const recycled = adFixture({ promoted: "Ad" });
assert.equal(recycled.hidden, true);
recycled.posts.pop();
recycled.harness.mutate();
recycled.harness.flushFrames();
assert.equal(recycled.hidden, false, "a reused node must be restored even when it is no longer a post");
assert.equal(recycled.rowHidden, false);
const quotedAd = adFixture({ promoted: "Ad", nested: true });
assert.equal(quotedAd.rowHidden, false, "a promoted quote must not hide its organic parent");
for (const options of [
  { timestamp: true, href: "https://example.com/?twclid=shared" },
  { attachment: false, href: "https://example.com/?twclid=in-post-text" },
  { nested: true, href: "https://example.com/?twclid=quoted" },
  { href: "https://example.com/?twclid=" },
  { href: "https://example.com/?other=twclid=fake" },
  {}
]) {
  assert.equal(adFixture(options).hidden, false, "organic or quoted content stays visible");
}

const quietFeed = createContentHarness();
quietFeed.flushFrames();
const initialScans = quietFeed.adScans;
const widget = {
  nodeType: 1,
  closest: () => ({ id: "x-zen-pomodoro" })
};
quietFeed.mutate(widget);
quietFeed.mutate({ nodeType: 3, parentElement: widget });
quietFeed.flushFrames();
assert.equal(quietFeed.adScans, initialScans, "widget ticks must not rescan posts");
quietFeed.mutate();
quietFeed.flushFrames();
assert.equal(quietFeed.adScans, initialScans + 1, "feed changes must still scan posts");

const routeOnly = createContentHarness();
routeOnly.navigate("/author/status/123/photo/1");
assert.equal(routeOnly.documentElement.dataset.xZenMediaViewer, "true");
routeOnly.navigate("/home", "popstate");
assert.equal(
  routeOnly.documentElement.dataset.xZenMediaViewer,
  "false",
  "history navigation without DOM mutations must clear media-viewer styling"
);

const hiddenSearch = createContentHarness({ searchFieldRendered: false });
assert.equal(hiddenSearch.pressKey("/"), true, "a hidden search field routes / to Explore");
assert.equal(hiddenSearch.exploreClicks, 1);
assert.equal(hiddenSearch.searchFocuses, 0, "a hidden field must not take focus");
hiddenSearch.renderSearchField();
hiddenSearch.mutate();
assert.equal(hiddenSearch.searchFocuses, 1, "the Explore field takes focus once rendered");
hiddenSearch.mutate();
assert.equal(hiddenSearch.searchFocuses, 1, "later mutations must not refocus search");
const visibleSearch = createContentHarness({ searchFieldRendered: true });
assert.equal(visibleSearch.pressKey("/"), false, "X keeps / when its field is visible");
assert.equal(visibleSearch.exploreClicks, 0);
const noSearch = createContentHarness();
assert.equal(noSearch.pressKey("/"), false, "pages without a search field leave / to X");

const repeatClick = createContentHarness({ searchFieldRendered: true });
repeatClick.pressSearchField({ focused: true, expanded: false });
assert.equal(repeatClick.searchBlurs, 1, "clicking a focused field with closed suggestions drops focus so X reopens them");
repeatClick.pressSearchField({ focused: true, expanded: true });
repeatClick.pressSearchField({ focused: false });
repeatClick.pressSearchField({ focused: true, button: 2 });
assert.equal(repeatClick.searchBlurs, 1, "open suggestions, unfocused fields, and other buttons are left to X");

const pendingRoute = createContentHarness();
await pendingRoute.clickHome();
pendingRoute.navigate("/notifications");
pendingRoute.navigate("/home");
pendingRoute.addPendingPosts();
pendingRoute.mutate();
assert.equal(pendingRoute.homeClicks, 1, "leaving Home cancels a pending refresh");

let resolveSettings;
const settings = createContentHarness({
  loadSettings: () => new Promise((resolve) => { resolveSettings = resolve; })
});
settings.changeSettings({ hideRightRail: false });
resolveSettings({ settings: { hideRightRail: true } });
await new Promise((resolve) => setImmediate(resolve));
assert.equal(settings.documentElement.dataset.xZenHideRightRail, "false", "a late read cannot undo a popup edit");

const ready = createContentHarness();
ready.mount(false);
ready.elapse(0);
assert.notEqual(ready.documentElement.dataset.xZenUiReady, "true");
ready.mount(true);
ready.elapse(0);
assert.equal(ready.documentElement.dataset.xZenUiReady, "true", "posts arriving must reveal the feed immediately");

const empty = createContentHarness();
empty.mount(false);
empty.elapse(1000);
assert.equal(empty.documentElement.dataset.xZenUiReady, "true", "an empty feed must still reveal the controls");

const restored = createContentHarness();
restored.mount();
for (let i = 0; i < 2; i++) {
  restored.dispatch("pagehide", { persisted: true });
  restored.elapse(2500);
  assert.notEqual(restored.documentElement.dataset.xZenUiReady, "true");
  restored.dispatch("pageshow", { persisted: true });
}
restored.elapse(2500);
assert.equal(restored.documentElement.dataset.xZenUiReady, "true", "even without a timeline, restored controls must become usable");

console.log("content refresh tests passed.");
