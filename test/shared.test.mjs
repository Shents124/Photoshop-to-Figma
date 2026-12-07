import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pixelHash, imageThumb } from '../src/ui/hash.js';
import {
  cleanLayerName,
  isGenericName,
  shareName,
  uniqueName,
  hashSize,
  thumbDistance,
  similarImage,
  shareEntry,
  collectShareable,
  planShared,
} from '../src/code/shared.js';

const img = (w, h, fill) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) data.set(fill(i / 4), i);
  return data;
};

test('pixelHash: cùng pixel -> cùng hash, khác 1 pixel / khác kích thước -> khác', () => {
  const a = img(4, 4, () => [10, 20, 30, 255]);
  const b = img(4, 4, () => [10, 20, 30, 255]);
  const c = img(4, 4, (i) => (i === 5 ? [10, 20, 31, 255] : [10, 20, 30, 255]));
  assert.equal(pixelHash(a, 4, 4), pixelHash(b, 4, 4));
  assert.notEqual(pixelHash(a, 4, 4), pixelHash(c, 4, 4));
  assert.notEqual(pixelHash(a, 4, 4), pixelHash(a, 2, 8));
  assert.match(pixelHash(a, 4, 4), /^4x4-[0-9a-f]{16}$/);
});

test('pixelHash: pixel trong suốt hoàn toàn được coi như nhau (bỏ qua RGB)', () => {
  const a = img(2, 2, (i) => (i === 0 ? [255, 0, 0, 0] : [1, 2, 3, 255]));
  const b = img(2, 2, (i) => (i === 0 ? [0, 0, 0, 0] : [1, 2, 3, 255]));
  assert.equal(pixelHash(a, 2, 2), pixelHash(b, 2, 2));
});

test('tên component từ tên layer', () => {
  assert.equal(cleanLayerName('btn_close copy 2'), 'btn_close');
  assert.equal(cleanLayerName('btn copy copy'), 'btn');
  assert.equal(isGenericName('Layer 12'), true);
  assert.equal(isGenericName('Layer 12 copy 3'), true);
  assert.equal(isGenericName('Vector Smart Object'), true);
  assert.equal(isGenericName('bg_popup'), false);
});

test('tên so khớp: snake_case, bỏ copy, bỏ thư mục; tên mặc định -> rỗng', () => {
  assert.equal(shareName('icon_gem copy'), 'icon_gem');
  assert.equal(shareName('Icon Gem'), 'icon_gem');
  assert.equal(shareName('Shared/icons/icon_gem'), 'icon_gem');
  assert.equal(shareName('Layer 3'), '');
  assert.equal(shareName('Vector Smart Object copy'), '');
  assert.deepEqual(hashSize('64x32-abcdef0123456789'), { width: 64, height: 32 });
  assert.equal(hashSize('x'), null);
});

test('uniqueName thêm hậu tố, không phân biệt hoa thường', () => {
  const taken = new Set(['shared/bg']);
  assert.equal(uniqueName('Shared/BG', taken), 'Shared/BG_2');
  assert.equal(uniqueName('Shared/BG', taken), 'Shared/BG_3');
  assert.equal(uniqueName('Shared/icon', taken), 'Shared/icon');
});

// Ảnh mẫu: hình tròn đỏ trên nền trong suốt, vẽ ở kích thước bất kỳ (giống layer bị scale).
const circle = (w, h, color = [220, 40, 40]) =>
  img(w, h, (i) => {
    const x = (i % w) + 0.5, y = Math.floor(i / w) + 0.5;
    const inside = ((x - w / 2) / (w / 2)) ** 2 + ((y - h / 2) / (h / 2)) ** 2 <= 0.8;
    return inside ? [...color, 255] : [0, 0, 0, 0];
  });
const square = (w, h) => img(w, h, () => [220, 40, 40, 255]);
const entryOf = (name, data, w, h, extra) => shareEntry(name, pixelHash(data, w, h), imageThumb(data, w, h), extra);

test('similarImage: cùng hình khác kích thước -> giống; khác màu / khác hình / khác tỉ lệ -> khác', () => {
  const a = entryOf('icon', circle(64, 64), 64, 64);
  assert.ok(similarImage(a, entryOf('icon', circle(100, 100), 100, 100)));
  assert.ok(similarImage(a, entryOf('icon', circle(37, 37), 37, 37)));
  assert.ok(thumbDistance(a.thumb, entryOf('icon', circle(100, 100), 100, 100).thumb) < 0.03);
  assert.ok(!similarImage(a, entryOf('icon', circle(64, 64, [40, 40, 220]), 64, 64)), 'khác màu');
  assert.ok(!similarImage(a, entryOf('icon', square(64, 64), 64, 64)), 'khác hình');
  assert.ok(!similarImage(a, entryOf('icon', circle(128, 64), 128, 64)), 'khác tỉ lệ khung');
  // không có ảnh thu nhỏ (frame cũ): chỉ giống khi giống hệt pixel
  assert.ok(similarImage({ ...a, thumb: '' }, { ...a, thumb: '' }));
  assert.ok(!similarImage({ ...a, thumb: '' }, { ...entryOf('icon', circle(100, 100), 100, 100), thumb: '' }));
});

const psdLayer = (name, data, w, h, extra = {}) => ({
  kind: 'layer', name, path: name, hash: pixelHash(data, w, h), thumb: imageThumb(data, w, h),
  pixel: { x: 0, y: 0, width: w, height: h }, ...extra,
});

test('collectShareable: duyệt cả group, bỏ layer nhỏ / không hash / tên mặc định / demo / đã khớp tên', () => {
  const items = [
    psdLayer('a', circle(20, 20), 20, 20),
    { kind: 'group', name: 'g', children: [psdLayer('a copy', circle(20, 20), 20, 20), psdLayer('dot', circle(2, 2), 2, 2)] },
    { kind: 'layer', name: 'text', hash: null, pixel: { width: 50, height: 20 } },
    psdLayer('Layer 1', circle(20, 20), 20, 20),
    psdLayer('demo_a', circle(20, 20), 20, 20, { demo: true }),
    psdLayer('avatar_0', circle(20, 20), 20, 20),
  ];
  const entries = collectShareable(items, (item) => item.name === 'avatar_0');
  assert.deepEqual(entries.map((e) => e.name), ['a', 'a']);
  assert.equal(entries[1].item, items[1].children[0]);
});

test('planShared: cùng tên + cùng hình (khác kích thước) ở màn khác -> gộp, ảnh component = ảnh lớn nhất', () => {
  const small = entryOf('btn_close', circle(40, 40), 40, 40, { node: 'old', other: true });
  const doc = [psdLayer('btn_close', circle(80, 80), 80, 80)];
  const plan = planShared(collectShareable(doc), { rects: [small] });
  assert.equal(plan.clusters.length, 1);
  const c = plan.clusters[0];
  assert.equal(c.name, 'btn_close');
  assert.deepEqual(c.rects, [small]);
  assert.equal(c.source.item, doc[0]); // 80px > 40px
  assert.equal(plan.byItem.get(doc[0]), c);
});

test('planShared: cùng hình khác tên -> không gộp; cùng tên khác hình -> không gộp + cảnh báo', () => {
  const old = entryOf('bg_slot', square(64, 64), 64, 64, { node: 'r1', other: true });
  const plan1 = planShared(collectShareable([psdLayer('bg_panel', square(64, 64), 64, 64)]), { rects: [old] });
  assert.equal(plan1.clusters.length, 0);

  const comp = entryOf('icon_gem', circle(64, 64), 64, 64, { node: 'comp' });
  const doc = [psdLayer('icon_gem', circle(90, 90), 90, 90), psdLayer('icon_gem', square(64, 64), 64, 64)];
  const plan2 = planShared(collectShareable(doc), { components: [comp] }, { sameFile: false });
  assert.equal(plan2.clusters.length, 1);
  assert.equal(plan2.clusters[0].component, comp);
  assert.equal(plan2.byItem.get(doc[0]), plan2.clusters[0]);
  assert.equal(plan2.byItem.has(doc[1]), false);
  assert.deepEqual(plan2.mismatches.map((e) => e.item), [doc[1]]);
});

test('planShared: lặp trong cùng file (tuỳ chọn sameFile); ảnh cũ của chính file này không tính là màn khác', () => {
  const doc = [psdLayer('slot', circle(50, 50), 50, 50), psdLayer('slot copy', circle(60, 60), 60, 60)];
  assert.equal(planShared(collectShareable(doc)).clusters.length, 1);
  assert.equal(planShared(collectShareable(doc), {}, { sameFile: false }).clusters.length, 0);
  const own = entryOf('slot', circle(50, 50), 50, 50, { node: 'r', other: false });
  assert.equal(planShared(collectShareable(doc.slice(0, 1)), { rects: [own] }).clusters.length, 0);
});
