// Layer Style của Photoshop (theo ag-psd) -> Effect của Figma. Thuần JS, test được bằng Node.
// Chuyển được (gần đúng): Drop Shadow, Inner Shadow, Outer Glow, Inner Glow.
// Không chuyển được: Stroke, Bevel & Emboss, Satin, Color/Gradient/Pattern Overlay.

const round = (n) => Math.round(n * 100) / 100 + 0; // + 0 để -0 thành 0
export const isOn = (fx) => Boolean(fx) && fx.enabled !== false;
export const asList = (v) => (Array.isArray(v) ? v : v ? [v] : []);

export function px(units, fallback = 0) {
  if (units == null) return fallback;
  if (typeof units === 'number') return units;
  return typeof units.value === 'number' ? units.value : fallback;
}

/** Spread/Choke của Photoshop là phần trăm (dù được lưu với đơn vị Pixels). */
function percent(units) {
  return Math.max(0, Math.min(100, px(units, 0))) / 100;
}

/** Color của ag-psd -> {r,g,b} 0..1 */
export function toRgb(color) {
  if (!color) return { r: 0, g: 0, b: 0 };
  if ('fr' in color) return { r: color.fr, g: color.fg, b: color.fb };
  if ('r' in color) return { r: color.r / 255, g: color.g / 255, b: color.b / 255 };
  return { r: 0, g: 0, b: 0 }; // HSB/CMYK/Lab: hiếm gặp trong effect, dùng đen
}

function glowColor(fx) {
  if (fx.color) return fx.color;
  const stops = fx.gradient && fx.gradient.colorStops;
  return stops && stops.length ? stops[0].color : undefined;
}

function shadow(type, fx, globalAngle) {
  const angle = fx.useGlobalLight !== false && globalAngle != null ? globalAngle : fx.angle != null ? fx.angle : 120;
  const distance = px(fx.distance);
  const size = px(fx.size);
  const choke = percent(fx.choke);
  const rad = (angle * Math.PI) / 180;
  const effect = {
    type,
    color: { ...toRgb(fx.color), a: fx.opacity == null ? 0.75 : fx.opacity },
    offset: { x: round(-Math.cos(rad) * distance), y: round(Math.sin(rad) * distance) },
    radius: round(size * (1 - choke)),
    spread: round(size * choke),
    visible: true,
    blendMode: 'NORMAL',
  };
  if (type === 'DROP_SHADOW') effect.showShadowBehindNode = false;
  return effect;
}

function glow(type, fx) {
  const size = px(fx.size);
  const choke = percent(fx.choke);
  const effect = {
    type,
    color: { ...toRgb(glowColor(fx)), a: fx.opacity == null ? 0.75 : fx.opacity },
    offset: { x: 0, y: 0 },
    radius: round(size * (1 - choke)),
    spread: round(size * choke),
    visible: true,
    blendMode: 'NORMAL',
  };
  if (type === 'DROP_SHADOW') effect.showShadowBehindNode = false;
  return effect;
}

const UNSUPPORTED = [
  ['stroke', 'Stroke'],
  ['bevel', 'Bevel & Emboss'],
  ['satin', 'Satin'],
  ['solidFill', 'Color Overlay'],
  ['gradientOverlay', 'Gradient Overlay'],
  ['patternOverlay', 'Pattern Overlay'],
];

/**
 * @param {import('ag-psd').LayerEffectsInfo | undefined} effects
 * @param {number | undefined} globalAngle psd.imageResources.globalAngle
 * @returns {{effects: object[], unsupported: string[]}}
 */
export function convertEffects(effects, globalAngle) {
  const out = { effects: [], unsupported: [] };
  if (!effects || effects.disabled) return out;

  // Figma vẽ effect theo thứ tự danh sách; để shadow trước, inner sau cho dễ đọc.
  for (const fx of asList(effects.dropShadow).filter(isOn)) out.effects.push(shadow('DROP_SHADOW', fx, globalAngle));
  if (isOn(effects.outerGlow)) out.effects.push(glow('DROP_SHADOW', effects.outerGlow));
  for (const fx of asList(effects.innerShadow).filter(isOn)) out.effects.push(shadow('INNER_SHADOW', fx, globalAngle));
  if (isOn(effects.innerGlow)) out.effects.push(glow('INNER_SHADOW', effects.innerGlow));

  for (const [key, label] of UNSUPPORTED) {
    if (asList(effects[key]).some(isOn)) out.unsupported.push(label);
  }
  return out;
}
