// Font trong PSD (tên PostScript, vd "Roboto-Bold", "ArialMT") -> font của Figma ({family, style}).
// Thuần JS, test được bằng Node.

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const REGULAR = new Set(['regular', 'normal', 'book', 'roman', 'plain', '400']);
const stripVendor = (n) => n.replace(/(mt|ps)+$/, ''); // ArialMT, TimesNewRomanPSMT

export const FALLBACK_FONT = { family: 'Inter', style: 'Regular' };

/** @param {{family: string, style: string}[]} fontNames kết quả figma.listAvailableFontsAsync() */
export function buildFontIndex(fontNames) {
  const exact = new Map();
  const families = new Map();
  for (const f of fontNames) {
    const k = norm(f.family + f.style);
    if (!exact.has(k)) exact.set(k, f);
    if (REGULAR.has(norm(f.style)) && !exact.has(norm(f.family))) exact.set(norm(f.family), f);
    const fam = norm(f.family);
    if (!families.has(fam)) families.set(fam, []);
    families.get(fam).push(f);
  }
  return { exact, families };
}

/**
 * @returns {{font: {family: string, style: string}, how: 'exact' | 'family'} | null}
 *   exact : đúng font + style; family: có family nhưng không có style đó (dùng Regular)
 */
export function matchFont(psName, index) {
  const n = norm(psName);
  if (!n) return null;
  for (const key of [n, stripVendor(n), n.replace(/regular$/, '')]) {
    if (index.exact.has(key)) return { font: index.exact.get(key), how: 'exact' };
  }
  // "SVN-Gilroy-Black" khi máy chỉ có "SVN-Gilroy Regular": thử bỏ dần phần sau dấu "-"
  const parts = String(psName).split('-');
  const familyKeys = [n, stripVendor(n)];
  for (let i = parts.length - 1; i >= 1; i--) familyKeys.push(norm(parts.slice(0, i).join('')));
  for (const key of familyKeys) {
    const fam = index.families.get(key) || index.families.get(stripVendor(key));
    if (fam && fam.length) return { font: fam.find((f) => REGULAR.has(norm(f.style))) || fam[0], how: 'family' };
  }
  return null;
}
