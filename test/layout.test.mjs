import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupPathOf, gridPositions, contentBottom, fitBox, rightOf, pushApart } from '../src/code/layout.js';

test('groupPathOf', () => {
  assert.equal(groupPathOf('Avatars/avatar_0'), 'Avatars');
  assert.equal(groupPathOf('Avatars/Icons/close'), 'Avatars/Icons');
  assert.equal(groupPathOf('logo'), '');
  assert.equal(groupPathOf(' Avatars / avatar_0 '), 'Avatars');
  assert.equal(groupPathOf(''), '');
});

test('gridPositions: bắt đầu từ start, xuống hàng khi quá rộng', () => {
  const sizes = [
    { width: 900, height: 100 },
    { width: 900, height: 200 },
    { width: 900, height: 50 },
  ];
  assert.deepEqual(gridPositions(sizes, { startX: 40, startY: 300, maxRowWidth: 2000, gap: 40 }), [
    { x: 40, y: 300 },
    { x: 980, y: 300 },
    { x: 40, y: 540 }, // 300 + max(100, 200) + 40
  ]);
});

test('gridPositions: phần tử rộng hơn maxRowWidth vẫn đặt ở đầu hàng', () => {
  assert.deepEqual(gridPositions([{ width: 3000, height: 10 }, { width: 10, height: 10 }], { maxRowWidth: 2000, gap: 40 }), [
    { x: 0, y: 0 },
    { x: 0, y: 50 },
  ]);
});

test('contentBottom / fitBox', () => {
  const kids = [
    { x: 40, y: 40, width: 183, height: 183 },
    { x: 263, y: 40, width: 182, height: 200 },
  ];
  assert.equal(contentBottom(kids), 240);
  assert.equal(contentBottom([]), null);
  assert.deepEqual(fitBox(kids, 40), { width: 485, height: 280 });
  assert.deepEqual(fitBox([], 40), { width: 100, height: 100 });
});

test('rightOf: node mới đặt bên phải các node đang có, hàng trên cùng', () => {
  assert.deepEqual(rightOf([], 40, 40), { x: 40, y: 40 });
  assert.deepEqual(rightOf([{ x: 40, y: 40, width: 400, height: 300 }, { x: 40, y: 400, width: 900, height: 10 }], 40, 40), { x: 980, y: 40 });
});

test('pushApart: chỉ đẩy node bị chồng, dây chuyền sang phải', () => {
  // Common (0) lớn ra chồng lên tính năng 1; tính năng 1 bị đẩy lại chồng lên tính năng 2
  const boxes = [
    { x: 40, y: 40, width: 1000, height: 500 },
    { x: 500, y: 40, width: 400, height: 300 },
    { x: 940, y: 40, width: 400, height: 300 },
    { x: 40, y: 2000, width: 400, height: 300 }, // hàng khác: không đụng
  ];
  assert.deepEqual(pushApart(boxes, 40), [40, 1080, 1520, 40]);
  assert.deepEqual(pushApart([{ x: 0, y: 0, width: 10, height: 10 }, { x: 50, y: 0, width: 10, height: 10 }], 40), [0, 50]);
});
