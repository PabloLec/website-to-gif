/** Colors are grouped by their 6 most significant bits per channel. */
const BINS = 1 << 18;
const binOf = (r, g, b) => ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);

/** Squared distances between colors. */
const INVISIBLE_ERROR = 3;
const MAX_GAP = 40 ** 2;
/** Between two equivalent mixes, prefers the one with the closest colors. */
const GAP_PENALTY = 0.01;

/** Bayer matrix: spreads the two colors of a mix as evenly as possible. */
const PATTERN = Uint8Array.from({ length: 64 }, (_, i) => {
  const x = i & 7;
  const y = (i >> 3) ^ x;
  let value = 0;
  for (let bit = 0; bit < 3; bit++) value = (value << 2) | (((y >> bit) & 1) << 1) | ((x >> bit) & 1);
  return value;
});

/** Reduces colors to a palette built from the images it was shown. */
export class Palette {
  #counts = new Float64Array(BINS);
  #sums = [new Float64Array(BINS), new Float64Array(BINS), new Float64Array(BINS)];
  // Result for each color, on 7 bits per channel: two palette colors and the share of the second one, out of 64.
  #first = new Int16Array(1 << 21).fill(-1);
  #second = new Uint8Array(1 << 21);
  #share = new Uint8Array(1 << 21);
  colors = [];

  add(pixels) {
    const [red, green, blue] = this.#sums;
    for (let i = 0; i < pixels.length; i += 3) {
      const bin = binOf(pixels[i], pixels[i + 1], pixels[i + 2]);
      this.#counts[bin]++;
      red[bin] += pixels[i];
      green[bin] += pixels[i + 1];
      blue[bin] += pixels[i + 2];
    }
  }

  /** Split the colors in boxes, always cutting the one with the largest error. */
  build(size) {
    const samples = [];
    this.#counts.forEach((count, bin) => {
      // The square root keeps small colored details from being lost to large backgrounds.
      if (count > 0) samples.push({ color: this.#sums.map((sum) => sum[bin] / count), weight: Math.sqrt(count) });
    });
    const boxes = [measure(samples)];
    while (boxes.length < size) {
      const worst = boxes.reduce((best, box, index) => (box.error > boxes[best].error ? index : best), 0);
      const { error, axis, mean, samples: content } = boxes[worst];
      if (error < 1e-6) break;
      const low = content.filter(({ color }) => color[axis] <= mean[axis]);
      const high = content.filter(({ color }) => color[axis] > mean[axis]);
      if (low.length === 0 || high.length === 0) break;
      boxes.splice(worst, 1, measure(low), measure(high));
    }
    this.colors = boxes.map(({ mean }) => mean.map(Math.round));
  }

  /** Replace each pixel by the index of a palette color. Gradients mix two colors to avoid visible bands. */
  map(pixels, width) {
    const result = new Uint8Array(pixels.length / 3);
    for (let i = 0, j = 0; i < pixels.length; i += 3, j++) {
      const key = ((pixels[i] >> 1) << 14) | ((pixels[i + 1] >> 1) << 7) | (pixels[i + 2] >> 1);
      if (this.#first[key] === -1) this.#match(key, [pixels[i], pixels[i + 1], pixels[i + 2]]);
      let index = this.#first[key];
      if (this.#share[key] > 0) {
        const x = j % width;
        const y = (j - x) / width;
        if (PATTERN[(y & 7) * 8 + (x & 7)] < this.#share[key]) index = this.#second[key];
      }
      result[j] = index;
    }
    return result;
  }

  /** Find the closest color, and the one that gives the best mix with it. */
  #match(key, color) {
    const first = this.#closest(color);
    this.#first[key] = first;
    const error = subtract(color, this.colors[first]);
    let bestError = square(error);
    if (bestError <= INVISIBLE_ERROR) return;

    this.colors.forEach((candidate, index) => {
      const gap = subtract(candidate, this.colors[first]);
      const size = square(gap);
      // Mixing colors that are far apart would look like noise.
      if (size === 0 || size > MAX_GAP) return;
      const share = Math.min(0.5, dot(error, gap) / size);
      if (share <= 0) return;
      const mixError = square(error.map((value, axis) => value - share * gap[axis])) + size * GAP_PENALTY;
      if (mixError >= bestError) return;
      bestError = mixError;
      this.#second[key] = index;
      this.#share[key] = Math.round(share * 64);
    });
  }

  #closest([r, g, b]) {
    let best = 0;
    let bestDistance = Infinity;
    for (let index = 0; index < this.colors.length; index++) {
      const color = this.colors[index];
      const distance = (color[0] - r) ** 2 + (color[1] - g) ** 2 + (color[2] - b) ** 2;
      if (distance < bestDistance) {
        best = index;
        bestDistance = distance;
      }
    }
    return best;
  }
}

const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const square = (a) => dot(a, a);

function measure(samples) {
  let total = 0;
  const mean = [0, 0, 0];
  for (const { color, weight } of samples) {
    total += weight;
    for (let axis = 0; axis < 3; axis++) mean[axis] += color[axis] * weight;
  }
  for (let axis = 0; axis < 3; axis++) mean[axis] /= total;
  const errors = [0, 0, 0];
  for (const { color, weight } of samples) {
    for (let axis = 0; axis < 3; axis++) errors[axis] += weight * (color[axis] - mean[axis]) ** 2;
  }
  return { samples, mean, axis: errors.indexOf(Math.max(...errors)), error: errors[0] + errors[1] + errors[2] };
}
