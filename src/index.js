import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { Browser } from "./browser.js";
import { capture, openPage } from "./capture.js";
import { encodeGif } from "./gif.js";
import { readInputs } from "./inputs.js";
import { publish } from "./publish.js";
import { encodeWebp } from "./webp.js";

const LARGE_FILE = 10 * 1024 * 1024;

const inSeconds = (since) => `${((performance.now() - since) / 1000).toFixed(1)} s`;

async function record(inputs) {
  const browser = await Browser.launch();
  try {
    let start = performance.now();
    await openPage(browser, inputs);
    console.log(`Opened ${inputs.url} in ${inSeconds(start)}`);

    start = performance.now();
    const frames = await capture(browser, inputs);
    console.log(`Captured ${frames.length} frames in ${inSeconds(start)}`);

    start = performance.now();
    const { format, quality } = inputs;
    const file = format === "gif" ? encodeGif(frames) : await encodeWebp(frames, { browser, quality });
    console.log(`Encoded ${(file.length / 1024).toFixed(0)} KB in ${inSeconds(start)}`);
    return file;
  } finally {
    await browser.close();
  }
}

async function main() {
  const inputs = readInputs();
  const file = await record(inputs);

  const target = path.resolve(process.env.GITHUB_WORKSPACE ?? ".", inputs.output);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, file);
  console.log(`Saved ${inputs.output}`);
  if (file.length > LARGE_FILE) {
    console.log("::warning title=website-to-gif::The file is larger than 10 MB. Lower width, fps or duration, or use WebP");
  }

  const outputs = { path: inputs.output };
  if (inputs.branch) {
    outputs.url = await publish({ ...inputs, file, output: inputs.output.replaceAll("\\", "/") });
    console.log(`Published ${outputs.url}`);
  }
  if (process.env.GITHUB_OUTPUT) {
    const lines = Object.entries(outputs).map(([name, value]) => `${name}=${value}\n`);
    appendFileSync(process.env.GITHUB_OUTPUT, lines.join(""));
  }
}

main().catch((error) => {
  console.log(`::error title=website-to-gif::${error.message.replaceAll("%", "%25").replaceAll("\n", "%0A")}`);
  process.exitCode = 1;
});
