import { spawn } from "node:child_process";
import { accessSync, constants, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome.exe"];
const FOLDERS = [
  "/Applications/Google Chrome.app/Contents/MacOS",
  "C:\\Program Files\\Google\\Chrome\\Application",
];

function findChrome(env = process.env) {
  const folders = [...(env.PATH ?? "").split(path.delimiter).filter(Boolean), ...FOLDERS];
  const candidates = folders.flatMap((folder) => [...NAMES, "Google Chrome"].map((name) => path.join(folder, name)));
  if (env.CHROME_PATH) candidates.unshift(env.CHROME_PATH);
  const found = candidates.find((file) => {
    try {
      accessSync(file, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
  if (!found) throw new Error("Chrome not found. Install it on the runner, or set the CHROME_PATH environment variable");
  return found;
}

/** Headless Chrome with a single page, driven with the DevTools protocol over a pipe. */
export class Browser {
  #process;
  #profile;
  #session;
  #nextId = 1;
  #pending = new Map();
  #listeners = new Set();
  #stderr = "";

  static async launch() {
    const browser = new Browser();
    try {
      await browser.#start();
    } catch (error) {
      await browser.close();
      throw error;
    }
    return browser;
  }

  async #start() {
    const executable = findChrome();
    this.#profile = mkdtempSync(path.join(tmpdir(), "website-to-gif-"));
    const flags = [
      "--headless=new",
      "--remote-debugging-pipe",
      `--user-data-dir=${this.#profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-dev-shm-usage",
      "--disable-extensions",
      // Same result on every machine: colors, letter shapes and language.
      "--force-color-profile=srgb",
      "--font-render-hinting=none",
      "--lang=en-US",
      "--accept-lang=en-US",
      "--hide-scrollbars",
      "--mute-audio",
    ];
    // Chrome refuses to run sandboxed as root, which is the default user of container jobs.
    if (process.getuid?.() === 0) flags.push("--no-sandbox");

    this.#process = spawn(executable, [...flags, "about:blank"], {
      stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"],
    });
    this.#process.stderr.on("data", (data) => (this.#stderr = (this.#stderr + data).slice(-2000)));
    this.#process.on("error", (error) => this.#fail(error));
    this.#process.on("exit", () => this.#fail(new Error(`Chrome stopped unexpectedly\n${this.#stderr}`)));
    this.#process.stdio[3].on("error", () => {});
    this.#readMessages(this.#process.stdio[4]);

    const { targetInfos } = await this.send("Target.getTargets");
    const { targetId } = targetInfos.find(({ type }) => type === "page")
      ?? (await this.send("Target.createTarget", { url: "about:blank" }));
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    this.#session = sessionId;
  }

  /** Messages are JSON documents separated by null bytes. */
  #readMessages(stream) {
    let chunks = [];
    stream.on("data", (data) => {
      let end;
      while ((end = data.indexOf(0)) !== -1) {
        chunks.push(data.subarray(0, end));
        this.#receive(JSON.parse(Buffer.concat(chunks).toString()));
        chunks = [];
        data = data.subarray(end + 1);
      }
      chunks.push(data);
    });
  }

  #receive({ id, method, params, result, error }) {
    if (method) {
      for (const listener of [...this.#listeners]) listener(method, params);
      return;
    }
    const call = this.#pending.get(id);
    this.#pending.delete(id);
    if (error) call?.reject(new Error(`${call.method}: ${error.message}`));
    else call?.resolve(result);
  }

  #fail(error) {
    for (const { reject } of this.#pending.values()) reject(error);
    this.#pending.clear();
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (this.#process.exitCode !== null || this.#process.signalCode !== null) return reject(new Error(`Chrome stopped unexpectedly\n${this.#stderr}`));
      const id = this.#nextId++;
      this.#pending.set(id, { method, resolve, reject });
      this.#process.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId: this.#session })}\0`);
    });
  }

  /** Call the listener for each event, until the returned function is called. */
  listen(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Open a page that is known to load. */
  async open(url) {
    await this.send("Page.enable");
    const loaded = new Promise((resolve) => {
      const stop = this.listen((method) => {
        if (method !== "Page.loadEventFired") return;
        stop();
        resolve();
      });
    });
    await this.send("Page.navigate", { url });
    await loaded;
  }

  /** Run a function in the page and return its result. */
  evaluate(fn, ...args) {
    return this.run(`(${fn})(...${JSON.stringify(args)})`);
  }

  /** Run code in the page, as if it was triggered by the user. */
  async run(expression) {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description?.split("\n")[0] ?? exceptionDetails.text);
    }
    return result.value;
  }

  async close() {
    const child = this.#process;
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once("exit", resolve));
      const killer = setTimeout(() => child.kill("SIGKILL"), 3000);
      this.send("Browser.close").catch(() => {});
      await exited;
      clearTimeout(killer);
    }
    try {
      if (this.#profile) rmSync(this.#profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // A leftover temporary folder must not fail the capture.
    }
  }
}
