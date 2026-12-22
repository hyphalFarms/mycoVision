/* Classic script so file:// works. The same functions run in Node's test runner. */
const Myco = (() => {
  'use strict';
  const INVALID = 256;

  function fullRegion(width, height) {
    return { x0: 0, y0: 0, x1: width, y1: height };
  }

  function bounds(x0, y0, x1, y1, width, height) {
    const edge = (n, limit) => Math.min(limit, Math.max(0, Math.round(n)));
    return {
      x0: edge(Math.min(x0, x1), width), y0: edge(Math.min(y0, y1), height),
      x1: edge(Math.max(x0, x1), width), y1: edge(Math.max(y0, y1), height)
    };
  }

  function prepare({ width, height, data }) {
    if (![width, height].every(n => Number.isSafeInteger(n) && n > 0) ||
        data.length !== width * height * 4) throw new Error('Invalid RGBA image.');
    // Cache the decoded pixels once. 256 is outside the range of all valid intensities.
    const levels = new Uint16Array(width * height);
    for (let i = 0, j = 0; i < levels.length; ++i, j += 4) {
      levels[i] = data[j + 3] === 255
        ? Math.floor((2126 * data[j] + 7152 * data[j + 1] + 722 * data[j + 2] + 5000) / 10000)
        : INVALID;
    }
    return { width, height, levels };
  }

  function measure(image, region, polarity, threshold, mask = new Uint8ClampedArray(4 * image.levels.length)) {
    const { width, height, levels } = image;
    const { x0, y0, x1, y1 } = region;
    if (![x0, y0, x1, y1].every(Number.isInteger) || x0 < 0 || x0 >= x1 || x1 > width ||
        y0 < 0 || y0 >= y1 || y1 > height) throw new Error('Invalid region bounds.');
    if (!['brighter', 'darker'].includes(polarity)) throw new Error('Unknown polarity.');
    if (!Number.isInteger(threshold) || threshold < 0 || threshold > 255) throw new Error('Invalid threshold.');
    if (mask.length !== levels.length * 4) throw new Error('Wrong mask dimensions.');

    const bright = polarity === 'brighter';
    const histogram = new Uint32Array(256);
    let valid = 0, foreground = 0;
    // Write every pixel, including the exterior. A previous selection cannot leave stale white pixels.
    for (let y = 0, i = 0, j = 0; y < height; ++y) {
      const inRow = y >= y0 && y < y1;
      for (let x = 0; x < width; ++x, ++i, j += 4) {
        const value = levels[i];
        let bit = 0;
        if (inRow && x >= x0 && x < x1 && value !== INVALID) {
          ++valid;
          ++histogram[value];
          if ((value >= threshold) === bright) {
            ++foreground;
            bit = 255;
          }
        }
        mask[j] = mask[j + 1] = mask[j + 2] = bit;
        mask[j + 3] = 255;
      }
    }
    const coverage = valid ? 100 * foreground / valid : null;
    return { width, height, region: { ...region }, polarity, threshold, valid, foreground, coverage, histogram, mask };
  }

  function coverageAt(result, threshold) {
    if (!result.valid) return null;
    let below = 0;
    for (let bin = 0; bin < threshold; ++bin) below += result.histogram[bin];
    return 100 * (result.polarity === 'brighter' ? result.valid - below : below) / result.valid;
  }

  // Tint only pixels actually marked white. Retain the input alpha everywhere else.
  function tint(source, mask, out) {
    out.set(source);
    for (let i = 0; i < mask.length; i += 4) {
      if (!mask[i]) continue;
      out[i] = Math.round(source[i] * 0.36);
      out[i + 1] = Math.round(source[i + 1] * 0.36 + 222 * 0.64);
      out[i + 2] = Math.round(source[i + 2] * 0.36 + 180 * 0.64);
    }
  }

  function csv(imageId, source, result) {
    const { width, height, region, polarity, threshold, valid, foreground, coverage } = result;
    const { x0, y0, x1, y1 } = region;
    // Escape filenames that spreadsheet applications may treat as formulas. Flag the prefix for lossless recovery.
    const prefixed = /^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(imageId);
    const name = '"' + (prefixed ? "'" : '') + imageId.replaceAll('"', '""') + '"';
    const fields = [
      'image_id', 'source', 'image_width_px', 'image_height_px', 'x0_px', 'y0_px', 'x1_px', 'y1_px',
      'polarity', 'threshold', 'valid_px', 'foreground_px', 'coverage_pct', 'image_id_prefixed',
      'intensity_rule', 'validity_rule'
    ];
    const row = [
      name, source, width, height, x0, y0, x1, y1, polarity, threshold, valid, foreground,
      coverage === null ? '' : coverage.toFixed(6), Number(prefixed), 'rgb709_round_v1', 'alpha_255'
    ];
    return fields.join(',') + '\r\n' + row.join(',') + '\r\n';
  }

  return { fullRegion, bounds, prepare, measure, coverageAt, tint, csv };
})();
if (typeof module !== 'undefined') module.exports = Myco;
