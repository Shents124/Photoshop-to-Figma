import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupPathOf, gridPositions, contentBottom, fitBox } from '../src/code/layout.js';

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
