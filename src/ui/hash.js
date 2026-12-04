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
