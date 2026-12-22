/* Two deterministic synthetic fixtures. Neither uses a photograph or external data. */
const Samples = (() => {
  'use strict';
  function rectangle() {
    const width = 128, height = 96;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0, i = 0; y < height; ++y) {
      for (let x = 0; x < width; ++x, i += 4) {
        const inside = x >= 32 && x < 96 && y >= 24 && y < 72;
        data[i] = data[i + 1] = data[i + 2] = inside ? 224 : 32;
        data[i + 3] = 255;
      }
    }
    return { width, height, data, id: 'rectangle.png' };
  }

  // A range of contrasts and line widths makes the effect of the cutoff visible.
  // This is a drawing recipe, without biological parameters or reference labels.
  function filaments() {
    const width = 768, height = 512;
    const data = new Uint8ClampedArray(width * height * 4);
    const ink = new Float32Array(width * height);
    let seed = 29193;
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
    const jitter = () => random() - 0.5;
    function spot(x, y, r, opacity) {
      const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(width - 1, x + r);
      const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(height - 1, y + r);
      for (let b = y0; b <= y1; ++b) {
        for (let a = x0; a <= x1; ++a) {
          const d = 1 - ((x - a) ** 2 + (y - b) ** 2) / (r * r);
          if (d > 0) ink[b * width + a] += d * d * opacity;
        }
      }
    }
    function stroke(x, y, angle, length, radius, strength, depth) {
      let bend = 0, direction = angle;
      for (let i = 0; i < length; ++i) {
        if (x < 0 || y < 0 || x >= width || y >= height) break;
        const t = 1 - i / length;
        const r = 0.7 + radius * (0.3 + 0.7 * t) * (1 + jitter() * 0.35);
        spot(x, y, r, strength * (0.15 + 0.6 * Math.sqrt(t)) * (1 + jitter() * 0.5));
        spot(x, y, r * 2.8, strength * 0.055 * t);
        if (depth && random() < 0.047 + depth * 0.007) {
          const a = direction + (random() > 0.5 ? 1 : -1) * (0.26 + random() * 0.94);
          stroke(x, y, a, (length - 0.65 * i) * (0.13 + random() * 0.47), radius * 0.52,
            strength * (0.5 + random() * 0.47), depth - 1);
        }
        bend = bend * 0.81 + jitter() * 0.17;
        direction += bend + (angle - direction) * 0.076 + jitter() * 0.38;
        x += 1.14 * Math.cos(direction);
        y += Math.sin(direction);
      }
    }
    const cx = 348, cy = 251;
    for (let i = 0; i < 50; ++i) {
      const a = (i + random()) * 2 * Math.PI / 50;
      const length = (125 + random() * 155) * (1 + 0.29 * Math.abs(Math.cos(a)));
      stroke(cx + jitter() * 50, cy + jitter() * 45, a, length, 1.65 + random() * 2.25, 0.9 + random(), 3);
    }
    for (let y = 0, i = 0; y < height; ++y) {
      for (let x = 0; x < width; ++x, ++i) {
        const vignette = ((x - cx) / width) ** 2 + ((y - cy) / height) ** 2;
        const grain = jitter() + jitter() + jitter();
        const base = 36 - 43 * vignette + grain * 13 + 3 * Math.sin(x / 14 + Math.cos(y / 8));
        const light = (1 - Math.exp(-ink[i])) * (1 + jitter() * 0.09);
        data[4 * i] = base * 1.18 + light * 218;
        data[4 * i + 1] = base * 0.88 + light * 212;
        data[4 * i + 2] = base * 0.69 + light * 194;
        data[4 * i + 3] = 255;
      }
    }
    return { width, height, data, id: 'filaments.png' };
  }
  return { rectangle, filaments };
})();
if (typeof module !== 'undefined') module.exports = Samples;
