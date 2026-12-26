import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { Browser } from "../src/browser.js";
import { decode, environment } from "./helpers.js";

const page = readFileSync(new URL("page.html", import.meta.url));
const main = new URL("../src/index.js", import.meta.url).pathname;

const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];
const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const BLUE = [0, 0, 255];

describe("the action", { concurrency: 2 }, () => {
  let browser;
  let decoding = Promise.resolve();
  let server;
  let url;
  let workspace;

  before(async () => {
    workspace = mkdtempSync(path.join(tmpdir(), "website-to-gif-test-"));
    server = createServer((request, response) => {
      if (request.url === "/silent") return;
      response.writeHead(request.url === "/" ? 200 : 404, { "content-type": "text/html" });
      response.end(page);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${server.address().port}/`;
    browser = await Browser.launch();
  });
  after(async () => {
    await browser.close();
    server.close();
    server.closeAllConnections();
    rmSync(workspace, { recursive: true });
  });

  async function run(inputs) {
    const outputs = path.join(workspace, `${inputs.output}.outputs`);
    const child = spawn(process.execPath, [main], {
      env: { ...process.env, GITHUB_WORKSPACE: workspace, GITHUB_OUTPUT: outputs, ...environment({ url, ...inputs }) },
    });
    let log = "";
    child.stdout.on("data", (data) => (log += data));
    child.stderr.on("data", (data) => (log += data));
    const code = await new Promise((resolve) => child.on("close", resolve));
    return { code, log, outputs };
  }

  async function capture(inputs) {
    const { code, log, outputs } = await run(inputs);
    assert.equal(code, 0, log);
    const file = readFileSync(path.join(workspace, inputs.output));
    // Tests run at the same time but share one browser page.
    decoding = decoding.then(() => decode(browser, file, `image/${path.extname(inputs.output).slice(1)}`));
    const decoded = await decoding;
    return { ...decoded, outputs };
  }

  const isNear = (actual, expected) => {
    assert.ok(actual.every((value, i) => Math.abs(value - expected[i]) <= 8), `${actual} is not close to ${expected}`);
  };

  for (const output of ["scroll.gif", "scroll.webp"]) {
    test(`scrolls to the bottom of the page in ${output}`, async () => {
      const { size, frames, pixel, outputs } = await capture({ output, scroll_speed: 1000 });
      assert.deepEqual(size, [640, 360]);
      assert.equal(frames.length, 11);
      assert.deepEqual(frames.map(({ duration }) => Math.round(duration)), [1000, ...Array(9).fill(100), 1000]);
      isNear(pixel(0, 20, 20), RED);
      isNear(pixel(0, 200, 200), WHITE);
      isNear(pixel(-1, 20, 340), BLUE);
      isNear(pixel(-1, 620, 20), GREEN);
      assert.equal(readFileSync(outputs, "utf8"), `path=${output}\n`);
    });
  }

  test("records animations without scrolling", async () => {
    const { frames, pixel } = await capture({ output: "still.gif", scroll: false, duration: 2 });
    assert.ok(frames.length >= 12, `only ${frames.length} frames`);
    assert.equal(Math.round(frames.reduce((sum, { duration }) => sum + duration, 0)), 2000);
    isNear(pixel(-1, 20, 20), RED);
  });

  test("captures a dark page, without hidden elements, in a custom size", async () => {
    const { size, pixel } = await capture({
      output: "custom.gif", color_scheme: "dark", hide: "#banner", viewport: "400x800", width: 200, stop: 0,
    });
    assert.deepEqual(size, [200, 400]);
    isNear(pixel(0, 190, 10), BLACK);
    isNear(pixel(0, 100, 300), BLACK);
  });

  for (const [name, inputs, message] of [
    ["an error page", { url: "missing" }, /HTTP status 404/],
    ["a server that never answers", { url: "silent" }, /no answer after 30 s/],
    ["an unreachable website", { url: "http://127.0.0.1:1/" }, /ERR_/],
    ["an invalid selector", { hide: "##" }, /not a valid selector/],
    ["an invalid input", { fps: "x" }, /"fps" must be a number between 1 and 30/],
  ]) {
    test(`fails on ${name}`, async () => {
      const target = new URL(inputs.url ?? "/", url).href;
      const { code, log } = await run({ output: "error.gif", ...inputs, url: target });
      assert.equal(code, 1);
      assert.match(log, /^::error title=website-to-gif::/m);
      assert.match(log, message);
    });
  }
});
