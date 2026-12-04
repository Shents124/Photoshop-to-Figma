// Text layer PSD (ag-psd layer.text) -> dữ liệu để dựng TEXT trong Figma. Thuần JS, test được bằng Node.

import { toRgb, isOn, asList, px } from './effects.js';

const round = (n) => Math.round(n * 100) / 100 + 0;

const JUSTIFY = {
  left: 'LEFT',
  right: 'RIGHT',
  center: 'CENTER',
  'justify-left': 'JUSTIFIED',
  'justify-right': 'JUSTIFIED',
  'justify-center': 'JUSTIFIED',
  'justify-all': 'JUSTIFIED',
};

const mix = (a, b, t) => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t });

/**
 * Stroke (màu trơn) và Color Overlay của text: Figma làm được trực tiếp trên TEXT.
 * @returns {{stroke: object | null, overlay: object | null, handled: string[]}} handled: tên effect đã xử lý
 */
export function textEffects(effects) {
  const out = { stroke: null, overlay: null, handled: [] };
  if (!effects || effects.disabled) return out;
  const strokes = asList(effects.stroke).filter(isOn);
  if (strokes.length === 1 && (strokes[0].fillType || 'color') === 'color') {
    const s = strokes[0];
    out.stroke = {
      color: toRgb(s.color),
      opacity: s.opacity == null ? 1 : s.opacity,
      size: px(s.size, 1),
      position: s.position || 'outside',
    };
    out.handled.push('Stroke');
  }
  const overlays = asList(effects.solidFill).filter(isOn);
  if (overlays.length) {
    const o = overlays[0]; // overlay trên cùng
    out.overlay = { color: toRgb(o.color), opacity: o.opacity == null ? 1 : o.opacity };
    out.handled.push('Color Overlay');
  }
  return out;
}

/**
 * @param {any} layer layer PSD có `text`
 * @param {{overlay?: {color: object, opacity: number}}} [fx]
 * @returns {{text: object, warnings: string[]} | {reason: string}}
 *   text.runs: [{start, end, font, size, color, leading, tracking, caps, underline, strikethrough}]
 *   text.box : khung text dạng "box" (toạ độ PSD), null nếu là "point" text
 */
export function psdText(layer, fx = {}) {
  const t = layer.text;
  if (!t || typeof t.text !== 'string') return { reason: 'Không đọc được dữ liệu text' };
  const [xx = 1, xy = 0, yx = 0, yy = 1, tx = 0, ty = 0] = t.transform || [];
  if (Math.abs(xy) > 1e-3 || Math.abs(yx) > 1e-3 || xx <= 0 || yy <= 0) return { reason: 'Text bị xoay / lật' };
  if (t.orientation === 'vertical') return { reason: 'Text dọc' };
  if (t.warp && t.warp.style && t.warp.style !== 'none') return { reason: 'Text bị warp' };
  if (t.textPath || t.textOnPath) return { reason: 'Text chạy theo path' };

  const warnings = [];
  if (Math.abs(xx - yy) / Math.max(xx, yy) > 0.01) warnings.push('Text bị co giãn không đều: dùng tỉ lệ dọc');
  const characters = t.text.replace(/\u0003/g, '\n'); // Shift+Enter của Photoshop
  if (!characters.trim()) return { reason: 'Text rỗng' };

  const base = t.style || {};
  const raw = t.styleRuns && t.styleRuns.length ? t.styleRuns : [{ length: characters.length, style: {} }];
  const overlay = fx.overlay;
  const runs = [];
  const lost = new Set();
  let pos = 0;
  for (const r of raw) {
    const s = { ...base, ...r.style };
    const start = pos;
    pos = Math.min(characters.length, pos + r.length);
    if (pos <= start) continue;
    if (s.fauxBold) lost.add('Faux Bold');
    if (s.fauxItalic) lost.add('Faux Italic');
    if ((s.horizontalScale != null && Math.abs(s.horizontalScale - 1) > 0.01) || (s.verticalScale != null && Math.abs(s.verticalScale - 1) > 0.01)) {
      lost.add('co giãn ký tự (horizontal/vertical scale)');
    }
    if (s.baselineShift) lost.add('baseline shift');
    let color = toRgb(s.fillColor || { r: 0, g: 0, b: 0 });
    if (overlay) color = mix(color, overlay.color, overlay.opacity);
    runs.push({
      start,
      end: pos,
      font: (s.font && s.font.name) || 'MyriadPro-Regular',
      size: round((s.fontSize || 12) * yy),
      color: { r: round(color.r), g: round(color.g), b: round(color.b) },
      leading: s.autoLeading === false && s.leading ? round(s.leading * yy) : null,
      tracking: s.tracking || 0, // 1/1000 em
      caps: s.fontCaps === 2 ? 'UPPER' : s.fontCaps === 1 ? 'SMALL_CAPS' : 'ORIGINAL',
      underline: Boolean(s.underline),
      strikethrough: Boolean(s.strikethrough),
    });
  }
  if (pos < characters.length && runs.length) runs[runs.length - 1].end = characters.length;
  if (lost.size) warnings.push(`Figma không có: ${[...lost].join(', ')}`);

  const para = t.paragraphStyle || {};
  const firstPara = (t.paragraphStyleRuns && t.paragraphStyleRuns[0] && t.paragraphStyleRuns[0].style) || {};
  const justification = para.justification || firstPara.justification || 'left';

  let box = null;
  if (t.shapeType === 'box' && Array.isArray(t.boxBounds) && t.boxBounds.length === 4) {
    const [l, top, r, b] = t.boxBounds;
    box = { x: round(tx + l * xx), y: round(ty + top * yy), width: round((r - l) * xx), height: round((b - top) * yy) };
  }

  return {
    text: { characters, runs, align: JUSTIFY[justification] || 'LEFT', box },
    warnings,
  };
}
