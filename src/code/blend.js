// Blend mode Photoshop (theo tên của ag-psd) -> BlendMode của Figma.
const FIGMA_BLEND_MODES = new Set([
  'PASS_THROUGH', 'NORMAL', 'DARKEN', 'MULTIPLY', 'LINEAR_BURN', 'COLOR_BURN',
  'LIGHTEN', 'SCREEN', 'LINEAR_DODGE', 'COLOR_DODGE', 'OVERLAY', 'SOFT_LIGHT',
  'HARD_LIGHT', 'DIFFERENCE', 'EXCLUSION', 'HUE', 'SATURATION', 'COLOR', 'LUMINOSITY',
]);

/**
 * @param {string | undefined} psdMode ví dụ 'color dodge', 'pass through'
 * @param {string} fallback
 * @returns {{mode: string, supported: boolean}}
 */
export function toFigmaBlendMode(psdMode, fallback = 'NORMAL') {
  if (!psdMode) return { mode: fallback, supported: true };
  const mode = String(psdMode).trim().toUpperCase().replace(/\s+/g, '_');
  if (FIGMA_BLEND_MODES.has(mode)) return { mode, supported: true };
  return { mode: fallback, supported: false };
}
