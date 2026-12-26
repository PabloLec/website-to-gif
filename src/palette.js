/** Colors are grouped by their 6 most significant bits per channel. */
const BINS = 1 << 18;
const binOf = (r, g, b) => ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);

/** Reduces colors to a palette built from the images it was shown. */
export class Palette {
  #counts = new Float64Array(BINS);
  #sums = [new Float64Array(BINS), new Float64Array(BINS), new Float64Array(BINS)];
  #indexes = new Int16Array(BINS).fill(-1);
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

  /** Replace each pixel by the index of the closest color. */
  map(pixels) {
    const result = new Uint8Array(pixels.length / 3);
    for (let i = 0, j = 0; i < pixels.length; i += 3, j++) {
      const bin = binOf(pixels[i], pixels[i + 1], pixels[i + 2]);
      if (this.#indexes[bin] === -1) {
        this.#indexes[bin] = this.#closest(pixels[i], pixels[i + 1], pixels[i + 2]);
      }
      result[j] = this.#indexes[bin];
    }
    return result;
  }

  #closest(r, g, b) {
    let best = 0;
    let bestDistance = Infinity;
    this.colors.forEach((color, index) => {
      const distance = (color[0] - r) ** 2 + (color[1] - g) ** 2 + (color[2] - b) ** 2;
      if (distance < bestDistance) {
        best = index;
        bestDistance = distance;
      }
    });
    return best;
  }
}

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
