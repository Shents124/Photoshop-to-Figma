import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFontIndex, matchFont } from '../src/code/fonts.js';
import { psdText, textEffects } from '../src/ui/text.js';
import { psdToTree } from '../src/ui/psd.js';

const fonts = buildFontIndex([
  { family: 'Roboto', style: 'Regular' },
  { family: 'Roboto', style: 'Bold' },
  { family: 'Roboto', style: 'Bold Italic' },
  { family: 'Arial', style: 'Regular' },
  { family: 'Arial', style: 'Bold' },
  { family: 'SVN-Gilroy', style: 'Regular' },
  { family: 'Burbank Big Condensed', style: 'Black' },
]);
const font = (ps) => {
  const m = matchFont(ps, fonts);
  return m && `${m.font.family}/${m.font.style}/${m.how}`;
};

test('font PostScript (PSD) -> font Figma', () => {
  assert.equal(font('Roboto-Bold'), 'Roboto/Bold/exact');
  assert.equal(font('Roboto-BoldItalic'), 'Roboto/Bold Italic/exact');
  assert.equal(font('Roboto-Regular'), 'Roboto/Regular/exact');
  assert.equal(font('ArialMT'), 'Arial/Regular/exact');
  assert.equal(font('Arial-BoldMT'), 'Arial/Bold/exact');
  assert.equal(font('BurbankBigCondensed-Black'), 'Burbank Big Condensed/Black/exact');
  // có họ, thiếu kiểu -> Regular của họ đó
  assert.equal(font('Roboto-Thin'), 'Roboto/Regular/family');
  assert.equal(font('SVN-Gilroy-Black'), 'SVN-Gilroy/Regular/family');
  assert.equal(font('Montserrat-Bold'), null);
});

const textLayer = (text, extra = {}) => ({
  name: 't',
  left: 10,
  top: 20,
  right: 110,
  bottom: 50,
  text: {
    text,
    transform: [1, 0, 0, 1, 10, 45],
    style: { font: { name: 'Roboto-Bold' }, fontSize: 24, fillColor: { r: 255, g: 0, b: 0 }, autoLeading: true },
    paragraphStyle: { justification: 'center' },
    ...extra,
  },
});

test('psdText: chữ, cỡ (nhân transform), màu, căn lề, nhiều style', () => {
  const layer = textLayer('Gold: 100', {
    transform: [2, 0, 0, 2, 10, 45],
    styleRuns: [
      { length: 6, style: {} },
      { length: 3, style: { fillColor: { r: 255, g: 255, b: 0 }, fontCaps: 2, tracking: 50 } },
    ],
  });
  const { text, warnings } = psdText(layer);
  assert.deepEqual(warnings, []);
  assert.equal(text.characters, 'Gold: 100');
  assert.equal(text.align, 'CENTER');
  assert.equal(text.box, null);
  assert.deepEqual(
    text.runs.map((r) => [r.start, r.end, r.font, r.size, r.color.g, r.caps, r.tracking]),
    [
      [0, 6, 'Roboto-Bold', 48, 0, 'ORIGINAL', 0],
      [6, 9, 'Roboto-Bold', 48, 1, 'UPPER', 50],
    ],
  );
});

test('psdText: box text, leading, Shift+Enter, color overlay', () => {
  const layer = textLayer('a\u0003b', {
    shapeType: 'box',
    boxBounds: [0, 0, 200, 80],
    style: { font: { name: 'Roboto-Bold' }, fontSize: 20, autoLeading: false, leading: 30, fillColor: { r: 0, g: 0, b: 0 } },
  });
  const { text } = psdText(layer, { overlay: { color: { r: 1, g: 1, b: 1 }, opacity: 0.5 } });
  assert.equal(text.characters, 'a\nb');
  assert.deepEqual(text.box, { x: 10, y: 45, width: 200, height: 80 });
  assert.equal(text.runs[0].leading, 30);
  assert.deepEqual(text.runs[0].color, { r: 0.5, g: 0.5, b: 0.5 });
});

test('psdText: text xoay / warp -> không chuyển (chèn ảnh)', () => {
  assert.match(psdText(textLayer('x', { transform: [0.7, 0.7, -0.7, 0.7, 0, 0] })).reason, /xoay/);
  assert.match(psdText(textLayer('x', { warp: { style: 'arc' } })).reason, /warp/);
  assert.match(psdText(textLayer('   ')).reason, /rỗng/);
});

test('textEffects: stroke màu trơn + color overlay; stroke gradient không nhận', () => {
  const fx = textEffects({
    stroke: [{ enabled: true, size: { value: 3, units: 'Pixels' }, position: 'outside', fillType: 'color', color: { r: 0, g: 0, b: 0 }, opacity: 1 }],
    solidFill: [{ enabled: true, color: { r: 255, g: 255, b: 255 }, opacity: 1 }],
  });
  assert.deepEqual(fx.stroke, { color: { r: 0, g: 0, b: 0 }, opacity: 1, size: 3, position: 'outside' });
  assert.deepEqual(fx.handled, ['Stroke', 'Color Overlay']);
  assert.equal(textEffects({ stroke: [{ enabled: true, fillType: 'gradient' }] }).stroke, null);
});

test('psdToTree: text layer có `text`, stroke không còn bị báo "không chuyển được"', async () => {
  const px = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
  const layer = {
    ...textLayer('PLAY'),
    imageData: px,
    effects: {
      stroke: [{ enabled: true, size: { value: 2 }, fillType: 'color', color: { r: 0, g: 0, b: 0 } }],
      bevel: { enabled: true },
    },
  };
  const tree = await psdToTree({ width: 200, height: 100, children: [layer] }, { name: 'x', encode: () => 'png', hash: () => 'h' });
  const item = tree.children[0];
  assert.equal(item.text.characters, 'PLAY');
  assert.equal(item.text.stroke.size, 2);
  assert.equal(item.hash, null);
  const msg = tree.warnings.map((w) => w.message).join('\n');
  assert.match(msg, /Bevel/);
  assert.doesNotMatch(msg, /Stroke/);
});
