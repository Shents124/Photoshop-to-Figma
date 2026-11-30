// Chuyển kết quả readPsd (ag-psd) thành cây layer gọn để gửi sang sandbox Figma.
// Thuần JS: hàm encode (layer -> PNG bytes) được truyền vào, nên test được bằng Node.

import { convertEffects } from './effects.js';

const round = (n) => Math.round(n * 100) / 100;

/** Bounds theo pixel thực của layer (đã bị Photoshop cắt phần trong suốt). */
export function pixelBounds(layer) {
  const left = layer.left || 0;
  const top = layer.top || 0;
  const right = layer.right || 0;
  const bottom = layer.bottom || 0;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Bounds để đặt component. Với Smart Object dùng transform (4 góc của nội dung gốc,
 * giữ cả phần trong suốt) nên khớp kích thước ảnh gốc; còn lại dùng bounds pixel.
 */
export function layerBounds(layer) {
  const t = layer.placedLayer && layer.placedLayer.transform;
  if (Array.isArray(t) && t.length === 8) {
    const xs = [t[0], t[2], t[4], t[6]];
    const ys = [t[1], t[3], t[5], t[7]];
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const rotated = Math.abs(t[1] - t[3]) > 0.5 || Math.abs(t[0] - t[6]) > 0.5;
    return {
      x: round(x),
      y: round(y),
      width: round(Math.max(...xs) - x),
      height: round(Math.max(...ys) - y),
      smartObject: true,
      rotated,
    };
  }
  return { ...pixelBounds(layer), smartObject: false, rotated: false };
}

function hasPixels(layer) {
  const b = pixelBounds(layer);
  return Boolean(layer.canvas || layer.imageData) && b.width > 0 && b.height > 0;
}

/**
 * @param {import('ag-psd').Psd} psd
 * @param {{ name: string, encode: (source: any) => Promise<any> | any, includePreview?: boolean }} options
 */
export async function psdToTree(psd, { name, encode, includePreview = true }) {
  const warnings = [];
  const counter = { layers: 0 };
  const globalAngle = psd.imageResources && psd.imageResources.globalAngle;

  async function convertList(layers, parentPath) {
    const out = [];
    for (const layer of layers || []) {
      const node = await convert(layer, parentPath);
      if (node) out.push(node);
    }
    return out;
  }

  async function convert(layer, parentPath) {
    const layerName = (layer.name || '').trim() || 'Layer';
    const path = parentPath ? `${parentPath}/${layerName}` : layerName;
    const warn = (message) => warnings.push({ name: path, message });
    const fx = convertEffects(layer.effects, globalAngle);
    if (fx.unsupported.length) {
      warn(`Effect không chuyển được sang Figma: ${fx.unsupported.join(', ')}. Chạy photoshop/export-for-figma.jsx hoặc Flatten All Layer Effects trước`);
    }
    const common = {
      name: layerName,
      path,
      visible: !layer.hidden,
      opacity: layer.opacity == null ? 1 : layer.opacity,
      blendMode: layer.blendMode,
      // Layer gắn nhãn màu đỏ trong Photoshop = layer component.
      marked: layer.layerColor === 'red',
      effects: fx.effects,
      // Còn Layer Style chưa flatten (pixel và khung layer chưa gồm stroke/shadow).
      liveEffects: fx.effects.length > 0 || fx.unsupported.length > 0,
      // Fill Opacity: chỉ làm mờ nội dung layer, không làm mờ effect (khác Opacity).
      fillOpacity: layer.fillOpacity == null ? 1 : layer.fillOpacity,
    };
    const hasMask = (layer.mask && !layer.mask.disabled && (layer.mask.canvas || layer.mask.imageData)) ||
      (layer.vectorMask && !layer.vectorMask.disable && !layer.vectorFill);

    if (layer.children) {
      const children = await convertList(layer.children, path);
      if (!children.length) {
        warn('Group rỗng, bỏ qua');
        return null;
      }
      if (hasMask) warn('Group có mask: mask bị bỏ qua. Chạy export-for-figma.jsx để gộp group thành Smart Object');
      return { kind: 'group', ...common, children };
    }

    if (layer.adjustment) {
      warn('Adjustment layer, bỏ qua (Figma không hỗ trợ)');
      return null;
    }
    if (!hasPixels(layer)) {
      warn('Layer không có pixel, bỏ qua');
      return null;
    }

    if (layer.clipping) warn('Là clipping mask: được chèn như layer thường');
    // Shape layer (có vectorFill) đã lưu sẵn pixel theo vector mask, không cần cảnh báo.
    if (hasMask) warn('Có layer mask / vector mask: mask bị bỏ qua');

    const bounds = layerBounds(layer);
    if (bounds.rotated) warn('Smart Object bị xoay/biến dạng: dùng khung bao, không giữ góc xoay');

    counter.layers++;
    return {
      kind: 'layer',
      ...common,
      // Khung để đặt instance component (Smart Object: kích thước nội dung gốc).
      frame: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
      smartObject: bounds.smartObject,
      // Khung + ảnh pixel để chèn ảnh thường khi không khớp component.
      pixel: pixelBounds(layer),
      png: await encode(layer),
      isText: Boolean(layer.text),
    };
  }

  const children = await convertList(psd.children, '');

  let preview = null;
  if (includePreview && (psd.canvas || psd.imageData)) {
    preview = {
      kind: 'layer',
      name: '_PSD preview',
      path: '_PSD preview',
      visible: false,
      opacity: 1,
      blendMode: 'normal',
      frame: { x: 0, y: 0, width: psd.width, height: psd.height },
      pixel: { x: 0, y: 0, width: psd.width, height: psd.height },
      smartObject: false,
      matchable: false,
      png: await encode(psd),
    };
  }

  return { name, width: psd.width, height: psd.height, children, preview, warnings, layerCount: counter.layers };
}
