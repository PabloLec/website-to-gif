/**
 * Smallest rectangle holding all the pixels that changed, null if there are none.
 * Pixels are arrays of `channels` values.
 */
export function changedArea(previous, current, { width, height, channels = 1 }) {
  if (!previous) return { x: 0, y: 0, width, height };
  let left = width;
  let right = -1;
  let top = -1;
  let bottom = -1;
  for (let i = 0; i < current.length; i++) {
    if (current[i] === previous[i]) continue;
    const pixel = Math.floor(i / channels);
    const x = pixel % width;
    if (x < left) left = x;
    if (x > right) right = x;
    bottom = (pixel - x) / width;
    if (top === -1) top = bottom;
  }
  return top === -1 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
