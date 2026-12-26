import { inflateSync } from "node:zlib";

const CHANNELS = { 2: 3, 6: 4 };

/** Decode a PNG screenshot (8 bits per channel, not interlaced) to RGB pixels. */
export function decodePng(file) {
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  const channels = CHANNELS[file[25]];
  if (file[24] !== 8 || !channels || file[28] !== 0) throw new Error("Unsupported PNG file");

  const parts = [];
  for (let offset = 8; offset < file.length; ) {
    const length = file.readUInt32BE(offset);
    if (file.toString("latin1", offset + 4, offset + 8) === "IDAT") {
      parts.push(file.subarray(offset + 8, offset + 8 + length));
    }
    offset += length + 12;
  }
  const data = inflateSync(Buffer.concat(parts));

  const stride = width * channels;
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = data[y * (stride + 1)];
    const source = y * (stride + 1) + 1;
    const target = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? rows[target + x - channels] : 0;
      const up = y > 0 ? rows[target + x - stride] : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else if (filter === 4) predicted = paeth(left, up, x >= channels && y > 0 ? rows[target + x - stride - channels] : 0);
      rows[target + x] = data[source + x] + predicted;
    }
  }
  if (channels === 3) return { width, height, pixels: rows };

  const pixels = new Uint8Array(width * height * 3);
  for (let from = 0, to = 0; from < rows.length; from += 4, to += 3) {
    pixels[to] = rows[from];
    pixels[to + 1] = rows[from + 1];
    pixels[to + 2] = rows[from + 2];
  }
  return { width, height, pixels };
}

function paeth(left, up, corner) {
  const estimate = left + up - corner;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toCorner = Math.abs(estimate - corner);
  if (toLeft <= toUp && toLeft <= toCorner) return left;
  return toUp <= toCorner ? up : corner;
}
