import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertEffects, toRgb } from '../src/ui/effects.js';

const px = (value) => ({ units: 'Pixels', value });

test('toRgb', () => {
  assert.deepEqual(toRgb({ r: 255, g: 0, b: 51 }), { r: 1, g: 0, b: 0.2 });
  assert.deepEqual(toRgb({ fr: 0.5, fg: 0.25, fb: 1 }), { r: 0.5, g: 0.25, b: 1 });
  assert.deepEqual(toRgb(undefined), { r: 0, g: 0, b: 0 });
});

test('Drop Shadow: góc 120° (global light), distance 10, size 20, spread 25%', () => {
  const { effects, unsupported } = convertEffects(
    {
      dropShadow: [{
        enabled: true, color: { r: 0, g: 0, b: 0 }, opacity: 0.6, useGlobalLight: true, angle: 30,
        distance: px(10), size: px(20), choke: px(25),
      }],
    },
    120,
  );
  assert.deepEqual(unsupported, []);
  assert.equal(effects.length, 1);
  const e = effects[0];
  assert.equal(e.type, 'DROP_SHADOW');
  assert.deepEqual(e.offset, { x: 5, y: 8.66 }); // ánh sáng từ trên-trái -> bóng xuống-phải
  assert.equal(e.radius, 15);
  assert.equal(e.spread, 5);
  assert.deepEqual(e.color, { r: 0, g: 0, b: 0, a: 0.6 });
  assert.equal(e.showShadowBehindNode, false);
});

test('Drop Shadow không dùng global light -> dùng góc riêng', () => {
  const { effects } = convertEffects({ dropShadow: [{ useGlobalLight: false, angle: 90, distance: px(4), size: px(0) }] }, 120);
  assert.deepEqual(effects[0].offset, { x: 0, y: 4 });
});

test('Inner Shadow, Outer Glow, Inner Glow', () => {
  const { effects } = convertEffects({
    innerShadow: [{ enabled: true, angle: 90, useGlobalLight: false, distance: px(2), size: px(3) }],
    outerGlow: { enabled: true, size: px(12), color: { r: 255, g: 255, b: 0 }, opacity: 0.8 },
    innerGlow: { enabled: true, size: px(6), gradient: { colorStops: [{ color: { r: 0, g: 0, b: 255 } }] } },
  });
  assert.deepEqual(effects.map((e) => e.type), ['DROP_SHADOW', 'INNER_SHADOW', 'INNER_SHADOW']);
  assert.deepEqual(effects[0].offset, { x: 0, y: 0 }); // outer glow
  assert.equal(effects[0].radius, 12);
  assert.deepEqual(effects[0].color, { r: 1, g: 1, b: 0, a: 0.8 });
  assert.deepEqual(effects[2].color, { r: 0, g: 0, b: 1, a: 0.75 }); // inner glow lấy màu gradient
});

test('effect tắt / disabled bị bỏ qua', () => {
  assert.equal(convertEffects({ dropShadow: [{ enabled: false, size: px(5) }] }).effects.length, 0);
  assert.equal(convertEffects({ disabled: true, dropShadow: [{ enabled: true }] }).effects.length, 0);
  assert.deepEqual(convertEffects(undefined), { effects: [], unsupported: [] });
});

test('liệt kê effect không chuyển được', () => {
  const { unsupported } = convertEffects({
    stroke: [{ enabled: true }],
    bevel: { enabled: true },
    solidFill: [{ enabled: false }],
    gradientOverlay: [{ enabled: true }],
  });
  assert.deepEqual(unsupported, ['Stroke', 'Bevel & Emboss', 'Gradient Overlay']);
});
