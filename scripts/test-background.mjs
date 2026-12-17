import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const background = await readFile(process.env.X_ZEN_BACKGROUND_SOURCE || new URL("../background.js", import.meta.url), "utf8");
const hourlyBell = await readFile(process.env.X_ZEN_HOURLY_BELL_SOURCE || new URL("../hourly-bell.js", import.meta.url), "utf8");
const flush = () => new Promise((resolve) => setImmediate(resolve));
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function backgroundHarness(timezoneOffset = 0) {
  const listeners = {};
  const event = (name) => ({ addListener(listener) { listeners[name] = listener; } });
  const calls = { alarmCreate: [], alarmClearAll: 0, messages: [], offscreenCreate: 0 };
  const state = { enabled: false, offscreen: false, alarm: false };
  const hooks = {};
  const chrome = {
    alarms: {
      async clearAll() { calls.alarmClearAll++; if (hooks.clear) await hooks.clear(); state.alarm = false; },
      async create(...args) { calls.alarmCreate.push(args); if (hooks.createAlarm) await hooks.createAlarm(); state.alarm = true; },
      onAlarm: event("alarm")
    },
    offscreen: {
      async createDocument() {
        calls.offscreenCreate++;
        if (hooks.createOffscreen) await hooks.createOffscreen();
        state.offscreen = true;
      }
    },
    runtime: {
      async getContexts() { return hooks.contexts ? hooks.contexts() : state.offscreen ? [{}] : []; },
      getURL: (path) => `chrome-extension://test/${path}`,
      onInstalled: event("installed"), onMessage: event("message"), onStartup: event("startup"),
      async sendMessage(message) { calls.messages.push(message); }
    },
    storage: {
      session: {
        async setAccessLevel() { if (hooks.access) await hooks.access(); },
        async get() { return hooks.get ? hooks.get() : { hourlyBellEnabled: state.enabled }; }
      },
      onChanged: event("storage")
    }
  };
  class LocalDate extends Date {
    static now() { return Date.UTC(2026, 7, 20, 18, 45); }
    getTimezoneOffset() { return timezoneOffset; }
  }
  vm.runInNewContext(background, { chrome, console, Date: LocalDate });
  return {
    calls, state, hooks, listeners,
    setEnabled(enabled) { state.enabled = enabled; listeners.storage({ hourlyBellEnabled: { newValue: enabled } }, "session"); },
    preview() { listeners.message({ type: "x-zen-preview-hourly-bell" }); }
  };
}

function toggleHarness({ initial = Promise.resolve({ hourlyBellEnabled: false }), set } = {}) {
  let click;
  let storageListener;
  const calls = { previews: 0, writes: [], errors: [] };
  const button = { dataset: {}, setAttribute() {}, addEventListener(type, listener) { if (type === "click") click = listener; } };
  let mounted = false;
  vm.runInNewContext(hourlyBell, {
    chrome: {
      storage: {
        session: {
          get: () => initial,
          set(value) { calls.writes.push(value); return set ? set(value) : Promise.resolve(); }
        },
        onChanged: { addListener(listener) { storageListener = listener; } }
      },
      runtime: { async sendMessage(message) { if (message.type === "x-zen-preview-hourly-bell") calls.previews++; } }
    },
    console: { error: (...args) => calls.errors.push(args) },
    document: {
      body: { append() { mounted = true; } }, documentElement: {},
      querySelector() { return mounted ? button : null; }, createElement() { return button; }
    },
    MutationObserver: class { observe() {} disconnect() {} }
  });
  return {
    calls, button, click: () => click(),
    change(enabled) { storageListener({ hourlyBellEnabled: { newValue: enabled } }, "session"); }
  };
}

const cases = {
  async "wake-waits-for-access"() {
    const h = backgroundHarness();
    await flush();
    const access = deferred();
    h.hooks.access = () => access.promise;
    let response;
    const keepOpen = h.listeners.message(
      { type: "x-zen-wake-hourly-bell" },
      undefined,
      (value) => { response = value; }
    );
    assert.equal(keepOpen, true, "the Chrome 116 response channel stays open");
    assert.equal(response, undefined, "do not acknowledge before session access is ready");
    access.resolve();
    await flush();
    assert.equal(response, true);
  },
  async "normal-lifecycle"() {
    const h = backgroundHarness();
    await flush();
    assert.equal(h.calls.alarmClearAll, 1);
    h.preview();
    await flush();
    assert.equal(h.calls.offscreenCreate, 0);
    h.setEnabled(true);
    await flush();
    const [name, options] = h.calls.alarmCreate.at(-1);
    assert.equal(name, "x-zen-hourly-bell");
    assert.equal(options.periodInMinutes, 60);
    assert.equal(options.when, Date.UTC(2026, 7, 20, 19));
    h.preview();
    await flush();
    assert.equal(h.calls.offscreenCreate, 1);
    assert.equal(h.calls.messages.at(-1).type, "x-zen-play-hourly-bell");
    h.setEnabled(false);
    await flush();
    assert.equal(h.state.alarm, false);
    assert.equal(h.calls.messages.at(-1).type, "x-zen-stop-hourly-bell");
    const plays = h.calls.messages.filter((message) => message.type === "x-zen-play-hourly-bell").length;
    h.preview();
    h.listeners.alarm({ name: "x-zen-hourly-bell" });
    await flush();
    assert.equal(h.calls.messages.filter((message) => message.type === "x-zen-play-hourly-bell").length, plays);
  },
  async "local-hour-boundaries"() {
    for (const [offset, minute] of [[-330, 30], [-345, 15], [210, 30], [-315, 45]]) {
      const h = backgroundHarness(offset);
      h.setEnabled(true);
      await flush();
      const [, { when }] = h.calls.alarmCreate.at(-1);
      assert.equal(when, Date.UTC(2026, 7, 20, 19, minute), `local hour for UTC offset ${-offset} minutes`);
    }
  },
  async "disable-during-offscreen-creation"() {
    const h = backgroundHarness();
    await flush();
    h.setEnabled(true);
    await flush();
    const creation = deferred();
    h.hooks.createOffscreen = () => creation.promise;
    h.preview();
    await flush();
    assert.equal(h.calls.offscreenCreate, 1);
    h.setEnabled(false);
    await flush();
    creation.resolve();
    await flush();
    assert.equal(h.calls.messages.filter((message) => message.type === "x-zen-play-hourly-bell").length, 0, "an opt-out during creation must invalidate pending playback");
  },
  async "alarm-update-order"() {
    const h = backgroundHarness();
    await flush();
    const creation = deferred();
    h.hooks.createAlarm = () => creation.promise;
    h.setEnabled(true);
    await flush();
    h.setEnabled(false);
    await flush();
    creation.resolve();
    await flush();
    assert.equal(h.state.alarm, false, "a delayed enable must not leave an alarm scheduled after disable");
  },
  async "stale-stop"() {
    const h = backgroundHarness();
    await flush();
    h.state.offscreen = true;
    h.setEnabled(true);
    await flush();
    const contexts = deferred();
    h.hooks.contexts = () => contexts.promise;
    h.setEnabled(false);
    await flush();
    h.setEnabled(true);
    delete h.hooks.contexts;
    h.preview();
    await flush();
    assert.equal(h.calls.messages.at(-1).type, "x-zen-play-hourly-bell");
    contexts.resolve([{}]);
    await flush();
    assert.equal(h.calls.messages.at(-1).type, "x-zen-play-hourly-bell", "a stale disable must not silence a later preview");
  },
  async "concurrent-offscreen-creation"() {
    const h = backgroundHarness();
    await flush();
    h.setEnabled(true);
    await flush();
    const contexts = deferred();
    let queries = 0;
    h.hooks.contexts = () => ++queries === 1 ? Promise.resolve([]) : contexts.promise;
    h.preview();
    h.preview();
    await flush();
    contexts.resolve([]);
    await flush();
    assert.equal(h.calls.offscreenCreate, 1, "concurrent callers must share context lookup as well as creation");
  },
  async "toggle-initial-read"() {
    for (const enabled of [true, false]) {
      const initial = deferred();
      const h = toggleHarness({ initial: initial.promise });
      assert.equal(h.button.disabled, true, "session access must be ready before a click can save");
      h.change(enabled);
      initial.resolve({ hourlyBellEnabled: !enabled });
      await flush();
      assert.equal(h.button.dataset.enabled, String(enabled), "a stale initial read must not undo a storage update");
      assert.equal(h.button.disabled, false);
    }
  },
  async "toggle-stale-preview"() {
    const writes = [];
    const h = toggleHarness({ set: () => { const write = deferred(); writes.push(write); return write.promise; } });
    await flush();
    h.click(); h.click(); h.click();
    writes[0].resolve();
    await flush();
    assert.equal(h.calls.previews, 0, "the first enable must not preview after later toggles");
    writes[1].resolve(); writes[2].resolve();
    await flush();
    assert.equal(h.calls.previews, 1, "only the latest enable should preview");
    assert.equal(h.button.dataset.enabled, "true");
  },
  async "toggle-save-error"() {
    const h = toggleHarness({ set: async () => { throw new Error("storage unavailable"); } });
    await flush();
    h.click();
    await flush();
    assert.equal(h.button.dataset.enabled, "false", "a failed write must not leave the bell looking enabled");
    assert.equal(h.calls.previews, 0);
    assert.equal(h.calls.errors.length, 1);
  }
};
for (const [name, test] of Object.entries(cases)) {
  if (process.env.TEST_CASE && process.env.TEST_CASE !== name) continue;
  await test();
}
console.log("x-zen background and hourly toggle behavior tests passed.");
