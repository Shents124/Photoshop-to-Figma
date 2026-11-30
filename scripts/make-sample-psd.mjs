// Tạo samples/sample.psd từ avatar_0.png, avatar_1.png để test luồng PSD -> Figma.
//   Background      : nền màu (không khớp component -> ảnh)
//   Avatars row/    : group
//     avatar_0      : kích thước gốc, nhãn đỏ -> instance Avatars/avatar_0
//     avatar_1      : phóng ×2              -> instance Avatars/avatar_1 (rescale ×2)
//     Unknown       : ô vuông đỏ + drop shadow -> ảnh + shadow của Figma
//   Hidden note     : layer ẩn              -> ảnh, visible = false
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { PNG } from 'pngjs';
import { writePsd } from 'ag-psd';

const W = 820;
const H = 460;

function loadPng(path) {
  const png = PNG.sync.read(readFileSync(path));
  return { width: png.width, height: png.height, data: new Uint8ClampedArray(png.data) };
}

function scaleNearest(img, factor) {
  const width = Math.round(img.width * factor);
  const height = Math.round(img.height * factor);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x / factor));
      const sy = Math.min(img.height - 1, Math.floor(y / factor));
      data.set(img.data.subarray((sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

function solid(width, height, [r, g, b, a = 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([r, g, b, a], i);
  return { width, height, data };
}

const layer = (name, img, left, top, extra = {}) => ({
  name,
  left,
  top,
  right: left + img.width,
  bottom: top + img.height,
  imageData: img,
  ...extra,
});

// Thư mục chứa ảnh component, mặc định "Component" (vd: node scripts/make-sample-psd.mjs Component)
const srcDir = process.argv[2] || 'Component';
const avatar0 = loadPng(`${srcDir}/avatar_0.png`);
const avatar1x2 = scaleNearest(loadPng(`${srcDir}/avatar_1.png`), 2);

const background = layer('Background', solid(W, H, [236, 240, 247]), 0, 0);
// avatar_0: nhãn đỏ (layer component), đã flatten effect -> instance đúng kích thước ảnh component
const a0 = layer('avatar_0', avatar0, 40, 40, { layerColor: 'red' });
const a1 = layer('avatar_1', avatar1x2, 260, 40);
// Unknown: ảnh thường còn Drop Shadow chưa flatten -> plugin chuyển thành effect của Figma
const unknown = layer('Unknown', solid(100, 100, [230, 60, 60]), 680, 40, {
  effects: {
    dropShadow: [{
      enabled: true,
      color: { r: 0, g: 0, b: 0 },
      opacity: 0.5,
      angle: 90,
      useGlobalLight: false,
      distance: { units: 'Pixels', value: 8 },
      size: { units: 'Pixels', value: 16 },
      choke: { units: 'Pixels', value: 0 },
      blendMode: 'multiply',
    }],
  },
});
const hidden = layer('Hidden note', solid(200, 60, [255, 170, 0]), 40, 380, { hidden: true });

// Ảnh tổng hợp (composite) để Figma có layer "_PSD preview".
const composite = new Uint8ClampedArray(W * H * 4);
for (const l of [background, a0, a1, unknown]) {
  const { width, height, data } = l.imageData;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      const d = ((l.top + y) * W + (l.left + x)) * 4;
      const alpha = data[s + 3] / 255;
      for (let c = 0; c < 3; c++) composite[d + c] = data[s + c] * alpha + composite[d + c] * (1 - alpha);
      composite[d + 3] = Math.max(composite[d + 3], data[s + 3]);
    }
  }
}

const psd = {
  width: W,
  height: H,
  imageData: { width: W, height: H, data: composite },
  children: [
    background,
    { name: 'Avatars row', opened: true, children: [a0, a1, unknown] },
    hidden,
  ],
};

mkdirSync('samples', { recursive: true });
writeFileSync('samples/sample.psd', new Uint8Array(writePsd(psd, { generateThumbnail: false })));
console.log('Đã tạo samples/sample.psd');
