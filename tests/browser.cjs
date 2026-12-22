// Optional end-to-end checks. Run with Node, Playwright and Chromium installed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function check(page) {
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:/i, route => {
    errors.push('Unexpected request to ' + route.request().url());
    return route.abort();
  });

  async function metrics(foreground, valid, pct) {
    await page.waitForFunction(([fg, n, percent]) => {
      const value = id => document.getElementById(id).textContent.replace(/[,%\s]/g, '');
      const coverage = value('coverage');
      return value('foreground-count') === String(fg) && value('valid-count') === String(n) &&
        (n ? coverage !== '' && Number(coverage) === percent : coverage === 'N/A');
    }, [foreground, valid, pct]);
  }

  async function download(id) {
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download-' + id)]);
    return fs.readFileSync(await file.path());
  }

  async function csv() {
    const data = (await download('csv')).toString('utf8').trimStart().replace(/[\r\n]+$/, '');
    const rows = data.split(/\r?\n/).map(line => Array.from(
      line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g), m => m[1].replace(/^"|"$/g, '').replace(/""/g, '"')
    ));
    assert.equal(rows.length, 2);
    assert.equal(rows[0].length, rows[1].length);
    return Object.fromEntries(rows[0].map((field, i) => [field, rows[1][i]]));
  }

  async function upload(name, type, filledWidth) {
    const url = await page.evaluate(([mime, width]) => {
      const image = document.createElement('canvas');
      image.width = image.height = 16;
      const c = image.getContext('2d');
      c.fillRect(0, 0, width, 16);
      c.fillStyle = 'white';
      c.fillRect(0, 0, width / 2, 16);
      if (width === 8) {
        // Columns 8 to 11 are translucent. The final four columns are fully transparent.
        c.globalAlpha = 254 / 255;
        c.fillRect(8, 0, 4, 16);
      }
      return image.toDataURL(mime);
    }, [type, filledWidth]);
    const buffer = Buffer.from(url.split(',')[1], 'base64');
    await page.setInputFiles('#file', { name, mimeType: type, buffer });
  }

  await page.goto(pathToFileURL(path.join(__dirname, '..', 'index.html')).href);
  const sweep = await page.innerText('#sweep');
  for (const t of [118, 138]) {
    await page.fill('#threshold-value', String(t));
    assert.ok(sweep.includes(await page.innerText('#coverage')));
  }
  await page.selectOption('#sample', 'rectangle');
  await metrics(3072, 12288, 25);
  const sizes = await page.evaluate(() => ['original', 'mask', 'overlay'].map(id => {
    const canvas = document.getElementById(id);
    return [canvas.width, canvas.height, canvas.clientWidth, canvas.clientHeight];
  }));
  for (const [width, height, w, h] of sizes) {
    assert.deepEqual([width, height], [128, 96]);
    assert.ok(Math.abs(sizes[0][2] - w) <= 1 && Math.abs(sizes[0][3] - h) <= 1, 'Mismatched preview sizes');
  }
  const input = page.locator('#threshold-value');
  await input.fill('');
  await input.pressSequentially('0.8');
  await input.blur();
  assert.equal(await input.inputValue(), '1');
  await input.fill('224');
  await page.hover('#original');
  assert.match(await page.innerText('#readout'), /224\s+Foreground/);
  await page.keyboard.press('ArrowUp');
  await metrics(0, 12288, 0);
  assert.match(await page.innerText('#readout'), /224\s+Background/);
  for (const [threshold, count] of [[225, 0], [224, 3072], [128, 3072]]) {
    await page.fill('#threshold-value', String(threshold));
    await page.locator('#threshold-value').blur();
    await metrics(count, 12288, count ? 25 : 0);
  }
  await page.click('#darker');
  await metrics(9216, 12288, 75);
  await page.click('#brighter');
  await metrics(3072, 12288, 25);

  // Select [16,64) x [12,60). The overlap is [32,64) x [24,60).
  const original = page.locator('#original');
  await original.scrollIntoViewIfNeeded();
  const box = await original.boundingBox();
  const point = (x, y) => page.mouse.move(box.x + x * box.width / 128, box.y + y * box.height / 96);
  await point(16, 12);
  await page.mouse.down();
  await point(64, 60);
  await page.mouse.up();
  await metrics(1152, 2304, 50);
  const before = await csv();
  assert.equal(before.image_id, 'rectangle.png');
  assert.equal(before.source, 'synthetic');
  assert.equal(before.polarity, 'brighter');
  for (const [key, value] of Object.entries({
    image_width_px: 128, image_height_px: 96, x0_px: 16, y0_px: 12, x1_px: 64, y1_px: 60,
    threshold: 128, valid_px: 2304, foreground_px: 1152, coverage_pct: 50
  })) assert.equal(Number(before[key]), value, key);

  for (const button of await page.locator('.expand').all()) {
    await button.click();
    await page.click('#zoom');
    const native = await page.locator('#detail-stage canvas').boundingBox();
    assert.deepEqual([native.width, native.height], [128, 96]);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelectorAll('.views canvas').length === 3);
    await metrics(1152, 2304, 50);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForFunction(w => Math.abs(document.querySelector('#original').getBoundingClientRect().width - w) > 1, box.width);
  await metrics(1152, 2304, 50);
  assert.deepEqual(await csv(), before);

  // Decode the actual download. Check every pixel against both the geometry and the preview.
  const png = await download('mask');
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
    if (bitmap.width !== 128 || bitmap.height !== 96) throw Error('Mask dimensions changed');
    const out = document.createElement('canvas');
    out.width = 128;
    out.height = 96;
    out.getContext('2d').drawImage(bitmap, 0, 0);
    const pixels = canvas => canvas.getContext('2d').getImageData(0, 0, 128, 96).data;
    const saved = pixels(out), shown = pixels(document.querySelector('#mask'));
    for (let y = 0; y < 96; y++) for (let x = 0; x < 128; x++) {
      const i = 4 * (128 * y + x);
      const expected = x >= 32 && x < 64 && y >= 24 && y < 60 ? 255 : 0;
      for (let c = 0; c < 4; c++) {
        if (saved[i + c] !== shown[i + c] || saved[i + c] !== (c === 3 ? 255 : expected))
          throw Error('Mask mismatch at ' + x + ',' + y);
      }
    }
    bitmap.close();
  }, [...png]);
  await page.click('#reset-region');
  await metrics(3072, 12288, 25);
  await page.setInputFiles('#file', path.join(__dirname, '..', 'samples', 'rectangle.png'));
  await page.waitForFunction(() => document.querySelector('#sample').value === 'local');
  await metrics(3072, 12288, 25);
  await page.setInputFiles('#file', { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('bad') });
  await page.waitForSelector('#notice');
  await metrics(3072, 12288, 25);
  await upload('split.jpg', 'image/jpeg', 16);
  await metrics(128, 256, 50);
  await upload('split, alpha.png', 'image/png', 8);
  await metrics(64, 128, 50);
  assert.equal((await csv()).image_id, 'split, alpha.png');
  await upload('empty.png', 'image/png', 0);
  await metrics(0, 0);
  assert.equal((await csv()).coverage_pct, '');
  assert.deepEqual(errors, []);
  console.log('PASS: file://, threshold sweep, hover, polarity, ROI, 1:1, resize, CSV, PNG mask, reset, invalid file, JPEG, alpha, no HTTP(S)');
}

(async () => {
  const executablePath = process.env.CHROMIUM_PATH || undefined;
  const browser = await chromium.launch({ executablePath });
  try {
    console.log('Chromium', browser.version());
    await check(await browser.newPage({ viewport: { width: 1440, height: 960 } }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
