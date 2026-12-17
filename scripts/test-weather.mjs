import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(process.env.X_ZEN_WEATHER_SOURCE || new URL("../weather.js", import.meta.url), "utf8");
const flush = () => new Promise((resolve) => setImmediate(resolve));
const forecast = { current: { temperature_2m: 11, apparent_temperature: 10, weather_code: 1 }, daily: { temperature_2m_max: [12], temperature_2m_min: [7] } };
const cached = { apparentTemperature: 10, high: 12, low: 7, temperature: 11, updatedAt: Date.now(), weatherCode: 1 };
const position = { coords: { latitude: 48.8566, longitude: 2.3522 } };

function harness({ stored, remove, fetchImpl = async () => ({ ok: true, json: async () => forecast }) } = {}) {
  const calls = { locations: [], fetches: [], writes: [], timers: [], clearedIntervals: 0 };
  let storageListener;
  let click;
  let interval;
  const listeners = new Map();
  const nodes = new Map();
  const widget = {
    dataset: {}, style: {}, setAttribute() {},
    querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, { hidden: false, textContent: "" });
      return nodes.get(selector);
    },
    addEventListener(type, listener) { if (type === "click") click = listener; }
  };
  let mounted = false;
  const chrome = { storage: {
    local: {
      async get() { return { weather: stored }; },
      async set(value) { calls.writes.push(value); },
      async remove() { calls.writes.push(null); await remove?.(); }
    },
    onChanged: { addListener(listener) { storageListener = listener; } }
  } };
  vm.runInNewContext(source, {
    AbortController, Date, URLSearchParams, chrome,
    MutationObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    document: {
      body: { append() { mounted = true; } }, documentElement: {},
      createElement() { return widget; },
      querySelector(selector) { return selector === "#x-zen-weather" && mounted ? widget : null; }
    },
    navigator: { geolocation: { getCurrentPosition(resolve, reject) { calls.locations.push({ resolve, reject }); } } },
    fetch(url, options) { calls.fetches.push({ url, options }); return fetchImpl(url, options); },
    window: {
      addEventListener(type, callback, options) { listeners.set(type, { callback, options }); },
      cancelAnimationFrame() {},
      clearInterval() { calls.clearedIntervals++; interval = undefined; },
      innerHeight: 800,
      requestAnimationFrame() { return 1; },
      setInterval(callback) { interval = callback; return 1; },
      setTimeout(callback) { calls.timers.push(callback); return calls.timers.length; },
      clearTimeout() {}
    }
  });
  return {
    calls, widget,
    status: () => widget.querySelector(".x-zen-weather-status").textContent,
    node: (selector) => widget.querySelector(selector),
    tick: () => interval?.(),
    pagehide(persisted) {
      const listener = listeners.get("pagehide");
      listener?.callback({ persisted });
      if (listener?.options?.once) listeners.delete("pagehide");
    },
    click(selector, isTrusted = true) {
      click({ isTrusted, target: { closest: (selectors) => selectors.split(", ").includes(selector) } });
    },
    change(value) { storageListener({ weather: { newValue: value } }, "local"); }
  };
}

const cases = {
  async "bfcache-lifecycle"() {
    const h = harness({ stored: { enabled: true, data: cached } });
    await flush();
    h.pagehide(true);
    assert.equal(h.calls.clearedIntervals, 0, "BFCache suspension must preserve refresh scheduling");
    h.change({ enabled: true, data: { ...cached, updatedAt: 0 } });
    h.tick();
    assert.equal(h.calls.locations.length, 1, "refresh must still run after BFCache restore");
    h.pagehide(false);
    assert.equal(h.calls.clearedIntervals, 1, "a later real unload must still clean up");
    h.calls.locations[0].resolve(position);
    await flush();
    assert.equal(h.calls.fetches.length, 0, "unloading must invalidate pending geolocation");
  },
  async "forecast-timeout"() {
    const h = harness({ fetchImpl: (url, { signal } = {}) => new Promise((resolve, reject) => {
      signal?.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
    }) });
    await flush();
    h.click(".x-zen-weather-enable");
    h.calls.locations[0].resolve(position);
    await flush();
    assert.equal(h.calls.timers.length, 1);
    h.calls.timers[0]();
    await flush();
    assert.equal(h.widget.dataset.loading, "false");
    assert.equal(h.status(), "Weather unavailable");
    assert.equal(h.calls.writes.length, 0);
  },
  async "consent-and-cache"() {
    const off = harness({ stored: { enabled: false, data: cached } });
    await flush();
    assert.equal(off.node(".x-zen-weather-consent").hidden, false);
    assert.equal(off.node(".x-zen-weather-update").hidden, true);
    off.click(".x-zen-weather-update");
    off.click(".x-zen-weather-enable", false);
    off.tick();
    assert.equal(off.calls.locations.length, 0, "refresh and synthetic clicks cannot grant consent");
    assert.equal(off.calls.fetches.length, 0);
    const fresh = harness({ stored: { enabled: true, data: cached } });
    await flush();
    fresh.tick();
    assert.equal(fresh.calls.locations.length, 0);
    assert.equal(fresh.calls.fetches.length, 0);
    assert.equal(fresh.node(".x-zen-weather-temperature").textContent, "11°");
    assert.equal(fresh.node(".x-zen-weather-update").hidden, false);
    fresh.click(".x-zen-weather-update");
    assert.equal(fresh.calls.locations.length, 1, "manual refresh is available after consent");
    fresh.click(".x-zen-weather-disable");
    fresh.click(".x-zen-weather-update");
    assert.equal(fresh.calls.locations.length, 1, "refresh cannot undo opt-out");
  },
  async "clear-cache-error"() {
    let fail = true;
    const h = harness({
      stored: { enabled: true, data: { ...cached, place: "Paris FR" } },
      remove: async () => { if (fail) throw new Error("storage unavailable"); }
    });
    await flush();
    h.click(".x-zen-weather-disable");
    await flush();
    assert.match(h.status(), /Could not clear cache/);
    assert.equal(h.node(".x-zen-weather-place").textContent, "");
    assert.equal(h.node(".x-zen-weather-disable").hidden, false, "opt-out must remain retryable");
    fail = false;
    h.click(".x-zen-weather-disable");
    await flush();
    assert.equal(h.status(), "Opt in");
    assert.equal(h.calls.locations.length, 0);
    assert.deepEqual(h.calls.writes, [null, null]);
  },
  async "location-error"() {
    const h = harness();
    await flush();
    h.click(".x-zen-weather-enable");
    h.calls.locations[0].reject({ code: 1 });
    await flush();
    assert.equal(h.widget.dataset.loading, "false");
    assert.equal(h.status(), "Location access is off");
    h.tick();
    assert.equal(h.status(), "Location access is off", "periodic rendering must preserve the error");
    assert.equal(h.calls.fetches.length, 0);
  },
  async "cancel-location"() {
    const h = harness({ stored: { enabled: true, data: { ...cached, updatedAt: 0 } } });
    await flush();
    h.change(undefined);
    h.calls.locations[0].resolve(position);
    await flush();
    assert.equal(h.calls.fetches.length, 0);
    assert.equal(h.calls.writes.length, 0);
  },
  async "stale-location-error"() {
    const h = harness();
    await flush();
    h.click(".x-zen-weather-enable");
    assert.equal(h.node(".x-zen-weather-disable").hidden, false, "first opt-in must be cancellable");
    h.click(".x-zen-weather-disable");
    h.click(".x-zen-weather-enable");
    h.calls.locations[0].reject({ code: 1 });
    await flush();
    assert.equal(h.status(), "Updating", "an old rejection must not overwrite a newer request");
    assert.equal(h.node(".x-zen-weather-disable").hidden, false);
  },
  async "cancel-fetch"() {
    const h = harness({ fetchImpl: (url, { signal } = {}) => new Promise((resolve, reject) => {
      signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    }) });
    await flush();
    h.click(".x-zen-weather-enable");
    h.calls.locations[0].resolve(position);
    await flush();
    h.click(".x-zen-weather-disable");
    assert.equal(h.calls.fetches[0].options?.signal.aborted, true, "opt-out must abort an in-flight forecast");
    await flush();
    assert.equal(h.status(), "Opt in");
    assert.equal(h.calls.writes.filter(Boolean).length, 0);
  },
  async "network-error"() {
    const h = harness({ fetchImpl: async () => ({ ok: false, status: 503 }) });
    await flush();
    h.click(".x-zen-weather-enable");
    h.calls.locations[0].resolve(position);
    await flush();
    assert.equal(h.status(), "Weather unavailable");
    assert.equal(h.widget.dataset.loading, "false");
    assert.equal(h.calls.writes.length, 0);
  },
  async "city-timeout"() {
    const h = harness({ fetchImpl: async (url, { signal } = {}) => {
      if (url.includes("open-meteo")) return { ok: true, json: async () => forecast };
      return new Promise((resolve, reject) => {
        signal?.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
      });
    } });
    await flush();
    h.click(".x-zen-weather-enable");
    h.calls.locations[0].resolve(position);
    await flush();
    assert.equal(h.calls.fetches.length, 2);
    assert.equal(h.calls.timers.length, 1, "network work must have a deadline");
    h.calls.timers[0]();
    await flush();
    assert.equal(h.widget.dataset.loading, "false");
    assert.equal(h.node(".x-zen-weather-temperature").textContent, "11°", "a hung optional city lookup must not discard the forecast");
    assert.equal(h.calls.writes.length, 1);
    for (const { url } of h.calls.fetches) {
      const query = new URL(url).searchParams;
      assert.equal(query.get("latitude"), "48.86");
      assert.equal(query.get("longitude"), "2.35");
    }
    assert.equal("latitude" in h.calls.writes[0].weather.data, false);
    assert.equal("longitude" in h.calls.writes[0].weather.data, false);
  }
};
for (const [name, test] of Object.entries(cases)) {
  if (process.env.TEST_CASE && process.env.TEST_CASE !== name) continue;
  await test();
}
console.log("x-zen weather behavior tests passed.");
