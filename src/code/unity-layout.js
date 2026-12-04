// Tính toán cho xuất Unity, thuần JS (không dùng `figma`) để test bằng Node.

export const round = (n) => Math.round(n * 100) / 100 + 0; // + 0 để -0 thành 0

/** Anchor theo 1 trục, tính từ cạnh trái/trên (0 = trái/trên, 1 = phải/dưới). */
function axisAnchors(mode, start, size, total) {
  switch (mode) {
    case 'MAX':
      return [1, 1];
    case 'CENTER':
      return [0.5, 0.5];
    case 'STRETCH':
      return [0, 1];
    case 'SCALE':
      return total > 0 ? [start / total, (start + size) / total] : [0, 0];
    default: // MIN
      return [0, 0];
  }
}

const v2 = (x, y) => ({ x: round(x), y: round(y) });

/**
 * Constraints của Figma -> RectTransform của Unity (pivot luôn 0.5, 0.5).
 * @param {{x: number, y: number, w: number, h: number}} box khung node tính từ góc trên-trái của cha (trục y hướng xuống)
 * @param {{w: number, h: number}} parent kích thước cha
 * @param {{horizontal?: string, vertical?: string}} constraints MIN | MAX | CENTER | STRETCH | SCALE
 */
export function rectTransform(box, parent, constraints = {}) {
  const [hMin, hMax] = axisAnchors(constraints.horizontal, box.x, box.w, parent.w);
  const [tMin, tMax] = axisAnchors(constraints.vertical, box.y, box.h, parent.h);
  // Unity: trục y hướng lên, anchor 0 = cạnh dưới.
  const vMin = 1 - tMax;
  const vMax = 1 - tMin;
  const left = box.x;
  const right = box.x + box.w;
  const bottom = parent.h - (box.y + box.h);
  const top = parent.h - box.y;
  return {
    anchorMin: v2(hMin, vMin),
    anchorMax: v2(hMax, vMax),
    offsetMin: v2(left - hMin * parent.w, bottom - vMin * parent.h),
    offsetMax: v2(right - hMax * parent.w, top - vMax * parent.h),
  };
}

/** Gốc prefab màn hình: giãn kín Canvas/cha. */
export function stretchRoot() {
  return { anchorMin: v2(0, 0), anchorMax: v2(1, 1), offsetMin: v2(0, 0), offsetMax: v2(0, 0) };
}

/** Gốc prefab component: kích thước cố định, neo giữa. */
export function centeredRoot(w, h) {
  return { anchorMin: v2(0.5, 0.5), anchorMax: v2(0.5, 0.5), offsetMin: v2(-w / 2, -h / 2), offsetMax: v2(w / 2, h / 2) };
}

/** Group của Figma không có constraints: dùng constraints chung của các con, khác nhau thì MIN. */
export function commonConstraints(children) {
  const pick = (axis) => {
    const values = new Set((children || []).map((c) => (c.constraints ? c.constraints[axis] : 'MIN')));
    return values.size === 1 ? [...values][0] : 'MIN';
  };
  return { horizontal: pick('horizontal'), vertical: pick('vertical') };
}

/** 1 đoạn đường dẫn asset hợp lệ trên Windows/Unity. */
export function sanitizeSegment(s) {
  const out = String(s || '')
    .replace(/[<>:"\\|?*\x00-\x1f]/g, '_')
    .replace(/\s*=\s*/g, '-') // "State=Hover, Size=L" -> "State-Hover_Size-L"
    .replace(/\s*,\s*/g, '_')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/^\.+|\.+$/g, '');
  return out || '_';
}

/** "Shared / btn close" -> "Shared/btn_close" */
export function assetPath(name) {
  const parts = String(name || '')
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean)
    .map(sanitizeSegment);
  return parts.join('/') || '_';
}

/** Đuôi file theo nội dung (ảnh gốc trong Figma có thể là PNG/JPG/GIF). */
export function imageExt(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'gif';
  return 'png';
}

/** Hash 64-bit của bytes, để gộp sprite render ra giống hệt nhau. */
export function bytesHash(bytes) {
  let h1 = 0x811c9dc5;
  let h2 = 0x1b873593 ^ bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    h1 = Math.imul(h1 ^ bytes[i], 0x01000193);
    h2 = Math.imul(h2 ^ bytes[i], 0x5bd1e995);
    h2 ^= h2 >>> 15;
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return hex(h1) + hex(h2);
}

/**
 * Cấp đường dẫn duy nhất (không phân biệt hoa thường) cho một key; cùng key thì trả lại đường dẫn cũ.
 * @param {Map<string, string>} owners đường-dẫn-thường -> key
 */
export function claimPath(owners, base, ext, key) {
  for (let n = 1; ; n++) {
    const path = `${n === 1 ? base : `${base}_${n}`}.${ext}`;
    const owner = owners.get(path.toLowerCase());
    if (!owner || owner === key) {
      owners.set(path.toLowerCase(), key);
      return path;
    }
  }
}

/** LineHeight của Figma -> px (0 = AUTO, Unity dùng giãn dòng mặc định của font). */
export function lineHeightPx(lineHeight, fontSize) {
  if (!lineHeight || lineHeight.unit === 'AUTO') return 0;
  if (lineHeight.unit === 'PERCENT') return round((lineHeight.value / 100) * fontSize);
  return round(lineHeight.value);
}

/** LetterSpacing của Figma -> % cỡ chữ (= đơn vị characterSpacing của TextMeshPro, 1/100 em). */
export function letterSpacingPercent(letterSpacing, fontSize) {
  if (!letterSpacing || !letterSpacing.value) return 0;
  if (letterSpacing.unit === 'PIXELS') return fontSize ? round((letterSpacing.value / fontSize) * 100) : 0;
  return round(letterSpacing.value);
}
