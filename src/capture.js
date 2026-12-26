import { setTimeout as sleep } from "node:timers/promises";

import { installClock } from "./clock.js";
import { runScript } from "./script.js";

const LOAD_TIMEOUT = 30_000;
const IDLE_TIMEOUT = 5_000;
/** Seconds spent still before and after scrolling. */
const PAUSE = 1;
/** Seconds needed to reach full speed, and to stop. */
const RAMP = 0.6;
const DEFAULT_STILL_DURATION = 5;
const MAX_SCRIPT_DURATION = 60;

/** Load the page and wait until it is ready to be captured. */
export async function openPage(browser, { url, viewport, colorScheme, delay, hide, scroll, script, start }) {
  await Promise.all([
    browser.send("Page.enable"),
    browser.send("Network.enable"),
    browser.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${installClock})()` }),
    browser.send("Page.setLifecycleEventsEnabled", { enabled: true }),
    browser.send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor: 1, mobile: false }),
    browser.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: colorScheme }],
    }),
  ]);

  const seen = new Set();
  let status;
  const { id: mainFrame, loaderId: blankPage } = (await browser.send("Page.getFrameTree")).frameTree.frame;
  let notify = () => {};
  browser.listen((method, params) => {
    if (method === "Page.lifecycleEvent" && params.frameId === mainFrame && params.loaderId !== blankPage) {
      if (params.name === "init") seen.clear();
      seen.add(params.name);
    } else if (method === "Network.responseReceived" && params.type === "Document" && params.frameId === mainFrame) {
      status = params.response.status;
    } else if (method === "Page.javascriptDialogOpening") {
      // An open dialog would freeze the page.
      browser.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
    }
    notify();
  });
  const waitFor = async (event, timeout) => {
    const deadline = AbortSignal.timeout(timeout);
    while (!seen.has(event) && !deadline.aborted) {
      await new Promise((resolve) => {
        notify = resolve;
        deadline.addEventListener("abort", resolve, { once: true });
      });
    }
    return seen.has(event);
  };

  const { errorText } = await Promise.race([
    browser.send("Page.navigate", { url }),
    sleep(LOAD_TIMEOUT, { errorText: `no answer after ${LOAD_TIMEOUT / 1000} s` }, { ref: false }),
  ]);
  if (errorText) throw new Error(`Cannot open ${url}: ${errorText}`);
  if (!(await waitFor("load", LOAD_TIMEOUT))) {
    console.log(`::warning title=website-to-gif::${url} is still loading after ${LOAD_TIMEOUT / 1000} s, capturing it anyway`);
  }
  if (status >= 400) throw new Error(`Cannot capture ${url}: the server answered with HTTP status ${status}`);

  if (hide.length > 0) await browser.evaluate(hideElements, hide);
  await waitFor("networkIdle", IDLE_TIMEOUT);
  // Without scroll, the script is part of the recording.
  if (scroll && script) {
    await runScript(browser, script);
    // The script may have opened another page.
    await sleep(500);
    await waitFor("load", LOAD_TIMEOUT);
    await waitFor("networkIdle", IDLE_TIMEOUT);
    if (hide.length > 0) await browser.evaluate(hideElements, hide);
  }
  if (scroll) await browser.evaluate(loadLazyContent);
  await browser.evaluate(scrollPage, start);
  await browser.evaluate(waitForAssets, scroll, IDLE_TIMEOUT);
  await sleep(delay * 1000);
}

/* The functions below, down to scrollPage, run in the page. */

function hideElements(selectors) {
  const sheet = new CSSStyleSheet();
  for (const selector of selectors) {
    document.querySelector(selector); // Throws if the selector is invalid.
    sheet.insertRule(`${selector} { display: none !important; }`);
  }
  document.adoptedStyleSheets.push(sheet);
}

/** Go through the page once, so that content loaded or revealed on scroll is there. */
async function loadLazyContent() {
  const height = document.documentElement.scrollHeight;
  for (let y = 0; y < Math.min(height, 50 * innerHeight); y += innerHeight) {
    scrollTo({ top: y, behavior: "instant" });
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** Wait for fonts and images, only those on screen unless the whole page is needed. */
async function waitForAssets(wholePage, timeout) {
  const needed = [...document.images].filter((image) => {
    const { top, bottom, left, right, width } = image.getBoundingClientRect();
    // Lazy images outside of the screen would never load, neither would those without a source.
    const isReachable = width > 0 && right > 0 && left < innerWidth && image.currentSrc !== "";
    return !image.complete && isReachable && (wholePage || (bottom > 0 && top < innerHeight));
  });
  const loaded = needed.map((image) => new Promise((resolve) => {
    image.addEventListener("load", resolve, { once: true });
    image.addEventListener("error", resolve, { once: true });
  }));
  await Promise.race([
    Promise.all([document.fonts.ready, ...loaded]),
    new Promise((resolve) => setTimeout(resolve, timeout)),
  ]);
}

/** Scroll, then wait until the page had a chance to react and render. */
async function scrollPage(y) {
  scrollTo({ top: y, behavior: "instant" });
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

/** Scroll position of each frame, from start to stop, with a smooth departure and arrival. */
export function scrollPositions({ start, stop, fps, scrollSpeed, duration }) {
  const distance = stop - start;
  if (distance === 0) return [start];
  const cruise = duration ?? distance / scrollSpeed;
  const ramp = duration ? Math.min(RAMP, duration / 3) : Math.min(RAMP, cruise);
  const seconds = duration ?? cruise + ramp;

  const speed = distance / (seconds - ramp);
  const positionAt = (time) => {
    if (time < ramp) return (speed * time ** 2) / (2 * ramp);
    if (time > seconds - ramp) return distance - (speed * (seconds - time) ** 2) / (2 * ramp);
    return speed * (time - ramp / 2);
  };
  const steps = Math.max(1, Math.round(seconds * fps));
  return Array.from({ length: steps + 1 }, (_, index) => Math.round(start + positionAt((seconds * index) / steps)));
}

/** Capture the page as a list of PNG images with their display time in milliseconds. */
export async function capture(browser, inputs) {
  const { viewport, width } = inputs;
  // Rendering at the final size gives sharper text than resizing screenshots.
  const deviceScaleFactor = width / viewport.width;
  await browser.send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor, mobile: false });

  const height = await browser.evaluate(() => document.documentElement.scrollHeight);
  const bottom = Math.max(0, height - viewport.height);
  const start = Math.min(inputs.start, bottom);
  const stop = Math.min(inputs.stop ?? bottom, bottom);
  return inputs.scroll ? captureScroll(browser, { ...inputs, start, stop }) : captureStill(browser, inputs);
}

async function captureScroll(browser, inputs) {
  const positions = scrollPositions(inputs);
  const pause = Math.round(PAUSE * inputs.fps);
  const steps = [...Array(pause).fill(positions[0]), ...positions, ...Array(pause).fill(positions.at(-1))];
  const elapsed = 1000 / inputs.fps;
  const clock = 'window[Symbol.for("website-to-gif")]';

  await browser.run(`${clock}.freeze()`);
  const frames = [];
  for (const y of steps) {
    await browser.run(`${clock}.advance(${elapsed}, ${y})`);
    const { data } = await browser.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true });
    frames.push({ image: Buffer.from(data, "base64"), duration: elapsed });
  }
  return frames;
}

/** Record what Chrome displays: unlike screenshots, it keeps up with animations. */
async function captureStill(browser, { fps, duration, width, viewport, script }) {
  const recorded = [];
  let notify;
  const firstFrame = new Promise((resolve) => (notify = resolve));
  const stopListening = browser.listen((method, params) => {
    if (method !== "Page.screencastFrame") return;
    recorded.push({ image: Buffer.from(params.data, "base64"), time: params.metadata.timestamp });
    browser.send("Page.screencastFrameAck", { sessionId: params.sessionId }).catch(() => {});
    notify();
  });
  await browser.send("Page.startScreencast", {
    format: "png",
    maxWidth: width,
    maxHeight: Math.round((width * viewport.height) / viewport.width),
  });
  await firstFrame;
  const seconds = await waitForEnd(browser, { duration, script });
  await browser.send("Page.stopScreencast");
  stopListening();
  return resample(recorded, { fps, seconds });
}

/** Wait for the requested duration, or for the end of the script. Returns the elapsed seconds. */
async function waitForEnd(browser, { duration, script }) {
  if (!script) {
    await sleep((duration ?? DEFAULT_STILL_DURATION) * 1000);
    return duration ?? DEFAULT_STILL_DURATION;
  }
  const begin = performance.now();
  const running = runScript(browser, script);
  if (duration) {
    // The recording may end before the script does.
    await Promise.race([running.then(() => sleep(duration * 1000)), sleep(duration * 1000)]);
    running.catch(() => {});
    return duration;
  }
  const tooLong = sleep(MAX_SCRIPT_DURATION * 1000, "timeout", { ref: false });
  if ((await Promise.race([running, tooLong])) === "timeout") {
    running.catch(() => {});
    throw new Error(`The script did not end after ${MAX_SCRIPT_DURATION} s. Set "duration" to stop recording earlier`);
  }
  await sleep(PAUSE * 1000);
  return (performance.now() - begin) / 1000;
}

/** Pick the image displayed at each frame of the animation. Chrome only sends images when something changes. */
export function resample(recorded, { fps, seconds }) {
  const count = Math.max(1, Math.round(seconds * fps));
  let current = 0;
  return Array.from({ length: count }, (_, index) => {
    const time = recorded[0].time + index / fps;
    while (recorded[current + 1]?.time <= time + 1e-6) current++;
    return { image: recorded[current].image, duration: 1000 / fps };
  });
}
