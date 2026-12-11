// Import lại PSD: frame mới thay frame cũ, giữ chỉnh sửa của artist trên frame cũ (constraints) theo đường dẫn tên layer.
// Thuần JS (chỉ đọc name / type / children / constraints), test được bằng Node.

/**
 * Đường dẫn tên layer -> node, không tính frame gốc: "panel/btn_close". Trùng tên cùng cấp -> "#2", "#3"… theo thứ tự.
 * Không đi vào trong instance (con của instance thuộc component).
 */
export function layerKeys(root) {
  const out = new Map();
  const walk = (node, prefix) => {
    const count = new Map();
    for (const c of node.children || []) {
      const n = (count.get(c.name) || 0) + 1;
      count.set(c.name, n);
      const key = `${prefix}${c.name}${n > 1 ? `#${n}` : ''}`;
      out.set(key, c);
      if (c.type !== 'INSTANCE' && c.children) walk(c, `${key}/`);
    }
  };
  walk(root, '');
  return out;
}

/**
 * Chép constraints từ frame cũ sang frame mới cho layer cùng đường dẫn tên.
 * @returns {{carried: number, dropped: string[]}} carried = số layer đã chỉnh constraints khác mặc định;
 *   dropped = layer chỉ có ở frame cũ (đã bỏ khỏi PSD, hoặc thêm tay trong Figma) — chỉ liệt kê cấp ngoài cùng.
 */
export function carryConstraints(oldRoot, newRoot) {
  const before = layerKeys(oldRoot);
  const after = layerKeys(newRoot);
  let carried = 0;
  for (const [key, node] of after) {
    const prev = before.get(key);
    if (!prev || !prev.constraints || !('constraints' in node) || !node.constraints) continue;
    const a = prev.constraints;
    const b = node.constraints;
    if (a.horizontal === b.horizontal && a.vertical === b.vertical) continue;
    try {
      node.constraints = { horizontal: a.horizontal, vertical: a.vertical };
      carried++;
    } catch (err) {
      // node không nhận constraints (vd con của group trong bản Figma cũ): bỏ qua
    }
  }
  const dropped = [];
  for (const key of before.keys()) {
    if (after.has(key)) continue;
    const parent = key.slice(0, key.lastIndexOf('/'));
    if (key.includes('/') && !after.has(parent)) continue; // cha cũng mất: chỉ báo cha
    dropped.push(key);
  }
  return { carried, dropped };
}
