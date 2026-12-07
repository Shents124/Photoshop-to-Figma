import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { readPsd, initializeCanvas } from 'ag-psd';
import { psdToTree, layerBounds, pixelBounds } from '../src/ui/psd.js';

// Node không có canvas: chỉ cần ImageData thuần (useImageData: true).
initializeCanvas(
  () => { throw new Error('canvas không dùng trong test'); },
  (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
);

test('bounds theo pixel', () => {
  assert.deepEqual(pixelBounds({ left: 10, top: 20, right: 110, bottom: 70 }), { x: 10, y: 20, width: 100, height: 50 });
});

test('bounds Smart Object lấy từ transform (giữ phần trong suốt)', () => {
  const layer = {
    left: 15, top: 25, right: 95, bottom: 85, // pixel đã bị cắt viền trong suốt
    placedLayer: { transform: [10, 20, 110, 20, 110, 120, 10, 120] },
  };
  assert.deepEqual(layerBounds(layer), { x: 10, y: 20, width: 100, height: 100, smartObject: true, rotated: false });
});

test('Smart Object bị xoay -> rotated', () => {
  const layer = { placedLayer: { transform: [50, 0, 100, 50, 50, 100, 0, 50] } };
  const b = layerBounds(layer);
  assert.equal(b.rotated, true);
  assert.deepEqual([b.x, b.y, b.width, b.height], [0, 0, 100, 100]);
});

test('cảnh báo effects / adjustment / mask', async () => {
  const px = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
  const psd = {
    width: 10,
    height: 10,
    children: [
      { name: 'fx', left: 0, top: 0, right: 1, bottom: 1, imageData: px, effects: { dropShadow: [{ enabled: true }], stroke: [{ enabled: true }] } },
      { name: 'fx off', left: 0, top: 0, right: 1, bottom: 1, imageData: px, effects: { disabled: true, stroke: [{ enabled: true }] } },
      { name: 'curves', adjustment: { type: 'curves' } },
      { name: 'masked', left: 0, top: 0, right: 1, bottom: 1, imageData: px, mask: { imageData: px } },
      { name: 'empty group', children: [] },
      { name: 'half fill', left: 0, top: 0, right: 1, bottom: 1, imageData: px, fillOpacity: 0.5 },
      {
        name: 'masked group',
        mask: { imageData: px },
        effects: { dropShadow: [{ enabled: true }] },
        children: [{ name: 'child', left: 0, top: 0, right: 1, bottom: 1, imageData: px }],
      },
    ],
  };
  const tree = await psdToTree(psd, { name: 'x', encode: () => 'png' });
  // tên layer đổi sang snake_case
  assert.deepEqual(tree.children.map((c) => c.name), ['fx', 'fx_off', 'masked', 'half_fill', 'masked_group']);
  const halfFill = tree.children[3];
  assert.equal(halfFill.fillOpacity, 0.5);
  assert.equal(tree.children[0].fillOpacity, 1);
  const group = tree.children[4];
  assert.equal(group.kind, 'group');
  assert.equal(group.effects.length, 1); // effect của group được chuyển sang group Figma
  assert.match(tree.warnings.find((w) => w.name === 'masked_group').message, /Group có mask/);
  const byName = (n) => tree.warnings.filter((w) => w.name === n).map((w) => w.message);
  assert.equal(byName('fx').length, 1);
  assert.match(byName('fx')[0], /Stroke/);
  assert.equal(tree.children[0].effects.length, 1); // drop shadow vẫn được chuyển
  assert.equal(tree.children[0].effects[0].type, 'DROP_SHADOW');
  assert.equal(byName('fx_off').length, 0);
  assert.equal(tree.children[1].effects.length, 0);
  assert.match(byName('curves')[0], /Adjustment/);
  assert.match(byName('masked')[0], /mask/);
  assert.match(byName('empty_group')[0], /rỗng/);
  assert.match(tree.warnings[0].message, /đổi sang snake_case \(vd "fx off" → "fx_off"\)/);
});

test('samples/sample.psd -> cây layer', { skip: !existsSync('samples/sample.psd') && 'chạy "npm run sample" trước' }, async () => {
  const buf = readFileSync('samples/sample.psd');
  const psd = readPsd(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { useImageData: true, skipThumbnail: true });
  const tree = await psdToTree(psd, { name: 'sample', encode: (l) => `${l.imageData.width}x${l.imageData.height}` });

  assert.equal(tree.width, 820);
  assert.equal(tree.height, 460);
  assert.equal(tree.layerCount, 5);
  assert.equal(tree.preview.png, '820x460');
  assert.equal(tree.preview.visible, false);

  // Thứ tự từ dưới lên giống Photoshop
  assert.deepEqual(tree.children.map((c) => c.name), ['background', 'avatars_row', 'hidden_note']);

  const [bg, row, hidden] = tree.children;
  assert.equal(bg.kind, 'layer');
  assert.equal(row.kind, 'group');
  assert.equal(hidden.visible, false);

  assert.deepEqual(row.children.map((c) => c.path), ['avatars_row/avatar_0', 'avatars_row/avatar_1', 'avatars_row/unknown']);
  const [a0, a1, unknown] = row.children;
  assert.deepEqual(a0.frame, { x: 40, y: 40, width: 183, height: 183 });
  assert.deepEqual(a1.frame, { x: 260, y: 40, width: 364, height: 366 });
  assert.equal(a1.png, '364x366');
  assert.deepEqual(unknown.pixel, { x: 680, y: 40, width: 100, height: 100 });
  assert.equal(a0.smartObject, false);
  assert.equal(a0.marked, true);
  assert.equal(a1.marked, false);
  assert.equal(a0.liveEffects, false);
  assert.equal(unknown.liveEffects, true);
  assert.equal(unknown.effects.length, 1);
  assert.deepEqual(unknown.effects[0].offset, { x: 0, y: 8 });
  assert.equal(unknown.effects[0].radius, 16);
  assert.equal(unknown.effects[0].color.a, 0.5);
  // chỉ có cảnh báo tổng hợp việc đổi tên sang snake_case
  assert.deepEqual(tree.warnings.map((w) => w.name), ['Tên layer']);
});

test('hash pixel: có cho layer ảnh, không có cho text layer và preview', async () => {
  const px = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
  const psd = {
    width: 10,
    height: 10,
    imageData: px,
    children: [
      { name: 'img', left: 0, top: 0, right: 1, bottom: 1, imageData: px },
      { name: 'label', left: 0, top: 0, right: 1, bottom: 1, imageData: px, text: { text: 'OK' } },
    ],
  };
  const tree = await psdToTree(psd, { name: 'x', encode: () => 'png', hash: (l) => `h-${l.name}`, thumb: (l) => `t-${l.name}` });
  assert.equal(tree.children[0].hash, 'h-img');
  assert.equal(tree.children[0].thumb, 't-img');
  assert.equal(tree.children[1].hash, null);
  assert.equal(tree.children[1].thumb, null);
  assert.equal(tree.preview.hash, undefined);
  const noHash = await psdToTree(psd, { name: 'x', encode: () => 'png' });
  assert.equal(noHash.children[0].hash, null);
});

test('layer demo_*: cờ demo cho chính nó và mọi layer con, không có hash dùng chung bị ảnh hưởng', async () => {
  const px = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
  const pic = (name) => ({ name, left: 0, top: 0, right: 1, bottom: 1, imageData: px });
  const psd = {
    width: 10,
    height: 10,
    children: [pic('bg'), { name: 'Demo List', children: [pic('row'), { name: 'inner', children: [pic('cell')] }] }, pic('demo_avatar')],
  };
  const tree = await psdToTree(psd, { name: 'x', encode: () => 'png' });
  const [bg, list, avatar] = tree.children;
  assert.equal(bg.demo, false);
  assert.equal(list.name, 'demo_list');
  assert.equal(list.demo, true);
  assert.equal(list.children[0].demo, true);
  assert.equal(list.children[1].children[0].demo, true);
  assert.equal(avatar.demo, true);
});
