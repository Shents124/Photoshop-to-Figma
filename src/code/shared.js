// Quyết định layer nào thành component dùng chung (page "Shared"). Thuần JS, test được bằng Node.
//
// Hai layer được gộp khi CÙNG TÊN (snake_case, bỏ " copy N") và TRÔNG GIỐNG NHAU dù khác kích thước
// (so ảnh thu nhỏ 16×16 + tỉ lệ khung). Cùng tên mà khác hình (bg của 2 popup khác nhau) -> không gộp,
// vì gộp sẽ thay art của màn cũ bằng ảnh component. Tên mặc định của Photoshop ("Layer 12") -> không gộp.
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

/** Tên dùng để so khớp: snake_case đoạn cuối (bỏ " copy N"). Tên mặc định / rỗng -> ''. */
export function shareName(name) {
  const last = String(name || '').split('/').pop();
  return isDefaultName(last) ? '' : snakeCase(last);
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
  if (item.demo) return false; // ảnh mẫu (demo_*) không thành component dùng chung
  const p = item.pixel || {};
  return (p.width || 0) * (p.height || 0) >= MIN_SHARED_AREA;
}

/** Lệch tỉ lệ khung tối đa (|log(tỉ lệ a / tỉ lệ b)|, ~8%) để vẫn coi là cùng hình được scale. */
export const ASPECT_TOLERANCE = 0.08;
/** Sai khác trung bình tối đa giữa 2 ảnh thu nhỏ (0..1). */
export const THUMB_TOLERANCE = 0.05;

/** "64x32-abc…" -> {width: 64, height: 32}: kích thước ảnh gốc nằm trong hash pixel. */
export function hashSize(hash) {
  const m = /^(\d+)x(\d+)-/.exec(hash || '');
  return m ? { width: +m[1], height: +m[2] } : null;
}

/** Sai khác trung bình (0..1) giữa 2 ảnh thu nhỏ dạng hex (imageThumb). */
export function thumbDistance(a, b) {
  if (!a || !b || a.length !== b.length) return 1;
  let sum = 0;
  for (let i = 0; i < a.length; i += 2) sum += Math.abs(parseInt(a.substr(i, 2), 16) - parseInt(b.substr(i, 2), 16));
  return sum / ((a.length / 2) * 255);
}

/** 2 ảnh trông giống nhau: giống hệt pixel, hoặc cùng tỉ lệ khung + ảnh thu nhỏ gần giống. */
export function similarImage(a, b) {
  if (a.hash && a.hash === b.hash) return true;
  if (!a.thumb || !b.thumb || !a.width || !a.height || !b.width || !b.height) return false;
  const aspect = Math.abs(Math.log(a.width / a.height / (b.width / b.height)));
  return aspect <= ASPECT_TOLERANCE && thumbDistance(a.thumb, b.thumb) <= THUMB_TOLERANCE;
}

/** Ảnh để so khớp: {name, hash, thumb, width, height} (kích thước ảnh gốc, lấy từ hash). */
export function shareEntry(name, hash, thumb, extra = {}) {
  const n = shareName(name);
  const size = hashSize(hash);
  if (!n || !size) return null;
  return { name: n, hash, thumb: thumb || '', width: size.width, height: size.height, ...extra };
}

/**
 * Layer ảnh trong cây PSD có thể gộp.
 * @param {(item: any) => boolean} skip layer đã khớp component theo tên -> không tính
 */
export function collectShareable(items, skip = () => false, out = []) {
  for (const item of items || []) {
    if (item.kind === 'group') {
      collectShareable(item.children, skip, out);
      continue;
    }
    if (!isShareable(item) || skip(item)) continue;
    const entry = shareEntry(item.name, item.hash, item.thumb, { item });
    if (entry) out.push(entry);
  }
  return out;
}

/**
 * Chia ảnh theo tên rồi theo hình, chọn nhóm nào thành component dùng chung.
 * @param {any[]} docEntries ảnh của file PSD đang import (collectShareable)
 * @param {{ components?: any[], rects?: any[] }} existing
 *   components: component dùng chung đã có (entry + node);
 *   rects: ảnh thường đã import (entry + node + other: thuộc file PSD khác)
 * @param {{ sameFile?: boolean }} options sameFile: tính cả layer lặp lại trong cùng 1 file PSD
 * @returns {{ clusters: any[], byItem: Map<any, any>, mismatches: any[] }}
 *   cluster: {name, component, rects, items, source (ảnh lớn nhất, dùng làm ảnh component)}
 *   mismatches: layer cùng tên với 1 nhóm được gộp nhưng khác hình -> cảnh báo
 */
export function planShared(docEntries, { components = [], rects = [] } = {}, { sameFile = true } = {}) {
  const byName = new Map();
  const place = (entry, kind) => {
    const list = byName.get(entry.name) || [];
    byName.set(entry.name, list);
    let c = kind === 'component' ? null : list.find((x) => similarImage(x.rep, entry));
    if (!c) {
      c = { name: entry.name, rep: entry, component: null, rects: [], items: [], others: 0 };
      list.push(c);
    }
    if (kind === 'component') c.component = entry;
    else if (kind === 'rect') {
      c.rects.push(entry);
      if (entry.other) c.others++;
    } else c.items.push(entry);
  };
  for (const e of components) place(e, 'component');
  for (const e of rects) place(e, 'rect');
  for (const e of docEntries) place(e, 'item');

  const clusters = [];
  const byItem = new Map();
  const mismatches = [];
  const area = (e) => e.width * e.height;
  for (const list of byName.values()) {
    const ok = (c) => c.items.length > 0 && (c.component || c.others > 0 || (sameFile && c.items.length >= 2));
    const shared = list.filter(ok);
    for (const c of shared) {
      c.source = [...c.items, ...c.rects].reduce((a, b) => (area(b) > area(a) ? b : a));
      clusters.push(c);
      for (const e of c.items) byItem.set(e.item, c);
    }
    // Cùng tên với component / nhóm được gộp nhưng khác hình -> báo để artist đặt tên khác nếu đúng là ảnh khác.
    if (list.some((c) => c.component || shared.includes(c))) {
      for (const c of list) if (!shared.includes(c)) for (const e of c.items) mismatches.push(e);
    }
  }
  return { clusters, byItem, mismatches };
}
