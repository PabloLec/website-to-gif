import assert from "node:assert/strict";
import test from "node:test";

import { readInputs } from "../src/inputs.js";
import { environment } from "./helpers.js";


const read = (inputs) => readInputs(environment({ url: "https://example.com", ...inputs }));

test("default values", () => {
  assert.deepEqual(read({}), {
    url: "https://example.com",
    output: "demo.gif",
    format: "gif",
    viewport: { width: 1280, height: 720 },
    width: 800,
    scroll: true,
    fps: 10,
    scrollSpeed: 250,
    duration: null,
    start: 0,
    stop: null,
    delay: 0,
    hide: [],
    script: null,
    branch: null,
    token: "",
    colorScheme: "light",
    quality: 80,
  });
});

test("custom values", () => {
  const inputs = read({ output: "/docs/Demo.WebP", viewport: "390 x 844", scroll: "False", hide: "\n#a, #b\n .c \n", duration: "2.5" });
  assert.equal(inputs.output, "docs/Demo.WebP");
  assert.equal(inputs.format, "webp");
  assert.deepEqual(inputs.viewport, { width: 390, height: 844 });
  assert.equal(inputs.scroll, false);
  assert.deepEqual(inputs.hide, ["#a, #b", ".c"]);
  assert.equal(inputs.duration, 2.5);
});

for (const [name, value] of Object.entries({
  url: "example.com",
  output: "demo.png",
  viewport: "1280",
  width: "12.5",
  scroll: "yes",
  fps: "0",
  scroll_speed: "fast",
  duration: "0",
  start: "-1",
  color_scheme: "blue",
  quality: "101",
  branch: "my branch",
})) {
  test(`invalid ${name} is rejected`, () => {
    assert.throws(() => read({ [name]: value }), new RegExp(`^Error: "${name}"`));
  });
}

test("the output must stay in the repository", () => {
  assert.throws(() => read({ output: "docs/../../demo.gif" }), /inside the repository/);
});

test("stop must not be before start", () => {
  assert.throws(() => read({ start: 100, stop: 50 }), /"stop" \(50\)/);
});
