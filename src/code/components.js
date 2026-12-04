// So khớp tên layer PSD với tên component. Thuần JS (không dùng `figma`) để test bằng Node.
import { snakePath } from '../common/naming.js';

/** So khớp theo snake_case: "Btn Close", "btnClose", "btn_close" là một. Giữ "/" của nhóm. */
export function normalizeName(name) {
  return snakePath(name);
}

export function lastSegment(name) {
  const parts = normalizeName(name).split('/');
  return parts[parts.length - 1];
}

/**
 * @param {{name: string, target: any}[]} entries
 * @returns {{full: Map<string, any>, tail: Map<string, {name: string, target: any}[]>}}
 */
export function buildIndex(entries) {
  const full = new Map();
  const tail = new Map();
  for (const entry of entries) {
    const key = normalizeName(entry.name);
    if (!key) continue;
    if (!full.has(key)) full.set(key, entry);
    const t = lastSegment(entry.name);
    if (!tail.has(t)) tail.set(t, []);
    tail.get(t).push(entry);
  }
  return { full, tail };
}

/**
 * Ưu tiên khớp đủ tên; nếu không có thì khớp phần cuối (sau dấu "/") khi phần cuối đó là duy nhất.
 * Không phân biệt hoa thường.
 * @returns {{target: any, name: string, how: 'full'|'tail'} | {target: null, ambiguous: string[]} | null}
 */
export function matchComponent(layerName, index) {
  const key = normalizeName(layerName);
  if (!key) return null;

  const exact = index.full.get(key);
  if (exact) return { target: exact.target, name: exact.name, how: 'full' };

  const candidates = index.tail.get(lastSegment(layerName)) || [];
  if (candidates.length === 1) {
    return { target: candidates[0].target, name: candidates[0].name, how: 'tail' };
  }
  if (candidates.length > 1) {
    return { target: null, ambiguous: candidates.map((c) => c.name) };
  }
  return null;
}
