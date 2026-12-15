import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const listeners = { message: [] };
const calls = { pause: 0, play: 0, errors: [] };
const pendingPlays = [];
let audio;
class AudioMock {
  constructor(url) {
    audio = this;
    this.url = url;
    this.currentTime = 9;
    this.paused = true;
    this.preload = "";
  }
  pause() { calls.pause++; this.paused = true; }
  play() {
    calls.play++;
    this.paused = false;
    return new Promise((resolve, reject) => pendingPlays.push({ resolve, reject }));
  }
}
const chrome = {
  runtime: {
    getURL: (path) => `chrome-extension://test/${path}`,
    onMessage: { addListener(listener) { listeners.message.push(listener); } }
  }
};
const source = await readFile(new URL("../offscreen.js", import.meta.url), "utf8");
vm.runInNewContext(source, { Audio: AudioMock, chrome, console: { error: (...args) => calls.errors.push(args) } });
const flush = () => new Promise((resolve) => setImmediate(resolve));
const play = () => listeners.message[0]({ type: "x-zen-play-hourly-bell" });
const stop = () => listeners.message[0]({ type: "x-zen-stop-hourly-bell" });

assert.equal(audio.url, "chrome-extension://test/assets/audio/hourly-bell.mp3");
play();
assert.equal(calls.play, 1);
assert.equal(audio.currentTime, 0, "playback must start at the beginning of the actual audio element");
pendingPlays[0].resolve();
await flush();
audio.currentTime = 5;
stop();
assert.equal(audio.paused, true);
assert.equal(audio.currentTime, 0, "stop must rewind the actual audio element");

play();
stop();
pendingPlays[1].reject(new Error("interrupted by pause"));
await flush();
assert.equal(audio.paused, true);
assert.equal(calls.errors.length, 0, "cancellation errors must not be logged as playback failures");

play();
play();
pendingPlays[2].reject(new Error("interrupted by newer playback"));
pendingPlays[3].reject(new Error("playback blocked"));
await flush();
assert.equal(calls.errors.length, 1, "only the current playback error should be reported");
assert.match(calls.errors[0][0], /could not play/);
assert.equal(calls.errors[0][1].message, "playback blocked");

play();
pendingPlays[4].resolve();
await flush();
assert.equal(calls.play, 5, "playback must remain usable after a rejection");
stop();
assert.equal(audio.paused, true);
console.log("x-zen offscreen audio behavior tests passed.");
