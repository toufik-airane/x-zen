import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const contentSource = await readFile(
  new URL("../content.js", import.meta.url),
  "utf8"
);

function createContentHarness({ pathname = "/home", pendingPosts, posts = [], landmarks = new Map(), scrollY = 0, setCooldown = () => {} } = {}) {
  let documentClickHandler;
  let homeClicks = 0;
  let reloads = 0;
  const observerCallbacks = new Set();
  const windowListeners = new Map();
  const navigationListeners = new Map();
  const frames = new Map();
  const intervals = new Map();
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
  const documentElement = {
    dataset: {},
    nodeType: 1,
    closest() { return null; },
    style: { setProperty() {} }
  };
  const document = {
    body: null,
    documentElement,
    getElementById(id) { return landmarks.get(id) ?? null; },
    addEventListener(type, handler) {
      if (type === "click") documentClickHandler = handler;
    },
    querySelector(selector) {
      if (selector.includes('data-testid="pillLabel"')) {
        return pendingPostsLabel;
      }
      if (selector.includes("AppTabBar_Home_Link")) return homeLink;
      return null;
    },
    querySelectorAll(selector) {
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
    clearInterval(id) { intervals.delete(id); },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(callback) {
      const id = nextTimer++;
      frames.set(id, callback);
      return id;
    },
    setInterval(callback) {
      const id = nextTimer++;
      intervals.set(id, callback);
      return id;
    },
    setTimeout(callback) {
      const id = nextTimer++;
      timers.set(id, callback);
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
      onChanged: { addListener() {} },
      sync: { get: async () => ({}) }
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
    pathname,
    reload() { reloads += 1; }
  };

  vm.runInNewContext(contentSource, {
    URL,
    Element: class Element {},
    MutationObserver,
    chrome,
    document,
    globalThis: {
      X_ZEN: {
        defaults: {},
        sanitize: (value) => ({
          feedWidth: 720,
          hideRightRail: true,
          ...value
        }),
        storageKey: "settings"
      }
    },
    location,
    window
  });

  return {
    documentElement,
    intervals,
    get scrollY() { return window.scrollY; },
    get adScans() { return adScans; },
    get homeClicks() { return homeClicks; },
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
  const attributes = new Set();
  const landmarks = new Map();
  const post = {
    matches: () => true,
    getAttribute: () => "post-promoted post-time post-text post-attachments",
    contains: (element) => [...landmarks.values()].includes(element),
    closest: () => null,
    toggleAttribute(name, enabled) {
      if (enabled) attributes.add(name);
      else attributes.delete(name);
    }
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
  const harness = createContentHarness({ posts: [post], landmarks });
  harness.flushFrames();
  return { harness, attributes, link };
}

const unlabeledAd = adFixture({ href: "https://example.com/?twclid=paid-click" });
assert.equal(unlabeledAd.attributes.has("data-x-zen-ad"), true, "unlabeled sponsored card is hidden");
unlabeledAd.link.href = "https://example.com/organic";
unlabeledAd.harness.mutate();
unlabeledAd.harness.flushFrames();
assert.equal(unlabeledAd.attributes.has("data-x-zen-ad"), false, "recycled organic card is restored");
assert.equal(adFixture({ promoted: "Ad" }).attributes.has("data-x-zen-ad"), true);
for (const options of [
  { timestamp: true, href: "https://example.com/?twclid=shared" },
  { attachment: false, href: "https://example.com/?twclid=in-post-text" },
  { nested: true, href: "https://example.com/?twclid=quoted" },
  { href: "https://example.com/?twclid=" },
  { href: "https://example.com/?other=twclid=fake" },
  {}
]) {
  assert.equal(adFixture(options).attributes.has("data-x-zen-ad"), false, "organic or quoted content stays visible");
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

const pendingRoute = createContentHarness();
await pendingRoute.clickHome();
pendingRoute.navigate("/notifications");
pendingRoute.navigate("/home");
pendingRoute.addPendingPosts();
pendingRoute.mutate();
assert.equal(pendingRoute.homeClicks, 1, "leaving Home cancels a pending refresh");

const restored = createContentHarness();
restored.dispatch("pagehide", { persisted: true });
assert.equal(restored.intervals.size, 0);
restored.dispatch("pageshow", { persisted: true });
assert.equal(restored.intervals.size, 1, "restored pages must resume UI readiness checks");
restored.dispatch("pagehide", { persisted: true });
restored.dispatch("pageshow", { persisted: true });
assert.equal(restored.intervals.size, 1, "repeated restores must not multiply readiness checks");

console.log("content refresh tests passed.");
