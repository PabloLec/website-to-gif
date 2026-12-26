import { changedArea } from "./area.js";
import { decodePng } from "./png.js";

/** Encode PNG frames as a looping WebP. Chrome compresses the images, a quality of 100 is lossless. */
export async function encodeWebp(frames, { browser, quality }) {
  await browser.open("about:blank");

  const images = [];
  let size;
  let previous;
  let time = 0;
  let lastImage;
  for (const { image, duration } of frames) {
    if (lastImage?.equals(image)) {
      time += duration;
      continue;
    }
    lastImage = image;
    const { width, height, pixels } = decodePng(image);
    size ??= { width, height };
    const area = changedArea(previous, pixels, { width, height, channels: 3 });
    if (area) {
      // The format only allows even positions.
      const x = area.x & ~1;
      const y = area.y & ~1;
      const part = { x, y, width: area.x + area.width - x, height: area.y + area.height - y };
      const webp = await browser.evaluate(compressArea, image.toString("base64"), part, quality / 100);
      images.push({ ...part, start: time, data: imageData(Buffer.from(webp, "base64")) });
    }
    previous = pixels;
    time += duration;
  }

  const animation = images.map(({ x, y, width, height, start, data }, index) => {
    // Rounding times rather than durations keeps the overall speed exact.
    const end = images[index + 1]?.start ?? time;
    const header = Buffer.alloc(16);
    [x / 2, y / 2, width - 1, height - 1, Math.round(end) - Math.round(start)].forEach((value, position) => {
      header.writeUIntLE(value, position * 3, 3);
    });
    header[15] = 0b10; // Replaces the previous pixels instead of blending with them.
    return chunk("ANMF", Buffer.concat([header, data]));
  });

  const header = Buffer.alloc(10);
  header[0] = 0b10; // Animation.
  header.writeUIntLE(size.width - 1, 4, 3);
  header.writeUIntLE(size.height - 1, 7, 3);
  const loopForever = Buffer.alloc(6);
  return chunk("RIFF", Buffer.concat([Buffer.from("WEBP"), chunk("VP8X", header), chunk("ANIM", loopForever), ...animation]));
}

/** Runs in the page. */
async function compressArea(png, { x, y, width, height }, quality) {
  const blob = new Blob([Uint8Array.fromBase64(png)], { type: "image/png" });
  const bitmap = await createImageBitmap(blob, x, y, width, height);
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d", { alpha: false }).drawImage(bitmap, 0, 0);
  const webp = await canvas.convertToBlob({ type: "image/webp", quality });
  return new Uint8Array(await webp.arrayBuffer()).toBase64();
}

function chunk(name, data) {
  const head = Buffer.alloc(8);
  head.write(name, "latin1");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
}

/** Compressed pixels of a still WebP image, without its metadata. */
function imageData(file) {
  for (let offset = 12; offset < file.length; ) {
    const name = file.toString("latin1", offset, offset + 4);
    const length = file.readUInt32LE(offset + 4);
    if (name === "VP8 " || name === "VP8L") return chunk(name, file.subarray(offset + 8, offset + 8 + length));
    offset += 8 + length + (length % 2);
  }
  throw new Error("Chrome returned an unexpected WebP file");
}
