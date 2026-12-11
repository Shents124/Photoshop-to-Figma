import { readPsd } from 'ag-psd';
import { psdToTree } from './psd.js';
import { pixelHash, imageThumb } from './hash.js';

const IMAGE_EXT = /\.(png|jpe?g|gif|svg)$/i;
const PSD_EXT = /\.(psd|psb)$/i;
const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const progressEl = $('progress');
const progress = (text) => (progressEl.textContent = text || '');
const actionButtons = [...document.querySelectorAll('button.primary')];

const send = (pluginMessage) => parent.postMessage({ pluginMessage }, '*');
const setBusy = (busy) => actionButtons.forEach((b) => (b.disabled = busy));

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
for (const tab of document.querySelectorAll('.tab')) {
  tab.onclick = () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${tab.dataset.tab}`));
  };
}

$('pickFiles').onclick = () => $('files').click();
$('pickFolder').onclick = () => $('folder').click();
$('pickPsd').onclick = () => $('psd').click();
$('close').onclick = () => send({ type: 'close' });
$('files').onchange = (e) => uploadImages(e.target);
$('folder').onchange = (e) => uploadImages(e.target);
$('psd').onchange = (e) => importPsds(e.target);
$('exportUnity').onclick = () => exportUnity();
$('autoShare').onchange = () => ($('sameFile').disabled = !$('autoShare').checked);

// ---------------------------------------------------------------------------
// Chờ kết quả từ code.js
// ---------------------------------------------------------------------------
let pending = null;
function waitForDone() {
  return new Promise((resolve, reject) => (pending = { resolve, reject }));
}

onmessage = (event) => {
  const msg = event.data && event.data.pluginMessage;
  if (!msg) return;
  if (msg.type === 'progress') {
    progress(`Đang xử lý ${Math.min(msg.done + 1, msg.total)}/${msg.total}: ${msg.name}`);
  } else if (msg.type === 'selection') {
    const picked = msg.count
      ? `Đã chọn ${msg.count}: ${msg.names.join(', ')}${msg.count > msg.names.length ? '…' : ''}`
      : 'Chưa chọn gì';
    // Xuất Unity: phần đang chọn sẽ thành prefab / sprite dùng chung nào
    const units = msg.unitCount
      ? `\nSẽ xuất: ${msg.units.join(' · ')}${msg.unitCount > msg.units.length ? ` … (${msg.unitCount})` : ''}`
      : msg.count
        ? '\nKhông có gì để xuất sang Unity (chọn frame màn hình / thư mục / Common)'
        : '';
    $('selection').textContent = picked + units;
  } else if (msg.type === 'done' && pending) {
    pending.resolve(msg);
    pending = null;
  } else if (msg.type === 'fatal' && pending) {
    pending.reject(new Error(msg.message));
    pending = null;
  }
};

// ---------------------------------------------------------------------------
// Hiển thị kết quả
// ---------------------------------------------------------------------------
function line(text, cls) {
  const div = document.createElement('div');
  if (cls) div.className = cls;
  div.textContent = text;
  statusEl.append(div);
}

function renderUpload(r) {
  line(`${r.created} tạo mới, ${r.updated} cập nhật, ${r.errors.length} lỗi`, r.errors.length ? 'warn' : 'ok');
  if (r.sections && r.sections.length) {
    line('Section:', 'title');
    for (const s of r.sections) line(`▢ ${s.name} (${s.count})${s.created ? ' mới' : ''}`);
  }
  for (const e of r.errors) line(`✗ ${e.name}: ${e.message}`, 'err');
}

function renderPsd(r) {
  line(
    `${r.path || r.name}: ${r.instances} instance, ${r.sharedUses} dùng chung, ${r.texts} text, ${r.images} ảnh, ${r.groups} group, ${r.errors.length} lỗi`,
    r.errors.length ? 'warn' : 'ok',
  );
  if (r.replaced) line(`↻ Thay frame cũ${r.carried ? `, giữ constraints ${r.carried} layer` : ''}`);
  if (r.matches.length) {
    line('Dùng component:', 'title');
    for (const m of r.matches) line(`◇ ${m.layer} → ${m.component}${m.how === 'tail' ? ' (khớp phần cuối)' : ''}`);
  }
  if (r.shared && r.shared.length) {
    line(`Component dùng chung (${r.common || 'Common'}):`, 'title');
    for (const s of r.shared) {
      const extra = [s.created ? 'mới' : '', `${s.uses} layer`, s.promoted ? `đổi ${s.promoted} ảnh cũ thành instance` : '']
        .filter(Boolean)
        .join(', ');
      line(`◆ ${s.name} (${extra})`);
    }
  }
  if (r.warnings.length) {
    line('Cảnh báo:', 'title');
    for (const w of r.warnings) line(`⚠ ${w.name}: ${w.message}`, 'warn');
  }
  for (const e of r.errors) line(`✗ ${e.name}: ${e.message}`, 'err');
}

// ---------------------------------------------------------------------------
// Luồng 1: ảnh -> component
// ---------------------------------------------------------------------------
function makeKey(file) {
  // "TestFigma/sub/avatar_0.png" -> "sub/avatar_0" (bỏ thư mục gốc đã chọn + đuôi file)
  const parts = (file.webkitRelativePath || file.name).split('/');
  if (file.webkitRelativePath && parts.length > 1) parts.shift();
  const path = parts.join('/').replace(/\.[^/.]+$/, '');
  const prefix = $('prefix').value.trim().replace(/^\/+|\/+$/g, '');
  return prefix ? `${prefix}/${path}` : path;
}

const byPath = (a, b) =>
  (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, undefined, { numeric: true });

async function uploadImages(input) {
  const picked = [...input.files].filter((f) => IMAGE_EXT.test(f.name)).sort(byPath);
  input.value = '';
  if (!picked.length) {
    statusEl.textContent = 'Không tìm thấy file ảnh nào.';
    return;
  }
  setBusy(true);
  statusEl.textContent = '';
  try {
    progress(`Đang đọc ${picked.length} file…`);
    const files = await Promise.all(
      picked.map(async (f) => {
        const key = makeKey(f);
        return /\.svg$/i.test(f.name)
          ? { key, svg: await f.text() }
          : { key, bytes: new Uint8Array(await f.arrayBuffer()) };
      }),
    );
    const done = waitForDone();
    send({ type: 'upload', files });
    renderUpload(await done);
  } catch (err) {
    line(`✗ ${err.message || err}`, 'err');
  } finally {
    progress('');
    setBusy(false);
  }
}

// ---------------------------------------------------------------------------
// Luồng 2: PSD -> Figma
// ---------------------------------------------------------------------------
const encodeCanvas = document.createElement('canvas');

/** Pixel 8/16/32-bit của ag-psd -> Uint8ClampedArray RGBA 8-bit */
function to8Bit(pixels) {
  if (pixels instanceof Uint8ClampedArray) return pixels;
  if (pixels instanceof Uint8Array) return new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.length);
  const out = new Uint8ClampedArray(pixels.length);
  const scale = pixels instanceof Uint16Array ? 1 / 257 : 255; // 16-bit: 0..65535, 32-bit: 0..1
  for (let i = 0; i < pixels.length; i++) out[i] = pixels[i] * scale;
  return out;
}

/** imageData của ag-psd (RGBA, không premultiply) -> PNG bytes */
function encodePng(source) {
  const data = source.imageData;
  if (!data || !data.width || !data.height) return null;
  encodeCanvas.width = data.width;
  encodeCanvas.height = data.height;
  const ctx = encodeCanvas.getContext('2d');
  ctx.putImageData(new ImageData(to8Bit(data.data), data.width, data.height), 0, 0);
  return new Promise((resolve, reject) =>
    encodeCanvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error('Không encode được PNG'));
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, 'image/png'),
  );
}

/** Hash pixel của layer (RGBA 8-bit) để tìm layer giống hệt giữa các file. */
function hashLayer(layer) {
  const data = layer.imageData;
  if (!data || !data.width || !data.height) return null;
  return pixelHash(to8Bit(data.data), data.width, data.height);
}

/** Ảnh thu nhỏ của layer để so layer cùng tên mà khác kích thước. */
function thumbLayer(layer) {
  const data = layer.imageData;
  if (!data || !data.width || !data.height) return null;
  return imageThumb(to8Bit(data.data), data.width, data.height);
}

async function importPsds(input) {
  const picked = [...input.files].filter((f) => PSD_EXT.test(f.name)).sort(byPath);
  input.value = '';
  if (!picked.length) {
    statusEl.textContent = 'Không tìm thấy file PSD nào.';
    return;
  }
  setBusy(true);
  statusEl.textContent = '';
  for (const file of picked) {
    const name = file.name.replace(/\.[^/.]+$/, '');
    try {
      progress(`Đang đọc ${file.name}…`);
      // Nhường 1 frame để UI kịp vẽ dòng trạng thái trước khi readPsd chạy đồng bộ.
      await new Promise((r) => setTimeout(r, 16));
      const psd = readPsd(await file.arrayBuffer(), {
        skipThumbnail: true,
        skipLinkedFilesData: true,
        useImageData: true,
      });
      progress(`Đang xuất ảnh layer của ${file.name}…`);
      const doc = await psdToTree(psd, { name, encode: encodePng, hash: hashLayer, thumb: thumbLayer });
      const done = waitForDone();
      const options = {
        autoShare: $('autoShare').checked,
        sameFile: $('sameFile').checked,
        textAsText: $('textAsText').checked,
      };
      send({ type: 'psd', doc, options });
      renderPsd(await done);
    } catch (err) {
      line(`✗ ${file.name}: ${err.message || err}`, 'err');
    }
  }
  progress('');
  setBusy(false);
}

// ---------------------------------------------------------------------------
// Luồng 3: Figma -> Unity
// ---------------------------------------------------------------------------
function download(fileName, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function renderUnity(r) {
  const mb = (r.json.length / 1048576).toFixed(1);
  const mode = { tmp: 'TextMeshPro', legacy: 'Legacy Text', image: 'ảnh' }[r.textMode];
  line(
    `Đã xuất ${r.fileName} (${mb} MB): ${r.prefabCount} prefab, ${r.spriteCount} sprite, ${r.textCount} text (${mode})`,
    r.warnings.length ? 'warn' : 'ok',
  );
  if (r.sliceCount) line(`${r.sliceCount} component 9-slice → sprite có border, Image Sliced`);
  line('Prefab:', 'title');
  for (const p of r.prefabs) line(p);
  if (r.warnings.length) {
    line('Cảnh báo:', 'title');
    for (const w of r.warnings) line(`⚠ ${w.node}: ${w.message}`, 'warn');
  }
}

async function exportUnity() {
  setBusy(true);
  statusEl.textContent = '';
  try {
    progress('Đang xuất…');
    const done = waitForDone();
    const textMode = document.querySelector('input[name=textMode]:checked').value;
    send({ type: 'unity', options: { textMode } });
    const result = await done;
    download(result.fileName, result.json);
    renderUnity(result);
  } catch (err) {
    line(`✗ ${err.message || err}`, 'err');
  } finally {
    progress('');
    setBusy(false);
  }
}
