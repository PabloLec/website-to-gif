import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { Browser } from "../src/browser.js";
import { resample, scrollPositions } from "../src/capture.js";
import { encodeGif } from "../src/gif.js";
import { Palette } from "../src/palette.js";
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

test("gradients are mixed from the closest colors, flat colors are left alone", () => {
  const palette = new Palette();
  palette.colors = [[0, 0, 0], [20, 20, 20], [200, 0, 0]];
  const share = (color) => {
    const indexes = palette.map(Uint8Array.from(Array(64).fill(color).flat()), 8);
    return [0, 1, 2].map((index) => indexes.filter((value) => value === index).length / 64);
  };
  assert.deepEqual(share([0, 0, 0]), [1, 0, 0]);
  assert.deepEqual(share([200, 0, 0]), [0, 0, 1]);
  assert.deepEqual(share([5, 5, 5]), [0.75, 0.25, 0]);
  assert.deepEqual(share([15, 15, 15]), [0.25, 0.75, 0]);
});

test("scrolling starts and stops smoothly, at the requested speed", () => {
  const inputs = { start: 100, stop: 2100, fps: 10, scrollSpeed: 500, duration: null };
  const positions = scrollPositions(inputs);
  const speeds = positions.slice(1).map((position, index) => position - positions[index]);
  assert.equal(positions[0], 100);
  assert.equal(positions.at(-1), 2100);
  assert.ok(Math.abs(speeds[20] - 50) <= 1);
  assert.ok(speeds[0] < 10 && speeds.at(-1) < 10);
  assert.ok(speeds.every((speed) => speed >= 0 && speed <= 51));

  assert.equal(scrollPositions({ ...inputs, duration: 3 }).length, 31);
  assert.deepEqual(scrollPositions({ ...inputs, stop: 100 }), [100]);
  assert.deepEqual(scrollPositions({ ...inputs, stop: 101 }).at(-1), 101);
});

test("recorded images are spread at a constant rate", () => {
  const recorded = [{ image: "a", time: 10 }, { image: "b", time: 10.04 }, { image: "c", time: 10.1 }, { image: "d", time: 10.35 }];
  const images = resample(recorded, { fps: 10, seconds: 0.5 }).map(({ image }) => image);
  assert.deepEqual(images, ["a", "c", "c", "c", "d"]);
});
