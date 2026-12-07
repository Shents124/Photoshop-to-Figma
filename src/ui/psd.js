// Chuyển kết quả readPsd (ag-psd) thành cây layer gọn để gửi sang sandbox Figma.
// Thuần JS: hàm encode (layer -> PNG bytes) được truyền vào, nên test được bằng Node.

import { convertEffects } from './effects.js';
import { psdText, textEffects } from './text.js';
import { snakePath, isDefaultName, isAutoTextName, isDemoName } from '../common/naming.js';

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
 * @param {{
 *   name: string,
 *   encode: (source: any) => Promise<any> | any,
 *   hash?: (layer: any) => string | null,
 *   thumb?: (layer: any) => string | null,
 *   includePreview?: boolean,
 * }} options
 *   hash: hash nội dung pixel của layer (bỏ qua text layer).
 *   thumb: ảnh thu nhỏ để so layer cùng tên trông giống nhau dù khác kích thước (bỏ qua text layer).
 */
export async function psdToTree(psd, { name, encode, hash, thumb, includePreview = true }) {
  const warnings = [];
  const counter = { layers: 0 };
  const renamed = []; // [tên gốc, tên snake_case]
  const globalAngle = psd.imageResources && psd.imageResources.globalAngle;

  async function convertList(layers, parentPath, parentDemo = false) {
    const out = [];
    for (const layer of layers || []) {
      const node = await convert(layer, parentPath, parentDemo);
      if (node) out.push(node);
    }
    return out;
  }

  async function convert(layer, parentPath, parentDemo = false) {
    // Quy tắc tên: snake_case. Tên mặc định của Photoshop -> báo cần đặt lại; tên khác -> tự đổi sang snake_case.
    const originalName = (layer.name || '').trim();
    const layerName = snakePath(originalName) || 'layer';
    const path = parentPath ? `${parentPath}/${layerName}` : layerName;
    const warn = (message) => warnings.push({ name: path, message });
    if (!snakePath(originalName) || isDefaultName(originalName)) {
      warn(`Tên mặc định "${originalName}": cần đặt lại tên (snake_case, vd btn_close)`);
    } else if (layer.text && isAutoTextName(originalName, layer.text.text)) {
      warn('Text layer đang lấy nội dung chữ làm tên: nên đặt tên riêng (vd txt_title)');
    }
    if (layerName !== originalName) renamed.push([originalName, layerName]);
    // Layer demo_* (hoặc nằm trong group demo_*): vẫn dựng trong Figma, không gộp component dùng chung, không xuất Unity.
    const demo = parentDemo || isDemoName(layerName);
    const fx = convertEffects(layer.effects, globalAngle);

    // Text layer -> dữ liệu chữ (Figma dựng TEXT thật). Không đọc được thì chèn ảnh như layer thường.
    let text = null;
    if (layer.text && !layer.children) {
      const tfx = textEffects(layer.effects);
      const result = psdText(layer, tfx);
      if (result.text) {
        text = { ...result.text, stroke: tfx.stroke };
        result.warnings.forEach(warn);
        fx.unsupported = fx.unsupported.filter((label) => !tfx.handled.includes(label));
      } else {
        warn(`${result.reason}: text chèn dạng ảnh`);
      }
    }

    if (fx.unsupported.length) {
      warn(`Effect không chuyển được sang Figma: ${fx.unsupported.join(', ')}. Chạy photoshop/export-for-figma.jsx hoặc Flatten All Layer Effects trước`);
    }
    const common = {
      name: layerName,
      path,
      demo,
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
      const children = await convertList(layer.children, path, demo);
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
    const isText = Boolean(layer.text);
    return {
      kind: 'layer',
      ...common,
      // Khung để đặt instance component (Smart Object: kích thước nội dung gốc).
      frame: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
      smartObject: bounds.smartObject,
      // Khung + ảnh pixel để chèn ảnh thường khi không khớp component.
      pixel: pixelBounds(layer),
      png: await encode(layer),
      // Text không gộp thành component dùng chung (là chữ thật, hoặc ảnh chữ dễ trùng nhầm).
      hash: hash && !isText ? hash(layer) : null,
      thumb: thumb && !isText ? thumb(layer) : null,
      isText,
      text,
    };
  }

  const children = await convertList(psd.children, '');
  if (renamed.length) {
    const [from, to] = renamed[0];
    warnings.unshift({ name: 'Tên layer', message: `${renamed.length} tên layer đổi sang snake_case (vd "${from}" → "${to}")` });
  }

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
