import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, matchComponent, normalizeName, lastSegment } from '../src/code/components.js';
import { toFigmaBlendMode } from '../src/code/blend.js';

const index = buildIndex([
  { name: 'Avatars/avatar_0', target: 'A0' },
  { name: 'Avatars/avatar_1', target: 'A1' },
  { name: 'Icons/close', target: 'IC' },
  { name: 'Buttons/close', target: 'BC' },
  { name: 'Logo', target: 'LOGO' },
]);

test('normalize / lastSegment', () => {
  assert.equal(normalizeName('  Avatars / Avatar_0 '), 'avatars/avatar_0');
  assert.equal(lastSegment('Avatars/avatar_0'), 'avatar_0');
  assert.equal(lastSegment('Logo'), 'logo');
});

test('khớp đủ tên, không phân biệt hoa thường', () => {
  assert.deepEqual(matchComponent('avatars/AVATAR_0', index), { target: 'A0', name: 'Avatars/avatar_0', how: 'full' });
  assert.equal(matchComponent('Logo', index).target, 'LOGO');
});

test('khớp phần cuối khi duy nhất', () => {
  assert.deepEqual(matchComponent('avatar_1', index), { target: 'A1', name: 'Avatars/avatar_1', how: 'tail' });
  assert.equal(matchComponent('Old/avatar_0', index).target, 'A0');
});

test('phần cuối trùng nhiều component -> mơ hồ', () => {
  const m = matchComponent('close', index);
  assert.equal(m.target, null);
  assert.deepEqual(m.ambiguous.sort(), ['Buttons/close', 'Icons/close']);
  assert.equal(matchComponent('Icons/close', index).target, 'IC');
});

test('không khớp', () => {
  assert.equal(matchComponent('Background', index), null);
  assert.equal(matchComponent('   ', index), null);
});

test('blend mode PSD -> Figma', () => {
  assert.deepEqual(toFigmaBlendMode('color dodge'), { mode: 'COLOR_DODGE', supported: true });
  assert.deepEqual(toFigmaBlendMode('pass through', 'PASS_THROUGH'), { mode: 'PASS_THROUGH', supported: true });
  assert.deepEqual(toFigmaBlendMode(undefined), { mode: 'NORMAL', supported: true });
  assert.deepEqual(toFigmaBlendMode('dissolve'), { mode: 'NORMAL', supported: false });
});
