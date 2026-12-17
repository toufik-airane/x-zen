import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../pomodoro.js", import.meta.url), "utf8");
const flush = () => new Promise((resolve) => setImmediate(resolve));

function harness() {
  let now = Date.UTC(2026, 0, 1, 12);
  let resolveLoad;
  let change;
  let click;
  let mounted = false;
  const events = new Map();
  const nodes = new Map();
  const writes = [];
  const timers = new Map();
  const toggle = {};
  const node = (selector) => {
    if (!nodes.has(selector)) nodes.set(selector, {});
    return nodes.get(selector);
  };
  nodes.set(".x-zen-pomodoro-toggle", toggle);
  const widget = {
    dataset: {},
    setAttribute() {},
    querySelector: node,
    querySelectorAll: (selector) => selector === "button" ? [toggle] : [],
    addEventListener(type, listener) { if (type === "click") click = listener; }
  };
  vm.runInNewContext(source, {
    Date: class extends Date { static now() { return now; } },
    MutationObserver: class { observe() {} disconnect() {} },
    chrome: { storage: {
      local: {
        get: () => new Promise((resolve) => { resolveLoad = resolve; }),
        async set({ pomodoro }) { writes.push(pomodoro); }
      },
      onChanged: { addListener(listener) { change = listener; } }
    } },
    document: {
      body: { append() { mounted = true; } },
      documentElement: {},
      createElement: () => widget,
      querySelector: () => mounted ? widget : null
    },
    window: {
      addEventListener(type, listener) { events.set(type, listener); },
      clearTimeout(id) { timers.delete(id); },
      setTimeout(callback, delay) {
        const id = Symbol();
        timers.set(id, { callback, at: now + delay });
        return id;
      }
    }
  });
  return {
    writes, toggle, widget,
    time: node(".x-zen-pomodoro-time"),
    status: node(".x-zen-pomodoro-status"),
    load: (pomodoro) => resolveLoad({ pomodoro }),
    startPause: () => click({ target: { closest: (selector) => selector === ".x-zen-pomodoro-toggle" } }),
    runningFor(ms) {
      const newValue = { running: true, durationMinutes: 30, endAt: now + ms };
      change({ pomodoro: { newValue } }, "local");
    },
    advance(ms, suspended = false) {
      now += ms;
      if (suspended) return;
      for (const [id, { at, callback }] of timers) {
        if (at > now) continue;
        timers.delete(id);
        callback();
      }
    },
    restore() { events.get("pageshow")?.({ persisted: true }); }
  };
}

const timer = harness();
assert.equal(timer.toggle.disabled, true);
timer.runningFor(1500);
timer.load({ durationMinutes: 15 });
await flush();
assert.equal(timer.time.textContent, "00:02", "a late load must not overwrite a timer started in another tab");
timer.advance(500);
assert.equal(timer.time.textContent, "00:01");
assert.equal(timer.time.dateTime, "PT0M1S");
timer.advance(1000);
assert.equal(timer.time.textContent, "00:00");
assert.equal(timer.status.textContent, "Done");
assert.equal(timer.toggle.textContent, "Restart", "the completion frame must not still offer Pause");
assert.equal(timer.widget.dataset.running, "false");
assert.equal(timer.writes[0].running, false);
assert.equal(timer.writes[0].remainingMs, 0);
timer.advance(60000);
assert.equal(timer.writes.length, 1, "idle clock updates must not persist completion again");
timer.startPause();
assert.equal(timer.time.textContent, "30:00");
timer.advance(1250);
timer.startPause();
assert.equal(timer.writes.at(-1).remainingMs, 30 * 60000 - 1250);
assert.equal(timer.toggle.textContent, "Start");

timer.runningFor(500);
timer.advance(1000, true);
timer.restore();
assert.equal(timer.status.textContent, "Done", "a restored page must reflect elapsed wall time immediately");
timer.runningFor(500);
timer.advance(1000, true);
timer.startPause();
assert.equal(timer.time.textContent, "30:00", "a click after expiry but before the delayed tick restarts the timer");
assert.equal(timer.writes.at(-1).running, true);

console.log("x-zen Pomodoro behavior tests passed.");
