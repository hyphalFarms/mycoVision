'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fullRegion, bounds, prepare, measure, coverageAt, tint, csv } = require('../measure.js');
const { rectangle } = require('../samples.js');

const pattern = prepare(rectangle());
const full = fullRegion(128, 96);
const crop = { x0: 16, y0: 12, x1: 64, y1: 60 };

for (const [label, region, polarity, threshold, count, valid, pct] of [
  ['64 × 48 rectangle', full, 'brighter', 128, 3072, 12288, 25],
  ['empty foreground', full, 'brighter', 225, 0, 12288, 0],
  ['inverted polarity', full, 'darker', 128, 9216, 12288, 75],
  ['32 × 36 overlap in a 48 × 48 crop', crop, 'brighter', 128, 1152, 2304, 50]
]) {
  test(label, () => {
    const result = measure(pattern, region, polarity, threshold);
    assert.deepEqual([result.foreground, result.valid, result.coverage], [count, valid, pct]);
  });
}

test('drag edges round to pixels, reverse and clip to the image', () => {
  assert.deepEqual(bounds(64.2, 59.8, 15.5, 12.4, 128, 96), crop);
  assert.deepEqual(bounds(150, -3, -2, 110, 128, 96), full);
});

test('intensity uses rounded 709 weights for red, green, blue and gray', () => {
  const data = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 128, 128, 128, 255];
  assert.deepEqual([...prepare({ width: 4, height: 1, data }).levels], [54, 182, 18, 128]);
});

test('all thresholds, including ties, agree with an independent count and histogram lookup', () => {
  const values = [0, 1, 32, 32, 64, 128, 224, 254, 255];
  const data = values.flatMap(v => [v, v, v, 255]);
  const image = prepare({ width: values.length, height: 1, data });
  const region = fullRegion(values.length, 1);
  for (const polarity of ['brighter', 'darker']) {
    const baseline = measure(image, region, polarity, 128);
    for (let t = 0; t <= 255; t++) {
      const expected = values.filter(v => polarity === 'darker' ? v < t : v >= t).length;
      assert.equal(measure(image, region, polarity, t).foreground, expected, polarity + ' at ' + t);
      assert.equal(coverageAt(baseline, t), 100 * expected / values.length);
    }
  }
});

test('exclude partial and zero alpha, distinguish no valid pixels from 0% coverage', () => {
  const data = [0, 0, 0, 255, 255, 255, 255, 254, 0, 0, 0, 0];
  const image = prepare({ width: 3, height: 1, data });
  const mixed = measure(image, fullRegion(3, 1), 'darker', 128);
  assert.deepEqual([mixed.valid, mixed.foreground, mixed.coverage], [1, 1, 100]);
  const empty = measure(image, { x0: 1, y0: 0, x1: 3, y1: 1 }, 'brighter', 0);
  assert.deepEqual([empty.valid, empty.foreground, empty.coverage, coverageAt(empty, 10)], [0, 0, null, null]);
  assert.match(csv('transparent.png', 'local', empty), /brighter,0,0,0,,0,/);
});

test('a reused mask clears old pixels, and only white mask pixels receive the overlay tint', () => {
  const data = Uint8ClampedArray.of(255, 255, 255, 255, 100, 100, 100, 255, 10, 20, 30, 0);
  const image = prepare({ width: 3, height: 1, data });
  const { mask } = measure(image, fullRegion(3, 1), 'brighter', 0);
  assert.equal(mask[0], 255);
  const result = measure(image, { x0: 1, y0: 0, x1: 3, y1: 1 }, 'brighter', 100, mask);
  assert.equal(result.mask, mask);
  assert.deepEqual([...mask], [0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255]);
  assert.equal(coverageAt(result, 101), 0);
  const overlay = new Uint8ClampedArray(data.length);
  tint(data, mask, overlay);
  assert.deepEqual([...overlay], [255, 255, 255, 255, 36, 178, 151, 255, 10, 20, 30, 0]);
});

test('CSV quotes filenames, flags formula prefixes and records the exact crop and settings', () => {
  const result = measure(pattern, crop, 'brighter', 128);
  const text = csv('=a,"b".png', 'local', result);
  assert.ok(text.endsWith(`"'=a,""b"".png",local,128,96,16,12,64,60,brighter,128,2304,1152,50.000000,1,rgb709_round_v1,alpha_255\r\n`));
});

test('reject invalid regions, settings and buffer lengths', () => {
  for (const patch of [{ x0: -1 }, { y1: 97 }, { x1: 0 }, { y0: 1.5 }]) {
    assert.throws(() => measure(pattern, { ...full, ...patch }, 'brighter', 128), /region/);
  }
  for (const t of [-1, 256, 1.5, NaN]) {
    assert.throws(() => measure(pattern, full, 'brighter', t), /threshold/);
  }
  assert.throws(() => measure(pattern, full, 'light', 128), /polarity/);
  assert.throws(() => measure(pattern, full, 'brighter', 128, new Uint8Array(4)), /mask/);
  assert.throws(() => prepare({ width: 2, height: 2, data: [] }), /RGBA/);
});
