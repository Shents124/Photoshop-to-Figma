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

/** Vị trí cho node mới xếp bên phải các node đang có (toạ độ trong cha), hàng trên cùng. */
export function rightOf(children, gap = 40, padding = 40) {
  let right = null;
  for (const c of children) right = right === null ? c.x + c.width : Math.max(right, c.x + c.width);
  return { x: right === null ? padding : right + gap, y: padding };
}

/**
 * Đẩy sang phải các node chồng lên nhau (vd frame Common / màn vừa lớn ra sau khi import), giữ nguyên node không chồng.
 * @param {{x: number, y: number, width: number, height: number}[]} boxes
 * @returns {number[]} x mới theo thứ tự đầu vào
 */
export function pushApart(boxes, gap = 40) {
  const xs = boxes.map((b) => b.x);
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a].x - boxes[b].x || a - b);
  const placed = [];
  for (const i of order) {
    const b = boxes[i];
    let moved = true;
    while (moved) {
      moved = false;
      for (const j of placed) {
        const o = boxes[j];
        const vertical = b.y < o.y + o.height && o.y < b.y + b.height;
        const horizontal = xs[i] < xs[j] + o.width && xs[j] < xs[i] + b.width;
        if (vertical && horizontal) {
          xs[i] = xs[j] + o.width + gap;
          moved = true;
        }
      }
    }
    placed.push(i);
  }
  return xs;
}
