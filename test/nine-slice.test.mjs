import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nineSlice, unityBorder, borderLabel } from '../src/code/nine-slice.js';

const p = (name, x, y, w, h, horizontal, vertical) => ({ name, x, y, w, h, horizontal, vertical });

/** 9 mảnh chuẩn: khung 100×60, viền trái 10, phải 20, trên 8, dưới 12. */
function grid() {
  const [W, H, L, R, T, B] = [100, 60, 10, 20, 8, 12];
  const cols = [
    [0, L, 'MIN'],
    [L, W - L - R, 'STRETCH'],
    [W - R, R, 'MAX'],
  ];
  const rows = [
    [0, T, 'MIN'],
    [T, H - T - B, 'STRETCH'],
    [H - B, B, 'MAX'],
  ];
  const pieces = [];
  rows.forEach(([y, h, v], r) => cols.forEach(([x, w, hz], c) => pieces.push(p(`p${r}${c}`, x, y, w, h, hz, v))));
  return { size: { w: W, h: H }, pieces };
}

test('nineSlice: đủ 9 mảnh -> border theo cột / hàng cố định', () => {
  const { size, pieces } = grid();
  assert.deepEqual(nineSlice(size, pieces), { border: { left: 10, right: 20, top: 8, bottom: 12 } });
});

test('nineSlice: 3-slice ngang (chiều dọc phủ hết) -> chỉ có trái / phải', () => {
  const size = { w: 120, h: 40 };
  const pieces = [p('left', 0, 0, 16, 40, 'MIN', 'MIN'), p('mid', 16, 0, 88, 40, 'STRETCH', 'STRETCH'), p('right', 104, 0, 16, 40, 'MAX', 'MIN')];
  assert.deepEqual(nineSlice(size, pieces), { border: { left: 16, right: 16, top: 0, bottom: 0 } });
});

test('nineSlice: mảnh giữa phủ cả component nằm dưới các góc -> vẫn nhận', () => {
  const size = { w: 100, h: 100 };
  const pieces = [
    p('fill', 0, 0, 100, 100, 'STRETCH', 'STRETCH'),
    p('tl', 0, 0, 12, 12, 'MIN', 'MIN'),
    p('tr', 88, 0, 12, 12, 'MAX', 'MIN'),
    p('bl', 0, 88, 12, 12, 'MIN', 'MAX'),
    p('br', 88, 88, 12, 12, 'MAX', 'MAX'),
  ];
  assert.deepEqual(nineSlice(size, pieces), { border: { left: 12, right: 12, top: 12, bottom: 12 } });
});

test('nineSlice: không có Stretch / chỉ 1 mảnh / chỉ giãn cả ảnh -> null', () => {
  const size = { w: 100, h: 60 };
  assert.equal(nineSlice(size, [p('a', 0, 0, 50, 60, 'MIN', 'MIN'), p('b', 50, 0, 50, 60, 'MAX', 'MIN')]), null);
  assert.equal(nineSlice(size, [p('a', 0, 0, 100, 60, 'STRETCH', 'STRETCH')]), null);
  assert.equal(nineSlice(size, [p('a', 0, 0, 100, 60, 'STRETCH', 'STRETCH'), p('b', 0, 0, 100, 60, 'STRETCH', 'STRETCH')]), null);
});

test('nineSlice: có Stretch nhưng không ra lưới -> problem', () => {
  const { size, pieces } = grid();
  const center = pieces.map((x) => (x.name === 'p11' ? { ...x, horizontal: 'CENTER' } : x));
  assert.match(nineSlice(size, center).problem, /Center/);

  const uneven = pieces.map((x) => (x.name === 'p10' ? { ...x, w: 14 } : x)); // cạnh trái rộng hơn góc
  assert.match(nineSlice(size, uneven).problem, /neo Left không cùng mép/);

  const gap = pieces.map((x) => (x.name === 'p11' ? { ...x, x: 30, w: 30 } : x)); // mảnh giữa không phủ kín
  assert.match(nineSlice(size, gap).problem, /không phủ kín phần giữa/);

  const loose = pieces.map((x) => (x.name === 'p00' ? { ...x, x: 5 } : x));
  assert.match(nineSlice(size, loose).problem, /không sát mép trái/);

  const outside = pieces.map((x) => (x.name === 'p22' ? { ...x, w: 40 } : x));
  assert.match(nineSlice(size, outside).problem, /ngoài khung/);
});

test('unityBorder / borderLabel', () => {
  const border = { left: 10, right: 20, top: 8, bottom: 12 };
  assert.deepEqual(unityBorder(border), { x: 10, y: 12, z: 20, w: 8 });
  assert.deepEqual(unityBorder(null), { x: 0, y: 0, z: 0, w: 0 });
  assert.equal(borderLabel(border), '8/20/12/10');
});
