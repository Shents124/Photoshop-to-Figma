// Nhận biết 9-slice trong Figma (thuần JS, test được bằng Node).
//
// Figma không có 9-slice; artist dựng bằng component gồm nhiều mảnh ảnh, mỗi mảnh 1 constraints theo component:
//   góc  = Left/Right + Top/Bottom (giữ nguyên), cạnh = Left & Right hoặc Top & Bottom (giãn 1 chiều), giữa = giãn cả 2.
// Kéo instance to ra: góc giữ nguyên, phần giữa giãn -> sang Unity = 1 sprite có border, Image Sliced.

const TOL = 1; // px

const AXIS_NAMES = {
  h: { label: 'ngang', min: 'Left', max: 'Right', stretch: 'Left & Right', start: 'trái', end: 'phải' },
  v: { label: 'dọc', min: 'Top', max: 'Bottom', stretch: 'Top & Bottom', start: 'trên', end: 'dưới' },
};

const MODE_NAMES = { CENTER: 'Center', SCALE: 'Scale' };

/**
 * 1 trục: border đầu (a) / cuối (b), hoặc lý do không ra lưới.
 * @param {{name: string, start: number, end: number, mode: string}[]} items
 */
function sliceAxis(items, total, t) {
  const full = (it) => it.start <= TOL && it.end >= total - TOL;
  // Mọi mảnh phủ hết trục -> trục này không cắt (vd 3-slice ngang: chiều dọc phủ hết).
  if (items.every(full)) return { a: 0, b: 0 };

  const minEnds = [];
  const maxStarts = [];
  const stretch = [];
  for (const it of items) {
    if (full(it)) {
      if (it.mode !== 'STRETCH' && it.mode !== 'SCALE') return { problem: `"${it.name}" phủ hết chiều ${t.label} nhưng không phải ${t.stretch}` };
      stretch.push(it);
    } else if (it.mode === 'MIN') {
      if (it.start > TOL) return { problem: `"${it.name}" neo ${t.min} nhưng không sát mép ${t.start}` };
      minEnds.push(it.end);
    } else if (it.mode === 'MAX') {
      if (it.end < total - TOL) return { problem: `"${it.name}" neo ${t.max} nhưng không sát mép ${t.end}` };
      maxStarts.push(it.start);
    } else if (it.mode === 'STRETCH') {
      stretch.push(it);
    } else {
      return { problem: `"${it.name}" dùng constraints ${MODE_NAMES[it.mode] || it.mode} theo chiều ${t.label}` };
    }
  }
  const spread = (xs) => Math.max(...xs) - Math.min(...xs);
  if (minEnds.length && spread(minEnds) > TOL) return { problem: `các mảnh neo ${t.min} không cùng mép (lệch ${Math.round(spread(minEnds))}px)` };
  if (maxStarts.length && spread(maxStarts) > TOL) return { problem: `các mảnh neo ${t.max} không cùng mép (lệch ${Math.round(spread(maxStarts))}px)` };
  const a = minEnds.length ? Math.max(...minEnds) : 0;
  const b = maxStarts.length ? total - Math.min(...maxStarts) : 0;
  if (a + b >= total - TOL) return { problem: `phần ${t.start} + ${t.end} chiếm hết chiều ${t.label}, không còn phần giữa để giãn` };
  if (!stretch.length) return { problem: `không có mảnh ${t.stretch} ở giữa chiều ${t.label}` };
  for (const it of stretch) {
    if (it.start > a + TOL || it.end < total - b - TOL) return { problem: `"${it.name}" (${t.stretch}) không phủ kín phần giữa chiều ${t.label}` };
  }
  return { a, b };
}

/**
 * @param {{w: number, h: number}} size kích thước component
 * @param {{name: string, x: number, y: number, w: number, h: number, horizontal: string, vertical: string}[]} pieces
 *   các mảnh (con trực tiếp), toạ độ tính từ góc trên-trái component
 * @returns {null | {problem: string} | {border: {left: number, right: number, top: number, bottom: number}}}
 *   null = không phải 9-slice (không có mảnh Stretch, hoặc chỉ giãn cả ảnh); problem = có Stretch nhưng không ra lưới.
 */
export function nineSlice(size, pieces) {
  if (!pieces || pieces.length < 2) return null;
  if (!pieces.some((p) => p.horizontal === 'STRETCH' || p.vertical === 'STRETCH')) return null;
  for (const p of pieces) {
    if (p.x < -TOL || p.y < -TOL || p.x + p.w > size.w + TOL || p.y + p.h > size.h + TOL) {
      return { problem: `"${p.name}" nằm ngoài khung component` };
    }
  }
  const h = sliceAxis(pieces.map((p) => ({ name: p.name, start: p.x, end: p.x + p.w, mode: p.horizontal })), size.w, AXIS_NAMES.h);
  if (h.problem) return { problem: h.problem };
  const v = sliceAxis(pieces.map((p) => ({ name: p.name, start: p.y, end: p.y + p.h, mode: p.vertical })), size.h, AXIS_NAMES.v);
  if (v.problem) return { problem: v.problem };
  const border = { left: Math.round(h.a), right: Math.round(h.b), top: Math.round(v.a), bottom: Math.round(v.b) };
  if (!border.left && !border.right && !border.top && !border.bottom) return null; // chỉ giãn cả ảnh
  return { border };
}

/** Border Figma -> Vector4 của Unity (x = trái, y = dưới, z = phải, w = trên). */
export function unityBorder(border) {
  return border ? { x: border.left, y: border.bottom, z: border.right, w: border.top } : { x: 0, y: 0, z: 0, w: 0 };
}

/** "T/R/B/L" để hiện trong plugin. */
export function borderLabel(border) {
  return `${border.top}/${border.right}/${border.bottom}/${border.left}`;
}
