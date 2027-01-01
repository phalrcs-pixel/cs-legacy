// A restart of the site must not silence Admin or the live page: their connections come back by themselves.
import assert from "node:assert/strict";
import fs from "node:fs";
import { openSteadyEvents } from "../src/utils/steadyEvents.js";

const opened = [], timers = [];
class FakeSource { constructor(url, options) { Object.assign(this, { url, options, readyState: 1 }); opened.push(this); } close() { this.readyState = 2; } }
const real = { setTimeout, clearTimeout };
globalThis.EventSource = FakeSource;
globalThis.setTimeout = (run) => { timers.push(run); return timers.length; };
globalThis.clearTimeout = (id) => { timers[id - 1] = null; };
const due = () => timers.splice(0).filter(Boolean).forEach((run) => run());

let heard = 0, errors = 0;
const events = openSteadyEvents("/live", { withCredentials: true, onSource: (source) => { source.onmessage = () => { heard += 1; }; }, onError: () => { errors += 1; } });
assert.equal(opened[0].options.withCredentials, true);
opened[0].readyState = 0; opened[0].onerror(); due();
assert.equal(opened.length, 1, "the browser retries a dropped connection itself");
opened[0].readyState = 2; opened[0].onerror(); opened[0].onerror(); due();
assert.equal(opened.length, 2, "one that was given up is opened again, once");
opened[1].onmessage(); assert.equal(heard, 1, "and is listened to"); assert.equal(errors, 3);
opened[1].readyState = 2; opened[1].onerror(); events.close(); due();
assert.equal(opened.length, 2, "a closed one stays closed");
opened[1].onerror(); due(); assert.equal(opened.length, 2);
Object.assign(globalThis, real);

for (const file of ["services/csgoLogClient.js", "pages/SpectatorPage.jsx", "site/LiveBoard.jsx"]) {
  assert.ok(!/new EventSource\(/.test(fs.readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8")), `${file} uses the connection that comes back`);
}
console.log("✓ live connections return after a restart");
