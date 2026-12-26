import { changedArea } from "./area.js";
import { Palette } from "./palette.js";
import { decodePng } from "./png.js";

const PALETTE_SAMPLES = 16;
const TRANSPARENT = 255;
const MAX_CODES = 4096;

/** Encode PNG frames as a looping GIF. All frames share one palette. */
export function encodeGif(frames) {
  const palette = new Palette();
  const step = Math.max(1, Math.floor(frames.length / PALETTE_SAMPLES));
  for (let i = 0; i < frames.length; i += step) palette.add(decodePng(frames[i].image).pixels);
  palette.build(TRANSPARENT);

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
    size = { width, height };
    const current = palette.map(pixels, width);
    const area = changedArea(previous, current, { width, height });
    if (area) images.push({ ...area, start: time, data: compress(crop(current, previous, area, width)) });
    previous = current;
    time += duration;
  }

  const parts = [header(size, palette.colors)];
  images.forEach(({ start, ...image }, index) => {
    // Rounding times rather than durations keeps the overall speed exact.
    const end = images[index + 1]?.start ?? time;
    parts.push(imageHeader(image, Math.round(end / 10) - Math.round(start / 10)), image.data);
  });
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

/** Pixels of an area, where those that did not change are transparent. */
function crop(current, previous, area, width) {
  const result = new Uint8Array(area.width * area.height);
  for (let y = 0, to = 0; y < area.height; y++) {
    let from = (area.y + y) * width + area.x;
    for (let x = 0; x < area.width; x++, from++, to++) {
      result[to] = previous && previous[from] === current[from] ? TRANSPARENT : current[from];
    }
  }
  return result;
}

function header({ width, height }, colors) {
  const screen = Buffer.alloc(13);
  screen.write("GIF89a", "latin1");
  screen.writeUInt16LE(width, 6);
  screen.writeUInt16LE(height, 8);
  screen[10] = 0xf7; // Global palette of 256 colors.
  const table = Buffer.alloc(256 * 3);
  colors.forEach((color, index) => table.set(color, index * 3));
  const loopForever = Buffer.from("\x21\xff\x0bNETSCAPE2.0\x03\x01\x00\x00\x00", "latin1");
  return Buffer.concat([screen, table, loopForever]);
}

function imageHeader({ x, y, width, height }, delay) {
  const result = Buffer.alloc(18);
  result.set([0x21, 0xf9, 4, 0b101]); // Drawn over the previous image, with a transparent color.
  result.writeUInt16LE(Math.min(delay, 0xffff), 4);
  result[6] = TRANSPARENT;
  result[8] = 0x2c;
  [x, y, width, height].forEach((value, index) => result.writeUInt16LE(value, 9 + index * 2));
  return result;
}

/** LZW compression, as specified by GIF: 8-bit pixels, codes of 9 to 12 bits. */
const table = new Uint16Array(MAX_CODES * 256);
function compress(pixels) {
  const CLEAR = 256;
  const END = 257;
  const output = Buffer.alloc(Math.ceil(pixels.length * 1.6) + 16);
  let length = 0;
  let bits = 0;
  let bitCount = 0;
  let codeSize = 9;
  let nextCode = END + 1;
  const write = (code) => {
    bits |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      output[length++] = bits & 0xff;
      bits >>>= 8;
      bitCount -= 8;
    }
  };

  table.fill(0);
  write(CLEAR);
  let prefix = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const key = prefix * 256 + pixels[i];
    if (table[key] !== 0) {
      prefix = table[key];
      continue;
    }
    write(prefix);
    if (nextCode < MAX_CODES) {
      if (nextCode === 1 << codeSize) codeSize++;
      table[key] = nextCode++;
    } else {
      write(CLEAR);
      table.fill(0);
      codeSize = 9;
      nextCode = END + 1;
    }
    prefix = pixels[i];
  }
  write(prefix);
  // The decoder adds one last code here, which may make its codes longer.
  if (nextCode === 1 << codeSize && codeSize < 12) codeSize++;
  write(END);
  if (bitCount > 0) output[length++] = bits & 0xff;

  const blocks = [Buffer.from([8])];
  for (let offset = 0; offset < length; offset += 255) {
    const block = output.subarray(offset, Math.min(offset + 255, length));
    blocks.push(Buffer.from([block.length]), block);
  }
  blocks.push(Buffer.from([0]));
  return Buffer.concat(blocks);
}
