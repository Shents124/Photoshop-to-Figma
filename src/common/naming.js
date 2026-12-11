// Quy tắc tên layer: snake_case (tên layer -> tên node Figma -> tên GameObject / file sprite trong Unity).
//  - Tên mặc định của Photoshop ("Layer 1", "Group 2", "Shape 3", "Vector Smart Object"...) -> cảnh báo cần đặt lại tên.
//  - Tên khác chưa đúng snake_case -> tự đổi: "Btn Close" -> "btn_close", "bgPopup" -> "bg_popup",
//    "Nút đóng" -> "nut_dong", "icon_gear copy 2" -> "icon_gear". Dấu "/" (tên component theo nhóm) được giữ.
// Thuần JS, test được bằng Node. CÙNG thuật toán với photoshop/export-for-figma.jsx (đoạn <naming>);
// test/naming.test.mjs kiểm tra 2 bản cho cùng kết quả.

// Chữ có dấu tiếng Việt -> chữ không dấu (bảng tường minh để bản ExtendScript ES3 dùng y hệt).
const VI_FROM = '\u00e0\u00e1\u1ea1\u1ea3\u00e3\u00e2\u1ea7\u1ea5\u1ead\u1ea9\u1eab\u0103\u1eb1\u1eaf\u1eb7\u1eb3\u1eb5\u00e8\u00e9\u1eb9\u1ebb\u1ebd\u00ea\u1ec1\u1ebf\u1ec7\u1ec3\u1ec5\u00ec\u00ed\u1ecb\u1ec9\u0129\u00f2\u00f3\u1ecd\u1ecf\u00f5\u00f4\u1ed3\u1ed1\u1ed9\u1ed5\u1ed7\u01a1\u1edd\u1edb\u1ee3\u1edf\u1ee1\u00f9\u00fa\u1ee5\u1ee7\u0169\u01b0\u1eeb\u1ee9\u1ef1\u1eed\u1eef\u1ef3\u00fd\u1ef5\u1ef7\u1ef9\u0111\u00c0\u00c1\u1ea0\u1ea2\u00c3\u00c2\u1ea6\u1ea4\u1eac\u1ea8\u1eaa\u0102\u1eb0\u1eae\u1eb6\u1eb2\u1eb4\u00c8\u00c9\u1eb8\u1eba\u1ebc\u00ca\u1ec0\u1ebe\u1ec6\u1ec2\u1ec4\u00cc\u00cd\u1eca\u1ec8\u0128\u00d2\u00d3\u1ecc\u1ece\u00d5\u00d4\u1ed2\u1ed0\u1ed8\u1ed4\u1ed6\u01a0\u1edc\u1eda\u1ee2\u1ede\u1ee0\u00d9\u00da\u1ee4\u1ee6\u0168\u01af\u1eea\u1ee8\u1ef0\u1eec\u1eee\u1ef2\u00dd\u1ef4\u1ef6\u1ef8\u0110';
const VI_TO = 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyydAAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYD';

export function stripVietnamese(s) {
  let out = '';
  for (const c of String(s)) {
    const k = VI_FROM.indexOf(c);
    out += k >= 0 ? VI_TO.charAt(k) : c;
  }
  return out;
}

/** 1 đoạn tên -> snake_case ('' nếu không còn ký tự nào dùng được). */
export function snakeCase(name) {
  let s = stripVietnamese(String(name || '').replace(/(\s+copy(\s+\d+)?)+$/i, ''));
  s = s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2');
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

/** Tên có thể chứa "/" (nhóm component): đổi từng đoạn, bỏ đoạn rỗng. */
export function snakePath(name) {
  return String(name || '')
    .split('/')
    .map(snakeCase)
    .filter(Boolean)
    .join('/');
}

export function isSnakeCase(name) {
  return /^[a-z0-9]+(_[a-z0-9]+)*(\/[a-z0-9]+(_[a-z0-9]+)*)*$/.test(String(name || ''));
}

const DEFAULT_NAME =
  /^((layer|group|shape|rectangle|rounded_rectangle|ellipse|polygon|line|star|path|frame|color_fill|gradient_fill|pattern_fill|lop|nhom|hinh)_\d+|vector_smart_object(_\d+)?)$/;

/** Tên Photoshop tự đặt ("Layer 1", "Group 2 copy", "Vector Smart Object"...), nhận cả tên gốc lẫn tên đã snake_case. */
export function isDefaultName(name) {
  return DEFAULT_NAME.test(snakeCase(name));
}

/** Text layer chưa đặt tên: Photoshop tự lấy nội dung chữ làm tên. */
export function isAutoTextName(name, text) {
  const n = String(name || '').trim();
  const t = String(text || '').replace(/[\r\n\u0003]+/g, ' ').trim();
  return n.length > 0 && (n === t || (n.length >= 30 && t.indexOf(n) === 0));
}

/**
 * Layer / group dùng để demo (dữ liệu mẫu, avatar mẫu…): tên bắt đầu bằng "demo_" hoặc đúng là "demo".
 * Vẫn dựng trong Figma để xem bố cục, nhưng KHÔNG xuất sang Unity và không gộp thành component dùng chung.
 */
export function isDemoName(name) {
  const parts = String(name || '').split('/');
  return /^demo(_|$)/.test(snakeCase(parts[parts.length - 1]));
}

/** Frame gốc chứa ảnh dùng chung: "Common", "common", "COMMON". */
export function isCommonName(name) {
  return snakeCase(name) === 'common';
}

/** Text được xuất sang Unity: tên txt_* (vd "txt_score", "Txt Score"); text khác bỏ qua. */
export function isTxtName(name) {
  const parts = String(name || '').split('/');
  return /^txt(_|$)/.test(snakeCase(parts[parts.length - 1]));
}

/** Bỏ đuôi "_export" do script Photoshop thêm vào tên file ("Warrior_Shop_main_export" -> "Warrior_Shop_main"). */
export function stripExportSuffix(name) {
  return String(name || '').trim().replace(/[_\s-]*export$/i, '');
}

/**
 * Tên file PSD "{dự án}_{tính năng}_{phần}" (tách ở 2 dấu "_" đầu; phần được chứa "_"), đuôi "_export" tự bỏ.
 *   "Warrior_Leaderboard_tab_1_export" -> {project: "Warrior", feature: "Leaderboard", part: "tab_1", screen: "Leaderboard_tab_1"}
 * Sai dạng -> null.
 */
export function parsePsdName(name) {
  const base = stripExportSuffix(name);
  const m = /^([^_]+)_([^_]+)_(.+)$/.exec(base);
  if (!m) return null;
  const [project, feature, part] = [m[1].trim(), m[2].trim(), m[3].trim()];
  if (!project || !feature || !part) return null;
  return { project, feature, part, base, screen: `${feature}_${part}` };
}
