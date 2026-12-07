// Hash nội dung pixel của layer để nhận ra layer giống hệt nhau giữa các file PSD
// (dù khác tên, khác vị trí). Thuần JS, test được bằng Node.
//
// - Pixel trong suốt hoàn toàn (alpha = 0) được coi là như nhau: Photoshop lưu RGB của chúng tuỳ ý.
// - 2 hash 32-bit độc lập (FNV-1a + Murmur3) -> 64 bit, kèm kích thước: đủ để không trùng nhầm.

const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');

/**
 * @param {ArrayLike<number>} data RGBA 8-bit
 * @param {number} width
 * @param {number} height
 * @returns {string} ví dụ "64x64-1a2b3c4d5e6f7a8b"
 */
export function pixelHash(data, width, height) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9747b28c;
  const n = width * height * 4;
  for (let i = 0; i < n; i += 4) {
    const a = data[i + 3];
    const px = a === 0 ? 0 : ((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | a);

    h1 = Math.imul(h1 ^ px, 0x01000193);

    let k = Math.imul(px, 0xcc9e2d51);
    k = (k << 15) | (k >>> 17);
    k = Math.imul(k, 0x1b873593);
    h2 ^= k;
    h2 = (h2 << 13) | (h2 >>> 19);
    h2 = (Math.imul(h2, 5) + 0xe6546b64) | 0;
  }
  h2 ^= n;
  h2 ^= h2 >>> 16;
  h2 = Math.imul(h2, 0x85ebca6b);
  h2 ^= h2 >>> 13;
  h2 = Math.imul(h2, 0xc2b2ae35);
  h2 ^= h2 >>> 16;
  return `${width}x${height}-${hex(h1)}${hex(h2)}`;
}

// ---------------------------------------------------------------------------
// Ảnh thu nhỏ để so "trông giống nhau" dù khác kích thước (layer được scale to / nhỏ giữa các màn).

export const THUMB_SIZE = 16;

/**
 * Co ảnh về THUMB_SIZE×THUMB_SIZE bằng trung bình vùng (premultiplied alpha: RGB của pixel trong suốt không ảnh hưởng).
 * @param {ArrayLike<number>} data RGBA 8-bit
 * @returns {string} hex, THUMB_SIZE² × 4 byte
 */
export function imageThumb(data, width, height, size = THUMB_SIZE) {
  let out = '';
  for (let ty = 0; ty < size; ty++) {
    const y0 = Math.floor((ty * height) / size);
    const y1 = Math.max(y0 + 1, Math.ceil(((ty + 1) * height) / size));
    for (let tx = 0; tx < size; tx++) {
      const x0 = Math.floor((tx * width) / size);
      const x1 = Math.max(x0 + 1, Math.ceil(((tx + 1) * width) / size));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          const al = data[i + 3];
          r += data[i] * al;
          g += data[i + 1] * al;
          b += data[i + 2] * al;
          a += al;
          n++;
        }
      }
      for (const v of [r / (255 * n), g / (255 * n), b / (255 * n), a / n]) {
        out += Math.round(v).toString(16).padStart(2, '0');
      }
    }
  }
  return out;
}
