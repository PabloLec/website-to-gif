import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

import { Browser } from "../src/browser.js";
import { installClock } from "../src/clock.js";

const clock = 'window[Symbol.for("website-to-gif")]';

let browser;
before(async () => {
  browser = await Browser.launch();
  await browser.send("Page.enable");
  await browser.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${installClock})()` });
});
after(() => browser.close());

const readPage = () => browser.evaluate(() => {
  const { left } = document.querySelector("#moving").getBoundingClientRect();
  return { left, ...window.counters, now: performance.now(), date: Date.now(), newDate: new Date().getTime() };
});

test("time only moves when asked to, at the same pace for everything", async () => {
  await browser.open(new URL("clock.html", import.meta.url).href);
  await sleep(300);
  await browser.run(`${clock}.freeze()`);
  const first = await readPage();
  assert.ok(first.frames > 0 && first.ticks > 0, "the page runs normally before");

  await sleep(300);
  assert.deepEqual(await readPage(), first);

  for (let i = 0; i < 5; i++) {
    await browser.run(`${clock}.advance(100, 0)`);
    await sleep(i * 20); // Slow screenshots must not matter.
  }
  const last = await readPage();
  assert.ok(Math.abs(last.now - first.now - 500) < 0.01);
  assert.ok(Math.abs(last.date - first.date - 500) <= 1);
  assert.equal(last.date, last.newDate);
  assert.ok(Math.abs(last.left - first.left - 50) < 0.5, `moved by ${last.left - first.left} px`);
  // One more if a tick was already due when the clock was frozen.
  assert.ok([10, 11].includes(last.ticks - first.ticks), `${last.ticks - first.ticks} ticks`);
  assert.ok(Math.abs(last.frames - first.frames - 30) <= 5, `${last.frames - first.frames} frames`);
  assert.equal(last.cancelled, 0);
});

test("a finished animation notifies the page", async () => {
  await browser.open(new URL("clock.html", import.meta.url).href);
  await browser.run(`${clock}.freeze()`);
  await browser.evaluate(() => document.querySelector("#moving").animate({ opacity: [0, 1] }, 200).finished
    .then(() => (window.counters.finished = true)) && null);
  await browser.run(`${clock}.advance(100, 0)`);
  await browser.run(`${clock}.advance(100, 0)`);
  assert.equal((await readPage()).finished, undefined);
  await browser.run(`${clock}.advance(100, 0)`);
  assert.equal((await readPage()).finished, true);
});
