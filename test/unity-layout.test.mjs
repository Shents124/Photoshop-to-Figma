import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rectTransform,
  stretchRoot,
  centeredRoot,
  commonConstraints,
  assetPath,
  imageExt,
  bytesHash,
  claimPath,
} from '../src/code/unity-layout.js';

const parent = { w: 1000, h: 500 };
const box = { x: 10, y: 20, w: 100, h: 50 }; // trái 10, trên 20

test('constraints MIN/MIN -> neo góc trên-trái', () => {
  assert.deepEqual(rectTransform(box, parent, { horizontal: 'MIN', vertical: 'MIN' }), {
    anchorMin: { x: 0, y: 1 },
    anchorMax: { x: 0, y: 1 },
    offsetMin: { x: 10, y: -70 },
    offsetMax: { x: 110, y: -20 },
  });
  // không có constraints (group, node lạ) = MIN/MIN
  assert.deepEqual(rectTransform(box, parent), rectTransform(box, parent, { horizontal: 'MIN', vertical: 'MIN' }));
});

test('constraints MAX/MAX -> neo góc dưới-phải', () => {
  assert.deepEqual(rectTransform(box, parent, { horizontal: 'MAX', vertical: 'MAX' }), {
    anchorMin: { x: 1, y: 0 },
    anchorMax: { x: 1, y: 0 },
    offsetMin: { x: -990, y: 430 },
    offsetMax: { x: -890, y: 480 },
  });
});

test('constraints CENTER -> neo giữa, offset tính từ tâm cha', () => {
  const r = rectTransform({ x: 450, y: 225, w: 100, h: 50 }, parent, { horizontal: 'CENTER', vertical: 'CENTER' });
  assert.deepEqual(r, {
    anchorMin: { x: 0.5, y: 0.5 },
    anchorMax: { x: 0.5, y: 0.5 },
    offsetMin: { x: -50, y: -25 },
    offsetMax: { x: 50, y: 25 },
  });
});

test('constraints STRETCH -> giãn theo cha, offset = lề', () => {
  const r = rectTransform(box, parent, { horizontal: 'STRETCH', vertical: 'STRETCH' });
  assert.deepEqual(r, {
    anchorMin: { x: 0, y: 0 },
    anchorMax: { x: 1, y: 1 },
    offsetMin: { x: 10, y: 430 },
    offsetMax: { x: -890, y: -20 },
  });
});

test('constraints SCALE -> anchor theo tỉ lệ, offset 0', () => {
  const r = rectTransform(box, parent, { horizontal: 'SCALE', vertical: 'SCALE' });
  assert.deepEqual(r, {
    anchorMin: { x: 0.01, y: 0.86 },
    anchorMax: { x: 0.11, y: 0.96 },
    offsetMin: { x: 0, y: 0 },
    offsetMax: { x: 0, y: 0 },
  });
});

test('gốc prefab', () => {
  assert.deepEqual(stretchRoot().anchorMax, { x: 1, y: 1 });
  assert.deepEqual(centeredRoot(200, 100), {
    anchorMin: { x: 0.5, y: 0.5 },
    anchorMax: { x: 0.5, y: 0.5 },
    offsetMin: { x: -100, y: -50 },
    offsetMax: { x: 100, y: 50 },
  });
});

test('commonConstraints của group', () => {
  const c = (horizontal, vertical) => ({ constraints: { horizontal, vertical } });
  assert.deepEqual(commonConstraints([c('MAX', 'MIN'), c('MAX', 'MAX')]), { horizontal: 'MAX', vertical: 'MIN' });
  assert.deepEqual(commonConstraints([c('CENTER', 'MIN'), {}]), { horizontal: 'MIN', vertical: 'MIN' });
});

test('assetPath: hợp lệ trên Windows, giữ thư mục theo "/"', () => {
  assert.equal(assetPath('Shared / btn close'), 'Shared/btn_close');
  assert.equal(assetPath('Button/State=Hover, Size=L'), 'Button/State-Hover_Size-L');
  assert.equal(assetPath('a:b*c?'), 'a_b_c_');
  assert.equal(assetPath('//'), '_');
  assert.equal(assetPath('..'), '_');
});

test('imageExt / bytesHash / claimPath', () => {
  assert.equal(imageExt(new Uint8Array([0xff, 0xd8, 0xff])), 'jpg');
  assert.equal(imageExt(new Uint8Array([0x89, 0x50, 0x4e])), 'png');
  assert.equal(bytesHash(new Uint8Array([1, 2, 3])), bytesHash(new Uint8Array([1, 2, 3])));
  assert.notEqual(bytesHash(new Uint8Array([1, 2, 3])), bytesHash(new Uint8Array([1, 2, 4])));
  const owners = new Map();
  assert.equal(claimPath(owners, 'Screens/Home/bg', 'png', 'k1'), 'Screens/Home/bg.png');
  assert.equal(claimPath(owners, 'Screens/Home/BG', 'png', 'k2'), 'Screens/Home/BG_2.png');
  assert.equal(claimPath(owners, 'Screens/Home/bg', 'png', 'k1'), 'Screens/Home/bg.png');
});
