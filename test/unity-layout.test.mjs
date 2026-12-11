import { test } from 'node:test';
import { PNG } from 'pngjs';
import assert from 'node:assert/strict';
import {
  rectTransform,
  padBox,
  pngSize,
  exportBox,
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

test('padBox: nới khung theo phần ảnh tràn ra ngoài, scale theo instance, xoay đúng trục', () => {
  const r = (b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v * 1000) / 1000 + 0]));
  const pad = { left: 10, top: 20, right: 20, bottom: 10, w: 100, h: 80 };
  // cùng kích thước component
  assert.deepEqual(r(padBox({ x: 100, y: 200, w: 100, h: 80, rotation: 0 }, pad)), { x: 90, y: 180, w: 130, h: 110, rotation: 0 });
  // instance x2 -> phần tràn x2
  assert.deepEqual(r(padBox({ x: 0, y: 0, w: 200, h: 160, rotation: 0 }, pad)), { x: -20, y: -40, w: 260, h: 220, rotation: 0 });
  // ảnh render nhỏ hơn khung (khung có vùng trống)
  const inner = { left: -10, top: -10, right: -10, bottom: -10, w: 100, h: 80 };
  assert.deepEqual(r(padBox({ x: 0, y: 0, w: 100, h: 80, rotation: 0 }, inner)), { x: 10, y: 10, w: 80, h: 60, rotation: 0 });
  // xoay 90° ngược chiều kim đồng hồ: phần tràn bên phải (trục local) nằm phía trên màn hình -> tâm dịch lên
  const right = { left: 0, top: 0, right: 20, bottom: 0, w: 100, h: 80 };
  assert.deepEqual(r(padBox({ x: 0, y: 0, w: 100, h: 80, rotation: 90 }, right)), { x: -10, y: -10, w: 120, h: 80, rotation: 90 });
});

test('pngSize / exportBox: khung ảnh = đúng kích thước file PNG export, tâm theo vùng render', () => {
  const png = new Uint8Array(PNG.sync.write(new PNG({ width: 902, height: 1017 })));
  assert.deepEqual(pngSize(png), { width: 902, height: 1017 });
  assert.equal(pngSize(new Uint8Array([0xff, 0xd8, 0xff])), null, 'không phải PNG');
  // vùng render 120×100 tại (5, 5), file PNG 130×110 -> nới đều quanh tâm
  assert.deepEqual(exportBox({ x: 5, y: 5, width: 120, height: 100 }, { width: 130, height: 110 }), { x: 0, y: 0, w: 130, h: 110, rotation: 0, mirrored: false });
  assert.deepEqual(exportBox({ x: 5, y: 5, width: 120, height: 100 }, null), { x: 5, y: 5, w: 120, h: 100, rotation: 0, mirrored: false });
});
