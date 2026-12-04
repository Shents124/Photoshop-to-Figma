import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pixelHash } from '../src/ui/hash.js';
import {
  cleanLayerName,
  isGenericName,
  pickComponentName,
  uniqueName,
  countHashes,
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
  assert.equal(pickComponentName(['Layer 3', 'icon_gem copy', 'gem'], '8x8-abcdef0123456789'), 'icon_gem');
  assert.equal(pickComponentName(['Layer 3', 'Shape 1'], '8x8-abcdef0123456789'), 'img_23456789');
  assert.equal(pickComponentName(['a/b'], 'h'), 'a_b');
});

test('uniqueName thêm hậu tố, không phân biệt hoa thường', () => {
  const taken = new Set(['shared/bg']);
  assert.equal(uniqueName('Shared/BG', taken), 'Shared/BG_2');
  assert.equal(uniqueName('Shared/BG', taken), 'Shared/BG_3');
  assert.equal(uniqueName('Shared/icon', taken), 'Shared/icon');
});

const layer = (name, hash, w = 20, h = 20) => ({ kind: 'layer', name, hash, pixel: { x: 0, y: 0, width: w, height: h } });

test('countHashes: duyệt cả group, bỏ layer nhỏ / không hash / đã khớp tên', () => {
  const items = [
    layer('a', 'H1'),
    { kind: 'group', name: 'g', children: [layer('a copy', 'H1'), layer('b', 'H2'), layer('dot', 'H3', 2, 2)] },
    layer('text', null),
    layer('avatar_0', 'H4'),
  ];
  const counts = countHashes(items, (item) => item.name === 'avatar_0');
  assert.deepEqual([...counts.keys()].sort(), ['H1', 'H2']);
  assert.deepEqual(counts.get('H1'), { count: 2, names: ['a', 'a copy'] });
});

test('planShared: trùng màn khác / đã có component / lặp trong file', () => {
  const counts = new Map([
    ['ONCE', { count: 1 }],
    ['TWICE', { count: 2 }],
    ['OTHER', { count: 1 }],
    ['COMP', { count: 1 }],
  ]);
  const fileCount = (h) => (h === 'OTHER' ? 1 : 0);
  const hasComp = (h) => h === 'COMP';
  assert.deepEqual([...planShared(counts, fileCount, hasComp)].sort(), ['COMP', 'OTHER', 'TWICE']);
  assert.deepEqual([...planShared(counts, fileCount, hasComp, { sameFile: false })].sort(), ['COMP', 'OTHER']);
});
