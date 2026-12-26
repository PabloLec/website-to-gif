import { readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

/** Minimal PNG file from RGB pixels. */
export function encodePng({ width, height, pixels }) {
  const chunk = (name, data) => {
    const result = Buffer.alloc(data.length + 12);
    result.writeUInt32BE(data.length);
    result.write(name, 4, "latin1");
    result.set(data, 8);
    result.writeUInt32BE(crc32(result.subarray(4, -4)), data.length + 8);
    return result;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) rows.set(pixels.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

/** Decode an animation with Chrome: size, and display time and RGBA pixels of each frame. */
export async function decode(browser, file, type) {
  // ImageDecoder is only available to secure pages, such as local files.
  await browser.open(new URL("../LICENSE", import.meta.url).href);
  const decoded = await browser.evaluate(async (data, type) => {
    const decoder = new ImageDecoder({ data: Uint8Array.fromBase64(data), type });
    await Promise.all([decoder.tracks.ready, decoder.completed]);
    const { frameCount, repetitionCount } = decoder.tracks.selectedTrack;
    const frames = [];
    let size;
    for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
      const { image } = await decoder.decode({ frameIndex });
      size = [image.displayWidth, image.displayHeight];
      const context = new OffscreenCanvas(...size).getContext("2d");
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, ...size);
      frames.push({ duration: image.duration / 1000, pixels: new Uint8Array(data.buffer).toBase64() });
    }
    return { size, loops: repetitionCount === Infinity || repetitionCount === null, frames };
  }, file.toString("base64"), type);
  for (const frame of decoded.frames) frame.pixels = Buffer.from(frame.pixels, "base64");
  decoded.pixel = (index, x, y) => [...decoded.frames.at(index).pixels.subarray((y * decoded.size[0] + x) * 4).subarray(0, 3)];
  return decoded;
}

/** Environment set by the runner, with the default values of action.yml. */
export function environment(inputs) {
  const env = {};
  let name;
  for (const line of readFileSync(new URL("../action.yml", import.meta.url), "utf8").split("\noutputs:")[0].split("\n")) {
    name = /^ {2}(\w+):$/.exec(line)?.[1] ?? name;
    const value = /^ {4}default: "(.*)"$/.exec(line)?.[1];
    if (value !== undefined && !value.startsWith("${{")) env[`INPUT_${name.toUpperCase()}`] = value;
  }
  for (const [key, value] of Object.entries(inputs)) env[`INPUT_${key.toUpperCase()}`] = String(value);
  return env;
}
