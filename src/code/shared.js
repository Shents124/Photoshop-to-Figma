// Quyết định layer nào thành component dùng chung (page "Shared"). Thuần JS, test được bằng Node.
//
// Layer được so theo hash pixel (giống hệt nhau), không theo tên: tên layer PSD hay trùng lung tung
// ("Layer 1", "bg") trong khi ảnh khác nhau.
import { snakeCase, isDefaultName } from '../common/naming.js';

/** Layer nhỏ hơn diện tích này (px²) không gộp, tránh page Shared đầy chấm/đường kẻ 1px. */
export const MIN_SHARED_AREA = 64;

/** "btn_close copy 2" -> "btn_close" */
export function cleanLayerName(name) {
  return String(name || '')
    .replace(/(\s+copy(\s+\d+)?)+$/i, '')
    .trim();
}

/** Tên Photoshop tự đặt, không mang nghĩa. */
export function isGenericName(name) {
  return isDefaultName(name);
}

/** Đặt tên component (snake_case): ưu tiên tên layer có nghĩa đầu tiên, nếu không có thì `img_<hash>`. */
export function pickComponentName(names, hash) {
  for (const n of names || []) {
    const clean = snakeCase(n);
    if (clean && !isDefaultName(n)) return clean;
  }
  return `img_${String(hash || '').slice(-8) || 'x'}`;
}

/** Thêm hậu tố _2, _3… nếu tên đã có (không phân biệt hoa thường). Ghi tên mới vào `taken`. */
export function uniqueName(base, taken) {
  let name = base;
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base}_${i}`;
  taken.add(name.toLowerCase());
  return name;
}

/** Layer đủ điều kiện gộp: có hash (không phải text, không phải preview) và không quá nhỏ. */
export function isShareable(item) {
  if (!item || item.kind !== 'layer' || !item.hash || item.matchable === false) return false;
  const p = item.pixel || {};
  return (p.width || 0) * (p.height || 0) >= MIN_SHARED_AREA;
}

/**
 * Đếm số lần mỗi hash xuất hiện trong cây layer PSD.
 * @param {any[]} items
 * @param {(item: any) => boolean} skip layer đã khớp component theo tên -> không tính
 * @returns {Map<string, {count: number, names: string[]}>}
 */
export function countHashes(items, skip = () => false, out = new Map()) {
  for (const item of items || []) {
    if (item.kind === 'group') {
      countHashes(item.children, skip, out);
      continue;
    }
    if (!isShareable(item) || skip(item)) continue;
    const entry = out.get(item.hash) || { count: 0, names: [] };
    entry.count++;
    entry.names.push(item.name);
    out.set(item.hash, entry);
  }
  return out;
}

/**
 * Hash nào cần thành component dùng chung.
 * @param {Map<string, {count: number}>} docCounts số lần trong file PSD đang import
 * @param {(hash: string) => number} fileCount số ảnh cùng hash trong các màn đã import trước (khác file này)
 * @param {(hash: string) => boolean} hasComponent đã có component dùng chung cho hash này
 * @param {{ sameFile?: boolean }} options sameFile: tính cả layer lặp lại trong cùng 1 file PSD
 * @returns {Set<string>}
 */
export function planShared(docCounts, fileCount, hasComponent, { sameFile = true } = {}) {
  const out = new Set();
  for (const [hash, entry] of docCounts) {
    if (hasComponent(hash) || fileCount(hash) > 0 || (sameFile && entry.count >= 2)) out.add(hash);
  }
  return out;
}
