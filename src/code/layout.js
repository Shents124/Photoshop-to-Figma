// Tính toán vị trí/kích thước thuần JS (không dùng `figma`) để test bằng Node.

/** 'Avatars/Icons/close' -> 'Avatars/Icons' ; 'logo' -> '' */
export function groupPathOf(key) {
  const parts = String(key || '')
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.slice(0, -1).join('/');
}

/**
 * Xếp lưới theo hàng ngang, xuống hàng khi hàng rộng quá maxRowWidth.
 * @param {{width: number, height: number}[]} sizes
 * @returns {{x: number, y: number}[]}
 */
export function gridPositions(sizes, { startX = 0, startY = 0, maxRowWidth = 2000, gap = 40 } = {}) {
  const out = [];
  let x = startX;
  let y = startY;
  let rowHeight = 0;
  for (const s of sizes) {
    if (x > startX && x - startX + s.width > maxRowWidth) {
      x = startX;
      y += rowHeight + gap;
      rowHeight = 0;
    }
    out.push({ x, y });
    x += s.width + gap;
    rowHeight = Math.max(rowHeight, s.height);
  }
  return out;
}

/** Đáy của nội dung đang có (toạ độ trong cha), null nếu rỗng. */
export function contentBottom(children) {
  let bottom = null;
  for (const c of children) bottom = bottom === null ? c.y + c.height : Math.max(bottom, c.y + c.height);
  return bottom;
}

/** Kích thước vừa khít nội dung (toạ độ trong cha) + padding phải/dưới. */
export function fitBox(children, padding = 40, minSize = 100) {
  let right = 0;
  let bottom = 0;
  for (const c of children) {
    right = Math.max(right, c.x + c.width);
    bottom = Math.max(bottom, c.y + c.height);
  }
  return { width: Math.max(minSize, right + padding), height: Math.max(minSize, bottom + padding) };
}
