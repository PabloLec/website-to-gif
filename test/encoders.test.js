import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { Browser } from "../src/browser.js";
import { resample, scrollPositions } from "../src/capture.js";
import { encodeGif } from "../src/gif.js";
import { encodeWebp } from "../src/webp.js";
import { decode, encodePng } from "./helpers.js";

const WIDTH = 201;
const HEIGHT = 151;
const COLORS = Array.from({ length: 200 }, (_, i) => [(i % 6) * 48, (Math.floor(i / 6) % 6) * 48, Math.floor(i / 36) * 48]);

let browser;
before(async () => (browser = await Browser.launch()));
after(() => browser.close());

/** Noise is the hardest content to compress: it goes through all the code sizes of GIF. */
function noise(seed) {
  const pixels = new Uint8Array(WIDTH * HEIGHT * 3);
  for (let i = 0; i < pixels.length; i += 3) {
    seed = (seed * 48271) % 2147483647;
    pixels.set(COLORS[seed % COLORS.length], i);
  }
  return pixels;
}

function animation() {
  const first = noise(1);
  const second = Uint8Array.from(first);
  second.set([0, 0, 0, 240, 240, 144], (33 * WIDTH + 17) * 3); // A small change at odd positions.
  return [first, second, second, noise(2)];
}

const toFrames = (images) => images.map((pixels) => ({ image: encodePng({ width: WIDTH, height: HEIGHT, pixels }), duration: 1000 / 30 }));

for (const [type, encode] of [
  ["image/gif", encodeGif],
  ["image/webp", (frames) => encodeWebp(frames, { browser, quality: 100 })],
]) {
  test(`${type} files hold the exact pixels and timing`, async () => {
    const images = animation();
    const file = await encode(toFrames(images));
    const decoded = await decode(browser, file, type);

    assert.deepEqual(decoded.size, [WIDTH, HEIGHT]);
    assert.ok(decoded.loops);
    // The second and third images are the same, so they are stored once.
    assert.equal(decoded.frames.length, 3);
    [images[0], images[1], images[3]].forEach((expected, index) => {
      const actual = decoded.frames[index].pixels.filter((_, i) => i % 4 !== 3);
      assert.ok(Buffer.from(expected).equals(actual), `frame ${index} differs`);
    });
    const total = decoded.frames.reduce((sum, { duration }) => sum + duration, 0);
    assert.ok(Math.abs(total - 4000 / 30) <= 5, `lasts ${total} ms`);
  });
}

test("scroll positions include both ends", () => {
  const inputs = { start: 100, stop: 600, fps: 10, scrollSpeed: 1000, duration: null };
  assert.deepEqual(scrollPositions(inputs), [100, 200, 300, 400, 500, 600]);
  assert.equal(scrollPositions({ ...inputs, duration: 3 }).length, 31);
  assert.deepEqual(scrollPositions({ ...inputs, stop: 100 }), [100]);
  assert.deepEqual(scrollPositions({ ...inputs, stop: 101 }), [100, 101]);
});

test("recorded images are spread at a constant rate", () => {
  const recorded = [{ image: "a", time: 10 }, { image: "b", time: 10.04 }, { image: "c", time: 10.1 }, { image: "d", time: 10.35 }];
  const images = resample(recorded, { fps: 10, seconds: 0.5 }).map(({ image }) => image);
  assert.deepEqual(images, ["a", "c", "c", "c", "d"]);
});
