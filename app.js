(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const context = id => $(id).getContext('2d');
  const planes = all('.plane');
  const fields = ['x', 'y', 'width', 'height'].map($);
  const format = value => value.toLocaleString('en-US');
  const percent = value => value === null ? 'N/A' : value.toFixed(2) + '%';
  const clamp = (value, low, high) => Math.min(high, Math.max(low, Math.round(value)));
  let image, original, mask, overlay, result, region;
  let polarity, threshold, imageId, source, selected, lastFile;
  let drag, expanded, inspected, loadId = 0;

  function notify(message = '') {
    $('notice').textContent = message;
    $('notice').hidden = !message;
  }

  // Decode one frame with the browser's standard orientation and color management.
  async function readFile(file) {
    const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    const png = [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => signature[i] === b);
    const jpeg = signature[0] === 255 && signature[1] === 216 && signature[2] === 255;
    if (!png && !jpeg) throw new Error('Select a PNG or JPEG image.');
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      const { width, height } = bitmap;
      if (width > 8192 || height > 8192 || width * height > 16777216) {
        throw new RangeError('This image is too large. Use up to 16,777,216 pixels and 8,192 per side.');
      }
      const scratch = document.createElement('canvas');
      scratch.width = width;
      scratch.height = height;
      const ctx = scratch.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      const { data } = ctx.getImageData(0, 0, width, height);
      scratch.width = 0;
      return { width, height, data, id: file.name };
    } catch (error) {
      if (error instanceof RangeError) throw error;
      throw new Error('Unable to read this image. Try another PNG or JPEG.');
    } finally {
      bitmap?.close();
    }
  }

  async function load(key, file = lastFile) {
    const ticket = ++loadId;
    notify();
    let input;
    try {
      input = key === 'local' ? await readFile(file) : Samples[key]();
    } catch (error) {
      if (ticket !== loadId) return;
      $('sample').value = selected;
      notify(error.message + ' The previous image is still shown.');
      return;
    }
    if (ticket !== loadId) return;
    if (expanded) closeDetail();
    drag = null;
    image = Myco.prepare(input);
    const { width, height } = image;
    imageId = input.id;
    selected = key;
    source = key === 'local' ? 'local' : 'synthetic';
    if (key === 'local') {
      lastFile = file;
      const option = $('local-option') || new Option('', 'local');
      option.id = 'local-option';
      option.textContent = file.name + ' (local)';
      $('sample').append(option);
    }
    $('sample').value = key;
    $('sample').title = imageId;
    $('kind').textContent = key === 'local' ? 'Local file' : 'Synthetic';
    $('dimensions').textContent = width + ' × ' + height + ' px';

    // CSS alone sizes the previews. Canvas backing stores always match the input.
    const aspect = width / height;
    const frame = Math.min(1.9, Math.max(1.15, aspect));
    const style = document.documentElement.style;
    style.setProperty('--frame-aspect', frame);
    style.setProperty('--plane-w', Math.min(100, 100 * aspect / frame) + '%');
    style.setProperty('--plane-h', Math.min(100, 100 * frame / aspect) + '%');
    for (const plane of planes) {
      const canvas = plane.querySelector('canvas');
      canvas.width = width;
      canvas.height = height;
      plane.classList.toggle('pixelated', width <= 256 && height <= 256);
    }
    original = new ImageData(input.data, width, height);
    context('original').putImageData(original, 0, 0);
    mask = new ImageData(width, height);
    overlay = new ImageData(width, height);
    region = Myco.fullRegion(width, height);
    polarity = 'brighter';
    threshold = 128;
    clearProbe();
    render();
  }

  $('open').onclick = () => $('file').click();
  $('file').onchange = event => {
    const file = event.target.files[0];
    if (file) load('local', file);
    event.target.value = '';
  };
  $('sample').onchange = event => load(event.target.value);
  window.ondragover = event => {
    event.preventDefault();
    if (!document.querySelector('dialog[open]')) document.body.classList.add('drag');
  };
  window.ondragleave = event => {
    if (!event.relatedTarget) document.body.classList.remove('drag');
  };
  window.ondrop = event => {
    event.preventDefault();
    document.body.classList.remove('drag');
    if (document.querySelector('dialog[open]')) return;
    const files = event.dataTransfer.files;
    if (files.length === 1) load('local', files[0]);
    else notify('Drop one PNG or JPEG at a time.');
  };

  function showRegion({ x0, y0, x1, y1 }) {
    const { width, height } = image;
    const values = [x0, y0, x1 - x0, y1 - y0];
    const maxima = [width - 1, height - 1, width - x0, height - y0];
    fields.forEach((field, i) => {
      field.value = values[i];
      field.max = maxima[i];
    });
    for (const plane of planes) {
      const box = plane.querySelector('.box');
      box.hidden = x0 === 0 && y0 === 0 && x1 === width && y1 === height;
      box.style.left = 100 * x0 / width + '%';
      box.style.top = 100 * y0 / height + '%';
      box.style.width = 100 * (x1 - x0) / width + '%';
      box.style.height = 100 * (y1 - y0) / height + '%';
    }
  }

  function histogram() {
    const ctx = context('histogram');
    const bins = result.histogram;
    const top = Math.sqrt(Math.max(1, ...bins));
    ctx.clearRect(0, 0, 768, 96);
    for (let i = 0; i < 256; ++i) {
      const h = Math.ceil(94 * Math.sqrt(bins[i]) / top);
      ctx.fillStyle = (i >= threshold) === (polarity === 'brighter') ? '#43ac90' : '#b5c4be';
      ctx.fillRect(3 * i, 96 - h, 3, h);
    }
    ctx.fillStyle = '#00634f';
    ctx.fillRect(Math.round(threshold * 764 / 255), 0, 4, 96);
  }

  function render(editingThreshold = false) {
    result = Myco.measure(image, region, polarity, threshold, mask.data);
    Myco.tint(original.data, mask.data, overlay.data);
    context('mask').putImageData(mask, 0, 0);
    context('overlay').putImageData(overlay, 0, 0);
    showRegion(region);
    $('threshold').value = threshold;
    if (!editingThreshold) $('threshold-value').value = threshold;
    $('brighter').setAttribute('aria-pressed', polarity === 'brighter');
    $('darker').setAttribute('aria-pressed', polarity === 'darker');
    $('comparison').textContent = polarity === 'brighter' ? '≥' : '<';
    $('foreground-count').textContent = format(result.foreground);
    $('valid-count').textContent = format(result.valid);
    $('coverage').textContent = percent(result.coverage);
    if (inspected) updateReadout(...inspected);
    histogram();
    const low = Math.max(0, threshold - 10), high = Math.min(255, threshold + 10);
    $('sweep').textContent = result.valid
      ? [low, high].map(t => 'At ' + t + ' → ' + percent(Myco.coverageAt(result, t))).join('   ·   ')
      : 'No fully opaque pixels in this region.';
    $('effect').textContent = !result.valid ? 'Select a different region.' : polarity === 'brighter'
      ? 'Raising the threshold excludes fainter pixels.'
      : 'Raising the threshold includes lighter pixels.';
  }

  for (const field of fields) {
    field.onchange = () => {
      if (field.value === '') return showRegion(region);
      const [x, y, w, h] = fields.map(el => clamp(el.valueAsNumber, Number(el.min), Number(el.max)));
      region = Myco.bounds(x, y, x + w, y + h, image.width, image.height);
      render();
    };
    field.onkeydown = event => { if (event.key === 'Enter') field.blur(); };
  }
  $('reset-region').onclick = () => {
    region = Myco.fullRegion(image.width, image.height);
    render();
  };
  for (const mode of ['brighter', 'darker']) {
    $(mode).onclick = () => { polarity = mode; render(); };
  }
  $('threshold').oninput = event => {
    threshold = event.target.valueAsNumber;
    render();
  };
  $('threshold-value').oninput = event => {
    const input = event.target;
    if (!input.validity.valid) return;
    threshold = input.valueAsNumber;
    render(true);
  };
  $('threshold-value').onchange = event => {
    const n = event.target.valueAsNumber;
    if (Number.isFinite(n)) threshold = clamp(n, 0, 255);
    render();
  };
  $('threshold-value').onkeydown = event => { if (event.key === 'Enter') event.target.blur(); };

  function point(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    return [(event.clientX - rect.left) * image.width / rect.width,
            (event.clientY - rect.top) * image.height / rect.height];
  }

  function clearProbe() {
    inspected = null;
    $('readout').textContent = 'X  ·    Y  ·    Intensity  ·';
    $('detail-readout').textContent = '';
    for (const probe of all('.probe')) probe.hidden = true;
  }

  function updateReadout(x, y) {
    const i = y * image.width + x;
    const outside = x < region.x0 || x >= region.x1 || y < region.y0 || y >= region.y1;
    const value = image.levels[i] === 256 ? 'Excluded alpha' :
      'Intensity ' + image.levels[i] + '   ' + (outside ? 'Outside' : result.mask[4 * i] ? 'Foreground' : 'Background');
    $('readout').textContent = $('detail-readout').textContent = 'X ' + x + '   Y ' + y + '   ' + value;
  }

  function inspect(event) {
    const [u, v] = point(event);
    const { width, height } = image;
    if (u < 0 || v < 0 || u >= width || v >= height) return clearProbe();
    const x = Math.floor(u), y = Math.floor(v);
    inspected = [x, y];
    updateReadout(x, y);
    for (const plane of planes) {
      const probe = plane.querySelector('.probe');
      probe.hidden = plane === event.currentTarget;
      probe.style.left = 100 * (x + 0.5) / width + '%';
      probe.style.top = 100 * (y + 0.5) / height + '%';
    }
  }

  function moveRegion(event, commit) {
    if (!drag || drag.id !== event.pointerId) return;
    const next = Myco.bounds(...drag.start, ...point(event), image.width, image.height);
    const area = next.x1 > next.x0 && next.y1 > next.y0;
    if (!commit) return showRegion(area ? next : region);
    drag = null;
    if (area) region = next;
    render();
    if (event.pointerType === 'mouse') inspect(event);
    else clearProbe();
  }

  for (const plane of planes) {
    for (const name of ['box', 'probe']) {
      const mark = document.createElement('span');
      mark.className = name;
      mark.hidden = true;
      plane.append(mark);
    }
    plane.onpointerdown = event => {
      if (event.button !== 0 || drag || !event.isPrimary) return;
      if (event.pointerType === 'touch' && $('detail-stage').classList.contains('native')) return;
      plane.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, start: point(event) };
      clearProbe();
    };
    plane.onpointermove = event => drag ? moveRegion(event, false) : inspect(event);
    plane.onpointerup = event => moveRegion(event, true);
    plane.onpointerleave = clearProbe;
    plane.onlostpointercapture = event => {
      if (drag?.id === event.pointerId) { drag = null; showRegion(region); }
    };
  }

  // Move the existing canvas into a dialog. Never resample the image for zoom.
  const detail = $('detail-stage');
  function fitDetail() {
    if (!expanded) return;
    const native = detail.classList.contains('native');
    const factor = native ? 1 : Math.min(detail.clientWidth / image.width, detail.clientHeight / image.height);
    expanded.plane.style.width = image.width * factor + 'px';
    expanded.plane.style.height = image.height * factor + 'px';
    $('zoom').textContent = native ? 'Fit view' : 'View 1:1';
  }
  function closeDetail() {
    if (!expanded) return;
    drag = null;
    const { stage, plane } = expanded;
    expanded = null;
    stage.append(plane);
    plane.style.removeProperty('width');
    plane.style.removeProperty('height');
    detail.classList.remove('native');
    $('enlarged').close();
    showRegion(region);
    clearProbe();
  }
  all('.expand').forEach(button => {
    button.onclick = () => {
      const card = button.closest('article');
      const plane = card.querySelector('.plane');
      expanded = { stage: plane.parentElement, plane };
      $('detail-title').textContent = card.querySelector('h2').textContent;
      detail.append(plane);
      $('enlarged').showModal();
      fitDetail();
    };
  });
  $('zoom').onclick = () => { detail.classList.toggle('native'); fitDetail(); };
  $('enlarged').onclose = closeDetail;
  window.addEventListener('resize', fitDetail);
  $('guide-button').onclick = () => $('guide').showModal();
  for (const close of all('.close')) close.onclick = () => close.closest('dialog').close();

  function filename() {
    const { x0, y0, x1, y1 } = region;
    const stem = imageId.replace(/\.[^.]*$/, '').replace(/[^\w.-]+/g, '_').slice(0, 72);
    return [stem || 'mycoVision', polarity, threshold, x0, y0, x1, y1].join('_');
  }

  function download(blob, name) {
    if (!blob) return notify('The browser could not encode this file.');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  $('download-mask').onclick = () => {
    const name = filename() + '_mask.png';
    $('mask').toBlob(blob => download(blob, name), 'image/png');
  };
  $('download-csv').onclick = () => {
    const text = Myco.csv(imageId, source, result);
    download(new Blob([text], { type: 'text/csv;charset=utf-8' }), filename() + '.csv');
  };

  load('filaments');
})();
