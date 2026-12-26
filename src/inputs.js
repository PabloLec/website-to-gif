import path from "node:path";

const FORMATS = { ".gif": "gif", ".webp": "webp" };

/** Read and validate the action inputs, exposed by the runner as INPUT_* variables. */
export function readInputs(env = process.env) {
  const read = (name) => (env[`INPUT_${name.toUpperCase()}`] ?? "").trim();

  const number = (name, { min, max = Infinity, integer = false }) => {
    const text = read(name);
    const value = Number(text);
    const valid = text !== "" && Number.isFinite(value) && value >= min && value <= max;
    if (!valid || (integer && !Number.isInteger(value))) {
      const range = max === Infinity ? `at least ${min}` : `between ${min} and ${max}`;
      throw new Error(`"${name}" must be ${integer ? "an integer" : "a number"} ${range}, got "${text}"`);
    }
    return value;
  };
  const optional = (name, limits) => (read(name) === "" ? null : number(name, limits));

  const choice = (name, choices) => {
    const value = read(name).toLowerCase();
    if (!choices.includes(value)) {
      throw new Error(`"${name}" must be one of: ${choices.join(", ")}. Got "${read(name)}"`);
    }
    return value;
  };

  const url = read("url");
  if (!URL.canParse(url)) throw new Error(`"url" must be a full URL such as https://example.com, got "${url}"`);

  // A leading slash means the root of the repository, not of the disk.
  const output = path.normalize(read("output").replace(/^[/\\]+/, ""));
  const format = FORMATS[path.extname(output).toLowerCase()];
  if (!format) throw new Error(`"output" must be a .gif or .webp file, got "${read("output")}"`);
  if (output.startsWith("..")) throw new Error(`"output" must be inside the repository, got "${read("output")}"`);

  const viewport = /^(\d+)\s*x\s*(\d+)$/i.exec(read("viewport"))?.slice(1).map(Number);
  if (!viewport || viewport.some((size) => size < 1 || size > 10000)) {
    throw new Error(`"viewport" must look like 1280x720, got "${read("viewport")}"`);
  }

  const inputs = {
    url,
    output,
    format,
    viewport: { width: viewport[0], height: viewport[1] },
    width: number("width", { min: 16, max: 4096, integer: true }),
    scroll: choice("scroll", ["true", "false"]) === "true",
    fps: number("fps", { min: 1, max: 30 }),
    scrollSpeed: number("scroll_speed", { min: 1 }),
    duration: optional("duration", { min: 0.1, max: 600 }),
    start: number("start", { min: 0, integer: true }),
    stop: optional("stop", { min: 0, integer: true }),
    delay: number("delay", { min: 0, max: 300 }),
    hide: read("hide").split("\n").map((selector) => selector.trim()).filter(Boolean),
    colorScheme: choice("color_scheme", ["light", "dark"]),
    script: read("script") || null,
    branch: read("branch") || null,
    token: read("token"),
    quality: number("quality", { min: 1, max: 100, integer: true }),
  };
  if (inputs.stop !== null && inputs.stop < inputs.start) {
    throw new Error(`"stop" (${inputs.stop}) must not be lower than "start" (${inputs.start})`);
  }
  if (inputs.branch && !/^[\w.][\w./-]*$/.test(inputs.branch)) {
    throw new Error(`"branch" is not a valid branch name, got "${inputs.branch}"`);
  }
  return inputs;
}
