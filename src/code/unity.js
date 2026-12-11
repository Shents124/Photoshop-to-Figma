// Frame Figma -> JSON cho Unity (unity/com.zbase.figma-to-unity dựng prefab uGUI từ file này).
//
// Cấu trúc file (src/code/figma-structure.js): Dự án > Tính năng > Phần
//  - Frame "Common" của dự án   -> sprite dùng chung (frame con = thư mục con), layer cùng tên trong CÙNG dự án dùng lại sprite này
//  - Frame tính năng            -> thư mục; mỗi frame con = 1 prefab <Tính năng>/<Phần> (không có thư mục dự án)
//  - Frame có nội dung          -> prefab <Tên>
//  - Component                  -> 1 sprite dùng chung (không dựng prefab)
//  - Text: xuất mọi text (trừ demo_*). Tuỳ chọn txtOnly (đang tắt): chỉ xuất text tên txt_*
//
// Ánh xạ trong prefab:
//  - Group / Frame con          -> GameObject rỗng (Frame có nền -> Image, clip -> RectMask2D)
//  - Ảnh thường                 -> Image, sprite = ảnh gốc trong Figma (không render lại, không mất chất lượng)
//  - Instance của component    -> Image dùng chung 1 sprite: ảnh gốc nếu component chỉ là 1 ảnh, còn lại render cả component
//    (instance có chỉnh sửa bên trong -> ảnh riêng của instance). Ảnh render gồm cả phần tràn ra ngoài khung component
//    (layer con lòi ra, bóng, viền) -> khung Image nới theo phần tràn đó (padBox), không nén ảnh vào khung component
//  - Component 9-slice (nhiều mảnh ảnh + constraints Stretch, src/code/nine-slice.js) -> sprite có border, Unity dùng Image Sliced
//  - Text, vector, hình có stroke/bo góc/effect -> render thành PNG (sprite riêng)
//  - Constraints -> anchor của RectTransform; opacity của group/frame -> CanvasGroup
//
// JSON dạng danh sách phẳng (node có chỉ số cha) để JsonUtility của Unity đọc được.
import {
  round,
  rectTransform,
  padBox,
  stretchRoot,
  centeredRoot,
  commonConstraints,
  assetPath,
  imageExt,
  bytesHash,
  claimPath,
  lineHeightPx,
  letterSpacingPercent,
} from './unity-layout.js';
import { isDemoName, isTxtName } from '../common/naming.js';
import { shareName, ASPECT_TOLERANCE } from './shared.js';
import { resolveUnits, buildCommonIndex, commonDirOf, isCommonFrame, projectOf } from './figma-structure.js';
import { nineSlice, unityBorder } from './nine-slice.js';

/** Cách xuất TEXT: chữ TextMeshPro, chữ Legacy (UnityEngine.UI.Text) hoặc render thành ảnh. */
export const TEXT_MODES = ['tmp', 'legacy', 'image'];

export const FORMAT = 'figma-unity';
export const VERSION = 1;

const PREVIEW_NAME = '_PSD preview';
const SHARED_SECTION_KEY = '__psd_shared__'; // section plugin tự tạo trên page Shared (src/code/main.js)
const CONTAINERS = new Set(['FRAME', 'GROUP', 'COMPONENT', 'COMPONENT_SET']);

const errorMessage = (err) => String(err && err.message ? err.message : err);
const isVisiblePaint = (p) => p.visible !== false && (p.opacity == null || p.opacity > 0);
// fills/strokes có thể là figma.mixed (symbol) -> coi như không đơn giản
const fillsOf = (n) => ('fills' in n && Array.isArray(n.fills) ? n.fills.filter(isVisiblePaint) : []);
const strokesOf = (n) => ('strokes' in n && Array.isArray(n.strokes) ? n.strokes.filter(isVisiblePaint) : []);
const effectsOf = (n) => ('effects' in n && Array.isArray(n.effects) ? n.effects.filter((e) => e.visible !== false) : []);
const noCorners = (n) => !('cornerRadius' in n) || n.cornerRadius === 0;
const hasChildren = (n) => 'children' in n && n.children.length > 0;
const rgba = (c, a) => ({ r: round(c.r), g: round(c.g), b: round(c.b), a: round(a) });
const WHITE = { r: 1, g: 1, b: 1, a: 1 };

function singleImageFill(node) {
  const fills = fillsOf(node);
  const f = fills.length === 1 ? fills[0] : null;
  return f && f.type === 'IMAGE' && f.imageHash && f.scaleMode === 'FILL' ? f : null;
}

function singleSolidFill(node) {
  const fills = fillsOf(node);
  return fills.length === 1 && fills[0].type === 'SOLID' ? fills[0] : null;
}

const isClean = (n) => strokesOf(n).length === 0 && effectsOf(n).length === 0 && noCorners(n) && !hasChildren(n);

/** Text Unity không dựng được đúng (trả về lý do) -> render thành ảnh. */
function textProblem(node) {
  for (const seg of node.getStyledTextSegments(['fills'])) {
    const fills = seg.fills.filter(isVisiblePaint);
    if (fills.length !== 1 || fills[0].type !== 'SOLID') return 'màu chữ gradient / ảnh / nhiều lớp';
  }
  const strokes = strokesOf(node);
  if (strokes.length > 1 || (strokes.length && strokes[0].type !== 'SOLID')) return 'stroke gradient / nhiều lớp';
  if (strokes.length && typeof node.strokeWeight !== 'number') return 'độ dày stroke không đều';
  const fx = effectsOf(node);
  if (fx.some((e) => e.type !== 'DROP_SHADOW') || fx.length > 1) return 'effect ngoài 1 drop shadow';
  return null;
}

/** Node chỉ là 1 ảnh: dùng thẳng ảnh gốc làm sprite. */
const isPlainImage = (n) => Boolean(singleImageFill(n)) && isClean(n);
const isPlainSolid = (n) => Boolean(singleSolidFill(n)) && isClean(n);

/**
 * Ảnh gốc thể hiện được cả component (không cần render lại): component chính là 1 ảnh, hoặc chỉ bọc đúng 1 ảnh
 * phủ kín (Create component từ 1 layer ảnh). Không có -> null (render cả component).
 */
function soleImage(comp) {
  if (isPlainImage(comp)) return comp;
  if (!hasChildren(comp) || fillsOf(comp).length || strokesOf(comp).length || effectsOf(comp).length || !noCorners(comp)) return null;
  const kids = comp.children.filter((c) => c.visible !== false);
  const c = kids.length === 1 ? kids[0] : null;
  if (!c || c.type !== 'RECTANGLE' || !isPlainImage(c) || c.opacity < 1) return null;
  const fill = singleImageFill(c);
  if (fill.opacity != null && fill.opacity < 1) return null;
  if (c.blendMode && c.blendMode !== 'NORMAL' && c.blendMode !== 'PASS_THROUGH') return null;
  const a = absBox(comp);
  const b = absBox(c);
  const near = (x, y) => Math.abs(x - y) <= 0.5;
  return near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h) && Math.abs(b.rotation) < 0.01 && !b.mirrored ? c : null;
}

/** Tên các text bên trong (để báo: text nằm trong ảnh, dev không đổi được nội dung). */
function textsIn(node) {
  const out = [];
  const walk = (n) => {
    for (const c of n.children || []) {
      if (c.type === 'TEXT' && c.visible !== false) out.push(c.name);
      else if (c.type !== 'INSTANCE') walk(c);
    }
  };
  walk(node);
  return out;
}

const GEOMETRY_FIELDS = new Set(['width', 'height', 'x', 'y', 'relativeTransform']);

/**
 * Instance có chỉnh sửa bên trong (đổi chữ, ẩn/hiện layer con…) -> hình khác component gốc.
 * ignoreGeometry: component 9-slice, mảnh con đổi kích thước / vị trí khi kéo giãn instance là bình thường.
 */
function hasInnerOverrides(node, ignoreGeometry = false) {
  try {
    if (!node.overrides) return false;
    return node.overrides.some(
      (o) => o.id !== node.id && (!ignoreGeometry || !o.overriddenFields || o.overriddenFields.some((f) => !GEOMETRY_FIELDS.has(f))),
    );
  } catch (err) {
    return false; // API cũ không có overrides
  }
}

/**
 * Component 9-slice: {border} | {problem} | null (xem src/code/nine-slice.js).
 * Mảnh = con trực tiếp đang hiện: layer lá (ảnh / hình), không text, không xoay; component không có effect / stroke.
 */
export function nineSliceOf(comp) {
  if (!comp || comp.type !== 'COMPONENT' || !hasChildren(comp)) return null;
  const kids = comp.children.filter((c) => c.visible !== false);
  const stretchy = (c) => c.constraints && (c.constraints.horizontal === 'STRETCH' || c.constraints.vertical === 'STRETCH');
  if (kids.length < 2 || !kids.some(stretchy)) return null;
  if (effectsOf(comp).length || strokesOf(comp).length) return { problem: 'component có effect / stroke' };
  const cb = absBox(comp);
  if (Math.abs(cb.rotation) > 0.01 || cb.mirrored) return { problem: 'component bị xoay / lật' };
  const pieces = [];
  for (const c of kids) {
    if (c.type === 'TEXT') return { problem: `có text "${c.name}"` };
    if (hasChildren(c) || !c.constraints) return { problem: `"${c.name}" là group / frame, mỗi mảnh phải là 1 layer ảnh` };
    const b = absBox(c);
    if (Math.abs(b.rotation) > 0.01 || b.mirrored) return { problem: `"${c.name}" bị xoay / lật` };
    const { horizontal, vertical } = c.constraints;
    pieces.push({ name: c.name, x: b.x - cb.x, y: b.y - cb.y, w: b.w, h: b.h, horizontal, vertical });
  }
  return nineSlice({ w: cb.w, h: cb.h }, pieces);
}

function componentName(comp) {
  return comp.parent && comp.parent.type === 'COMPONENT_SET' ? `${comp.parent.name}/${comp.name}` : comp.name;
}

/** Khung chưa xoay (tâm + kích thước) và góc xoay, theo toạ độ tuyệt đối của Figma. */
function absBox(node) {
  const t = node.absoluteTransform;
  const w = node.width;
  const h = node.height;
  const cx = t[0][2] + (t[0][0] * w + t[0][1] * h) / 2;
  const cy = t[1][2] + (t[1][0] * w + t[1][1] * h) / 2;
  // Figma: góc dương = ngược chiều kim đồng hồ, giống trục z của Unity UI.
  const rotation = (-Math.atan2(t[1][0], t[0][0]) * 180) / Math.PI;
  const mirrored = t[0][0] * t[1][1] - t[0][1] * t[1][0] < 0;
  return { x: cx - w / 2, y: cy - h / 2, w, h, rotation, mirrored };
}

/** Khung ảnh render (gồm shadow...), không xoay: dùng cho node xuất thành PNG. */
function renderBox(node) {
  const b = node.absoluteRenderBounds || node.absoluteBoundingBox;
  return { x: b.x, y: b.y, w: b.width, h: b.height, rotation: 0, mirrored: false };
}

/**
 * Phần ảnh render (exportAsync mặc định) lệch so với khung node: layer con tràn ra, bóng, viền ngoài…
 * {left, top, right, bottom} (px, dương = tràn ra) + {w, h} của khung; null nếu khớp khung hoặc không đo được (node xoay / lật).
 */
function renderPad(node) {
  const r = node.absoluteRenderBounds;
  const b = absBox(node);
  if (!r || Math.abs(b.rotation) > 0.01 || b.mirrored) return null;
  const pad = { left: b.x - r.x, top: b.y - r.y, right: r.x + r.width - (b.x + b.w), bottom: r.y + r.height - (b.y + b.h) };
  if (Object.values(pad).every((v) => Math.abs(v) < 0.5)) return null;
  return { ...pad, w: b.w, h: b.h };
}

function nodePath(node) {
  const parts = [];
  for (let n = node; n && n.type !== 'PAGE' && n.type !== 'DOCUMENT'; n = n.parent) parts.unshift(n.name);
  return parts.join('/');
}

class Exporter {
  constructor(progress, textMode = 'tmp', txtOnly = false) {
    this.progress = progress || (() => {});
    this.txtOnly = txtOnly;
    this.textMode = TEXT_MODES.includes(textMode) ? textMode : 'tmp';
    this.textNodes = 0;
    this.demoSkipped = [];
    this.textSkipped = [];
    this.common = buildCommonIndex([]); // ảnh Common của dự án đang xuất (đổi theo từng đơn vị)
    this.commonScope = ''; // id dự án đang xuất ('' = Common dùng chung cả page, kiểu cũ)
    this.commonSprites = new Map(); // id node trong Common -> key sprite
    this.commonUses = 0;
    this.sprites = new Map(); // key -> {key, path, bytes}
    this.pathOwners = new Map();
    this.prefabPaths = new Map();
    this.prefabs = [];
    this.componentSprites = new Map(); // id component -> key sprite
    this.pads = new Map(); // id component -> phần ảnh render tràn ra ngoài khung (renderPad), không có = khớp khung
    this.slices = new Map(); // id component -> border 9-slice (null = không phải)
    this.sliceCount = 0;
    this.warnings = [];
    this.textCount = 0;
  }

  warn(node, message) {
    this.warnings.push({ node: typeof node === 'string' ? node : nodePath(node), message });
  }

  // ---------------------------------------------------------------- sprite
  /**
   * Đăng ký sprite (key theo nội dung: ảnh giống nhau = 1 sprite).
   *  - scope 'shared': thuộc component -> thư mục Sprite dùng chung của Unity; 'screen': ảnh riêng của màn.
   *  - slot: id ổn định (component, hoặc prefab + đường dẫn tên layer): Unity tìm lại đúng file dù ảnh đổi / file bị chuyển chỗ.
   * Ảnh đã đăng ký cho màn mà gặp lại trong component -> chuyển sang shared (đường dẫn + slot của component).
   */
  addSprite(key, bytes, base, ext, target) {
    const existing = this.sprites.get(key);
    const scope = target.shared ? 'shared' : 'screen';
    if (!existing) {
      this.sprites.set(key, { key, slot: target.slot, scope, path: claimPath(this.pathOwners, base, ext, key), bytes });
    } else if (target.shared && existing.scope !== 'shared') {
      this.pathOwners.delete(existing.path.toLowerCase());
      Object.assign(existing, { slot: target.slot, scope, path: claimPath(this.pathOwners, base, ext, key) });
    }
    return key;
  }

  async imageSprite(imageHash, base, target) {
    const key = `img_${imageHash}`;
    const existing = this.sprites.get(key);
    if (existing && !(target.shared && existing.scope !== 'shared')) return key;
    let bytes = existing && existing.bytes;
    if (!bytes) {
      const image = figma.getImageByHash(imageHash);
      if (!image) throw new Error('Không tìm thấy dữ liệu ảnh trong file');
      bytes = await image.getBytesAsync();
    }
    return this.addSprite(key, bytes, base, imageExt(bytes), target);
  }

  async rasterSprite(node, base, target, settings = {}) {
    const bytes = await node.exportAsync(Object.assign({ format: 'PNG' }, settings));
    return this.addSprite(`ras_${bytesHash(bytes)}`, bytes, base, 'png', target);
  }

  /** Sprite của 1 layer trong prefab đang dựng: phạm vi theo prefab, slot = prefab + đường dẫn tên layer. */
  layerTarget(node) {
    const names = [];
    for (let n = node; n && n !== this.ctx.root; n = n.parent) names.unshift(n.name);
    return { slot: `${this.ctx.key}/${names.join('/')}`, shared: this.ctx.shared };
  }

  /**
   * Đường dẫn trong thư mục Sprite dùng chung = nhóm + tên:
   *  1. Tên component có "/" -> theo tên (bỏ "Shared/" tự đặt cho component tạo từ PSD): "button/btn_close".
   *  2. Không có -> tên các Section bao quanh (trừ section tự tạo của plugin): section "button" > "btn_close".
   *  3. Không có nhóm -> chỉ tên (Unity đưa vào _Unsorted/).
   */
  sharedPath(comp) {
    let parts = componentName(comp)
      .split('/')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 1 && parts[0].toLowerCase() === 'shared') parts = parts.slice(1);
    // Component nằm trong frame Common: thư mục = các frame giữa Common và component.
    const dir = commonDirOf(comp.parent && comp.parent.type === 'COMPONENT_SET' ? comp.parent : comp);
    if (dir) return assetPath([...dir, ...parts].join('/'));
    if (parts.length === 1) {
      const groups = [];
      for (let n = comp.parent; n && n.type !== 'PAGE' && n.type !== 'DOCUMENT'; n = n.parent) {
        if (n.type === 'SECTION' && n.getPluginData('groupPath') !== SHARED_SECTION_KEY) groups.unshift(n.name);
      }
      parts = [...groups, ...parts];
    }
    return assetPath(parts.join('/'));
  }

  /** Id ổn định của component: key của Figma (giống nhau giữa các file dùng chung library), không có thì file + node. */
  componentId(comp) {
    return `comp_${comp.key || `${this.fileId}_${comp.id}`}`;
  }

  // ---------------------------------------------------------------- prefab
  uniquePrefabPath(path, key) {
    let out = path;
    for (let n = 2; this.prefabPaths.has(out.toLowerCase()) && this.prefabPaths.get(out.toLowerCase()) !== key; n++) out = `${path}_${n}`;
    this.prefabPaths.set(out.toLowerCase(), key);
    return out;
  }

  /**
   * Component -> 1 sprite dùng chung (component không dựng thành prefab): ảnh gốc nếu component chỉ là 1 ảnh,
   * còn lại render cả component thành PNG. Slot theo component: đổi ảnh / chuyển thư mục vẫn cập nhật đúng file.
   */
  async componentSprite(main, path = this.sharedPath(main)) {
    if (this.componentSprites.has(main.id)) return this.componentSprites.get(main.id);
    const target = { slot: this.componentId(main), shared: true };
    const slice = this.sliceOf(main);
    const img = slice ? null : soleImage(main);
    let sprite;
    if (slice) {
      // Đúng khung component (không lấy phần tràn / bóng) để border khớp pixel.
      sprite = await this.rasterSprite(main, path, target, { useAbsoluteBounds: true });
      this.sprites.get(sprite).border = slice;
      this.sliceCount++;
    } else if (img && (await this.imageFits(img))) {
      sprite = await this.imageSprite(singleImageFill(img).imageHash, path, target);
    } else {
      // Ảnh render gồm cả phần tràn ra ngoài khung: nhớ lại để Image trong màn phủ đúng ảnh (componentImage).
      sprite = await this.rasterSprite(main, path, target);
      const pad = renderPad(main);
      if (pad) this.pads.set(main.id, pad);
      const texts = textsIn(main);
      if (texts.length) {
        this.warn(main, `Component có text (${texts.slice(0, 3).join(', ')}${texts.length > 3 ? '…' : ''}): chữ nằm luôn trong ảnh, dev không đổi được nội dung`);
      }
    }
    this.componentSprites.set(main.id, sprite);
    return sprite;
  }

  /** Border 9-slice của component (null = không phải), báo 1 lần nếu có Stretch mà không ra lưới. */
  sliceOf(main) {
    if (!this.slices.has(main.id)) {
      const r = nineSliceOf(main);
      if (r && r.problem) {
        this.warn(main, `Có layer Stretch nhưng không ra lưới 9-slice (${r.problem}): xuất ảnh thường, giãn trong Unity sẽ bị méo`);
      }
      this.slices.set(main.id, r && r.border ? r.border : null);
    }
    return this.slices.get(main.id);
  }

  /** Prefab màn hình: <thư mục>/<tên frame>, sprite riêng của màn nằm trong thư mục cùng đường dẫn. */
  async screenPrefab(node, folder = '') {
    // Frame dựng từ PSD: id theo tên file PSD -> import lại PSD (frame mới) vẫn cập nhật đúng prefab cũ trong Unity.
    const source = 'getPluginData' in node ? node.getPluginData('psdSource') : '';
    const key = `screen_${this.fileId}_${source ? `psd:${source}` : node.id}`;
    const rel = assetPath(folder ? `${folder}/${node.name}` : node.name);
    const path = this.uniquePrefabPath(rel, key);
    this.prefabs.push(await this.buildPrefab(node, { key, name: node.name, kind: 'screen', path, folder: rel }));
  }

  // ---------------------------------------------------------------- Common
  /** Ảnh nằm trong Common -> sprite dùng chung (đường dẫn theo thư mục Common, slot theo tên để đổi thư mục vẫn tìm lại được). */
  async commonSprite(entry) {
    const n = entry.node;
    if (this.commonSprites.has(n.id)) return this.commonSprites.get(n.id);
    const main = n.type === 'COMPONENT_SET' ? n.defaultVariant || n.children[0] : n.type === 'INSTANCE' ? await n.getMainComponentAsync() : n;
    // Slot theo tên (đổi thư mục Common vẫn tìm lại được), kèm id dự án để 2 dự án cùng có "btn_red" không lẫn nhau.
    const scope = this.commonScope ? `${this.commonScope}_` : '';
    const slot = main && main.type === 'COMPONENT' ? this.componentId(main) : `common_${this.fileId}_${scope}${entry.name || n.id}`;
    const target = { slot, shared: true };
    const path = assetPath(entry.path);
    let sprite;
    if (main && main.type === 'COMPONENT') {
      sprite = await this.componentSprite(main, path);
    } else if (main && isPlainImage(main) && (await this.imageFits(main))) {
      sprite = await this.imageSprite(singleImageFill(main).imageHash, path, target);
    } else {
      sprite = await this.rasterSprite(n, path, target);
    }
    this.commonSprites.set(n.id, sprite);
    return sprite;
  }

  /** Ảnh trong Figma cùng tỉ lệ với khung (không bị cắt bởi FILL). */
  async imageFits(node) {
    const image = figma.getImageByHash(singleImageFill(node).imageHash);
    if (!image) return true;
    const size = await image.getSizeAsync();
    return Math.abs(size.width / size.height - node.width / node.height) <= 0.01;
  }

  /** Layer lá cùng tên với ảnh trong Common -> entry (dùng lại sprite dùng chung). */
  async commonFor(node) {
    if (!this.common.index.size || CONTAINERS.has(node.type) || node.type === 'TEXT') return null;
    const entry = this.common.index.get(shareName(node.name));
    if (!entry) return null;
    if (node.type === 'INSTANCE') {
      // Instance của component nằm trong Common -> sprite của chính component đó (thư mục theo cây Common).
      const main = await node.getMainComponentAsync();
      if (main && commonDirOf(main.parent && main.parent.type === 'COMPONENT_SET' ? main.parent : main)) return null;
    }
    return entry;
  }

  async commonImage(node, entry, parent, parentBox, nodes) {
    const def = this.baseDef(node, parent);
    def.kind = 'image';
    def.image = true;
    def.sprite = await this.commonSprite(entry);
    const fill = singleImageFill(node);
    def.color = { ...WHITE, a: round((fill && fill.opacity != null ? fill.opacity : 1) * node.opacity) };
    const box = absBox(node);
    if (box.mirrored) this.warn(node, 'Bị lật (flip): bỏ qua');
    const e = entry.node;
    const sliced = Boolean((this.sprites.get(def.sprite) || {}).border); // 9-slice: giãn là đúng ý
    if (!sliced && box.w > 0 && box.h > 0 && e.width > 0 && e.height > 0) {
      if (Math.abs(Math.log(box.w / box.h / (e.width / e.height))) > ASPECT_TOLERANCE) {
        this.warn(node, `Khác tỉ lệ với Common/${entry.path}: ảnh sẽ bị kéo giãn`);
      }
    }
    this.place(def, box, parentBox, node.constraints);
    nodes.push(def);
    this.commonUses++;
  }

  /** Xuất ảnh trong Common (cả frame, 1 thư mục con hoặc 1 ảnh). */
  async exportCommon(node) {
    const inside = (n) => {
      for (let x = n; x; x = x.parent) if (x === node) return true;
      return false;
    };
    let count = 0;
    for (const entry of this.common.entries) {
      if (!inside(entry.node)) continue;
      try {
        await this.commonSprite(entry);
        count++;
      } catch (err) {
        this.warn(entry.node, `Bỏ qua ảnh: ${errorMessage(err)}`);
      }
    }
    return count;
  }

  async buildPrefab(root, meta) {
    // Component có thể được dựng lồng trong lúc dựng màn -> lưu / trả lại ngữ cảnh.
    const outer = this.ctx;
    this.ctx = { key: meta.key, shared: false, root };
    try {
      return await this.buildPrefabNodes(root, meta);
    } finally {
      this.ctx = outer;
    }
  }

  async buildPrefabNodes(root, { key, name, kind, path, folder }) {
    const box = absBox(root);
    const def = this.baseDef(root, -1);
    Object.assign(def, kind === 'screen' ? stretchRoot() : centeredRoot(box.w, box.h));
    def.active = true;
    if (root.type !== 'GROUP') {
      await this.applyFill(root, def, `${folder}/${root.name}`);
      this.warnFrameStyle(root);
    }
    if (box.rotation && Math.abs(box.rotation) > 0.01) this.warn(root, 'Frame gốc bị xoay: bỏ qua góc xoay');
    const nodes = [def];
    if ('children' in root) {
      for (const child of root.children) await this.convert(child, 0, box, nodes, folder);
    }
    return { key, name, kind, path, width: round(box.w), height: round(box.h), nodes };
  }

  baseDef(node, parent) {
    return {
      id: node.id,
      name: node.name,
      parent,
      kind: 'container', // container | image | prefab
      active: node.visible !== false,
      alpha: 1,
      image: false,
      sprite: '',
      color: WHITE,
      prefab: '',
      mask: false,
      rotation: 0,
      scale: { x: 1, y: 1 },
    };
  }

  place(def, box, parentBox, constraints) {
    const rel = { x: box.x - parentBox.x, y: box.y - parentBox.y, w: box.w, h: box.h };
    Object.assign(def, rectTransform(rel, { w: parentBox.w, h: parentBox.h }, constraints || {}));
    def.rotation = Math.abs(box.rotation) > 0.01 ? round(box.rotation) : 0;
  }

  async applyFill(node, def, spriteBase) {
    const fills = fillsOf(node);
    if (!fills.length) return;
    const solid = singleSolidFill(node);
    if (solid) {
      def.image = true;
      def.color = rgba(solid.color, solid.opacity == null ? 1 : solid.opacity);
      return;
    }
    const img = singleImageFill(node);
    if (img) {
      def.image = true;
      def.sprite = await this.imageSprite(img.imageHash, spriteBase, this.layerTarget(node));
      def.color = { ...WHITE, a: round(img.opacity == null ? 1 : img.opacity) };
      return;
    }
    this.warn(node, 'Nền frame (gradient / nhiều lớp fill) không chuyển được, bỏ qua');
  }

  warnFrameStyle(node) {
    const lost = [];
    if (strokesOf(node).length) lost.push('stroke');
    if (!noCorners(node)) lost.push('bo góc');
    if (effectsOf(node).length) lost.push('effect');
    if (lost.length) this.warn(node, `${lost.join(', ')} của frame/group không chuyển được, bỏ qua`);
  }

  // ---------------------------------------------------------------- node
  async convert(node, parent, parentBox, nodes, folder) {
    if (node.name === PREVIEW_NAME || ('getPluginData' in node && node.getPluginData('role') === 'preview')) return;
    // Layer demo_* (dữ liệu mẫu): bỏ cả layer lẫn layer con, không tạo GameObject / sprite.
    if (isDemoName(node.name)) {
      this.demoSkipped.push(node.name);
      return;
    }
    if (node.type === 'SLICE') return;
    // txtOnly: chỉ text tên txt_* là chữ động (dev gán dữ liệu); text khác bỏ qua.
    if (this.txtOnly && node.type === 'TEXT' && !isTxtName(node.name)) {
      this.textSkipped.push(node.name);
      return;
    }
    try {
      const common = await this.commonFor(node);
      if (common) return await this.commonImage(node, common, parent, parentBox, nodes);
      if ('blendMode' in node && node.blendMode !== 'NORMAL' && node.blendMode !== 'PASS_THROUGH') {
        this.warn(node, `Blend mode ${node.blendMode}: uGUI không hỗ trợ, hiển thị như Normal`);
      }
      if (node.type === 'COMPONENT') return await this.componentImage(node, node, parent, parentBox, nodes);
      if (CONTAINERS.has(node.type)) return await this.container(node, parent, parentBox, nodes, folder);
      if (node.type === 'INSTANCE') return await this.instance(node, parent, parentBox, nodes, folder);
      if (node.type === 'RECTANGLE' && isPlainImage(node)) return await this.image(node, parent, parentBox, nodes, folder);
      if (node.type === 'RECTANGLE' && isPlainSolid(node)) return this.solid(node, parent, parentBox, nodes);
      if (node.type === 'TEXT') {
        if (this.textMode !== 'image') {
          const problem = textProblem(node);
          if (!problem) return this.text(node, parent, parentBox, nodes);
          this.warn(node, `Text có ${problem}: xuất dạng ảnh`);
        }
        this.textCount++;
      }
      return await this.raster(node, parent, parentBox, nodes, folder);
    } catch (err) {
      this.warn(node, `Bỏ qua layer: ${errorMessage(err)}`);
    }
  }

  async container(node, parent, parentBox, nodes, folder) {
    const box = absBox(node);
    if (box.mirrored) this.warn(node, 'Bị lật (flip): bỏ qua');
    if (Math.abs(box.rotation) > 0.01 && hasChildren(node)) this.warn(node, 'Group/frame bị xoay: vị trí layer con có thể lệch');
    const def = this.baseDef(node, parent);
    def.alpha = round(node.opacity);
    this.place(def, box, parentBox, node.type === 'GROUP' ? commonConstraints(node.children) : node.constraints);
    if (node.type === 'GROUP') {
      if (effectsOf(node).length) this.warn(node, 'Effect của group không chuyển được, bỏ qua');
    } else {
      await this.applyFill(node, def, `${folder}/${node.name}`);
      this.warnFrameStyle(node);
      def.mask = Boolean(node.clipsContent);
    }
    const index = nodes.push(def) - 1;
    if ('children' in node) {
      for (const child of node.children) await this.convert(child, index, box, nodes, folder);
    }
  }

  async image(node, parent, parentBox, nodes, folder) {
    const fill = singleImageFill(node);
    const image = figma.getImageByHash(fill.imageHash);
    if (image) {
      // Khác tỉ lệ: Figma cắt ảnh (FILL), Unity kéo giãn -> render lại cho đúng.
      const size = await image.getSizeAsync();
      if (Math.abs(size.width / size.height - node.width / node.height) > 0.01) {
        return this.raster(node, parent, parentBox, nodes, folder);
      }
    }
    const def = this.baseDef(node, parent);
    def.kind = 'image';
    def.image = true;
    def.sprite = await this.imageSprite(fill.imageHash, `${folder}/${node.name}`, this.layerTarget(node));
    def.color = { ...WHITE, a: round((fill.opacity == null ? 1 : fill.opacity) * node.opacity) };
    this.place(def, absBox(node), parentBox, node.constraints);
    nodes.push(def);
  }

  solid(node, parent, parentBox, nodes) {
    const fill = singleSolidFill(node);
    const def = this.baseDef(node, parent);
    def.kind = 'image';
    def.image = true;
    def.color = rgba(fill.color, (fill.opacity == null ? 1 : fill.opacity) * node.opacity);
    this.place(def, absBox(node), parentBox, node.constraints);
    nodes.push(def);
  }

  /** TEXT -> dữ liệu chữ; Unity dựng TextMeshProUGUI hoặc Text tuỳ chế độ. */
  text(node, parent, parentBox, nodes) {
    const segs = node.getStyledTextSegments([
      'fontName',
      'fontSize',
      'fills',
      'textCase',
      'textDecoration',
      'letterSpacing',
      'lineHeight',
    ]);
    const base = segs.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
    const colorOf = (seg) => {
      const f = seg.fills.filter(isVisiblePaint)[0];
      return rgba(f.color, (f.opacity == null ? 1 : f.opacity) * node.opacity);
    };
    const text = {
      characters: node.characters,
      fontFamily: base.fontName.family,
      fontStyle: base.fontName.style,
      fontSize: round(base.fontSize),
      color: colorOf(base),
      alignH: node.textAlignHorizontal,
      alignV: node.textAlignVertical,
      autoWidth: node.textAutoResize === 'WIDTH_AND_HEIGHT',
      lineHeight: lineHeightPx(base.lineHeight, base.fontSize),
      letterSpacing: letterSpacingPercent(base.letterSpacing, base.fontSize),
      textCase: base.textCase,
      underline: base.textDecoration === 'UNDERLINE',
      strikethrough: base.textDecoration === 'STRIKETHROUGH',
      outline: false,
      outlineColor: WHITE,
      outlineWidth: 0,
      outlinePosition: '',
      shadow: false,
      shadowColor: WHITE,
      shadowOffset: { x: 0, y: 0 },
      shadowBlur: 0,
      // Nhiều kiểu chữ trong 1 text -> Unity dựng rich text (<color>, <size>, <b>, <i>).
      runs:
        segs.length > 1
          ? segs.map((s) => ({
              start: s.start,
              end: s.end,
              color: colorOf(s),
              fontSize: round(s.fontSize),
              fontFamily: s.fontName.family,
              fontStyle: s.fontName.style,
            }))
          : [],
    };
    const stroke = strokesOf(node)[0];
    if (stroke && node.strokeWeight > 0) {
      Object.assign(text, {
        outline: true,
        outlineColor: rgba(stroke.color, (stroke.opacity == null ? 1 : stroke.opacity) * node.opacity),
        outlineWidth: round(node.strokeWeight),
        outlinePosition: node.strokeAlign || 'CENTER',
      });
    }
    const shadow = effectsOf(node).find((e) => e.type === 'DROP_SHADOW');
    if (shadow) {
      Object.assign(text, {
        shadow: true,
        shadowColor: rgba(shadow.color, shadow.color.a * node.opacity),
        shadowOffset: { x: round(shadow.offset.x), y: round(shadow.offset.y) },
        shadowBlur: round(shadow.radius),
      });
    }
    const def = this.baseDef(node, parent);
    def.kind = 'text';
    def.text = text;
    this.place(def, absBox(node), parentBox, node.constraints);
    nodes.push(def);
    this.textNodes++;
  }

  async raster(node, parent, parentBox, nodes, folder) {
    const def = this.baseDef(node, parent);
    def.kind = 'image';
    def.image = true;
    // Ảnh export đã gồm opacity, effect, góc xoay của node.
    def.sprite = await this.rasterSprite(node, `${folder}/${node.name}`, this.layerTarget(node));
    this.place(def, renderBox(node), parentBox, node.constraints);
    nodes.push(def);
  }

  async instance(node, parent, parentBox, nodes, folder) {
    const main = await node.getMainComponentAsync();
    if (!main) {
      this.warn(node, 'Không tìm thấy component gốc: xuất thành ảnh');
      return this.raster(node, parent, parentBox, nodes, folder);
    }
    if (hasInnerOverrides(node, Boolean(this.sliceOf(main)))) {
      this.warn(node, 'Instance có chỉnh sửa bên trong (override): xuất ảnh riêng, không dùng chung sprite của component');
      return this.raster(node, parent, parentBox, nodes, folder);
    }
    return this.componentImage(node, main, parent, parentBox, nodes);
  }

  /** Instance (hoặc component đặt trong màn) -> Image dùng chung sprite của component. */
  async componentImage(node, main, parent, parentBox, nodes) {
    const box = absBox(node);
    if (box.mirrored) this.warn(node, 'Bị lật (flip): bỏ qua');
    const def = this.baseDef(node, parent);
    def.kind = 'image';
    def.image = true;
    def.sprite = await this.componentSprite(main);
    const fill = node !== main ? singleImageFill(node) : null; // Fill Opacity được override trên instance
    def.color = { ...WHITE, a: round((fill && fill.opacity != null ? fill.opacity : 1) * node.opacity) };
    if (node !== main && effectsOf(node).length) this.warn(node, 'Effect của instance bị bỏ qua (sprite dùng chung)');
    // Sprite render cả phần tràn ngoài khung component -> nới khung Image theo đó (scale theo instance).
    const pad = this.pads.get(main.id);
    this.place(def, pad ? padBox(box, pad) : box, parentBox, node.constraints);
    nodes.push(def);
  }
}

/**
 * @param {readonly SceneNode[]} selection
 * @param {{fileName: string, textMode?: 'tmp' | 'legacy' | 'image', progress?: (done: number, total: number, name: string) => void}} options
 */
/** Tạm tắt luật txt_: xuất mọi text (trừ demo_*). Bật lại: đổi thành true, hoặc truyền txtOnly khi gọi exportUnity. */
export const TXT_ONLY_DEFAULT = false;

export async function exportUnity(selection, { fileName, fileId = '', textMode = 'tmp', commonFrames = [], txtOnly = TXT_ONLY_DEFAULT, progress }) {
  const { units, warnings } = resolveUnits(selection);
  if (!units.length) {
    if (warnings.some((w) => /demo_/.test(w.message))) throw new Error('Các frame đã chọn đều có tên demo_*: không có gì để xuất sang Unity');
    throw new Error('Hãy chọn ít nhất 1 frame (màn hình / thư mục), frame Common, component hoặc section chứa frame');
  }

  const ex = new Exporter(progress, textMode, txtOnly);
  ex.fileId = fileId || 'local';
  for (const w of warnings) ex.warn(w.node, w.message);
  const projects = [...new Set(units.map((u) => u.project).filter(Boolean))];
  if (projects.length > 1) {
    ex.warn(
      'Dự án',
      `Đang xuất ${projects.length} dự án cùng lúc (${projects.map((p) => p.name).join(', ')}): Unity không có thư mục dự án nên prefab / sprite cùng tên sẽ bị đổi tên _2. Nên xuất từng dự án vào project Unity của nó`,
    );
  }
  // Bảng tên ảnh Common theo dự án: mọi frame Common trong file + frame Common chứa phần được chọn.
  const commons = [...commonFrames];
  for (const u of units) if (u.kind === 'common') commons.push(u.node);
  const byScope = new Map(); // id dự án ('' = kiểu cũ) -> frame Common
  for (const c of commons) {
    let f = c;
    while (f && !isCommonFrame(f)) f = f.parent;
    if (!f) continue;
    const project = projectOf(f);
    const key = project ? project.id : '';
    if (!byScope.has(key)) byScope.set(key, new Map());
    byScope.get(key).set(f.id, f);
  }
  const indexes = new Map();
  const useScope = (project) => {
    const key = project ? project.id : '';
    if (!indexes.has(key)) {
      const index = buildCommonIndex([...(byScope.get(key) || new Map()).values()]);
      for (const d of index.duplicates) {
        ex.warn(project ? `${project.name}/Common` : 'Common', `Nhiều ảnh tên "${d.name}" (${d.paths.join(', ')}): layer cùng tên dùng ảnh đầu tiên`);
      }
      indexes.set(key, index);
    }
    ex.common = indexes.get(key);
    ex.commonScope = key;
  };

  let commonCount = 0;
  for (let i = 0; i < units.length; i++) {
    const { kind, node, folder, project } = units[i];
    if (progress) progress(i, units.length, node.name);
    useScope(project);
    if (kind === 'common') commonCount += await ex.exportCommon(node);
    else if (kind === 'component') await ex.componentSprite(node);
    else if (kind === 'instance') {
      const main = await node.getMainComponentAsync();
      if (main) await ex.componentSprite(main);
      else ex.warn(node, 'Không tìm thấy component gốc, bỏ qua');
    } else await ex.screenPrefab(node, folder);
  }
  if (ex.textCount) {
    ex.warn('Text', `${ex.textCount} text xuất dạng ảnh${ex.textMode === 'image' ? ' (đã chọn chế độ Ảnh)' : ''}`);
  }
  if (ex.textSkipped.length) {
    ex.warn('Text', `${ex.textSkipped.length} text không có tên txt_ → bỏ qua (vd "${ex.textSkipped[0]}")`);
  }
  if (ex.demoSkipped.length) {
    ex.warn('Demo', `${ex.demoSkipped.length} layer demo_ không xuất (vd "${ex.demoSkipped[0]}")`);
  }

  const data = {
    format: FORMAT,
    version: VERSION,
    source: fileName,
    textMode: ex.textMode,
    exportedAt: new Date().toISOString(),
    fileId: ex.fileId,
    sprites: [...ex.sprites.values()].map((s) => ({
      key: s.key,
      slot: s.slot || '',
      scope: s.scope,
      path: s.path,
      border: unityBorder(s.border), // 9-slice (px), Vector4 của Unity: x trái, y dưới, z phải, w trên
      base64: figma.base64Encode(s.bytes),
    })),
    prefabs: ex.prefabs,
    warnings: ex.warnings,
  };
  const base = units.length === 1 ? units[0].node.name : fileName;
  return {
    json: JSON.stringify(data),
    fileName: `${assetPath(base).replace(/\//g, '_')}.unity.json`,
    prefabCount: ex.prefabs.length,
    spriteCount: ex.sprites.size,
    textCount: ex.textNodes,
    textMode: ex.textMode,
    commonCount,
    commonUses: ex.commonUses,
    sliceCount: ex.sliceCount,
    prefabs: ex.prefabs.map((p) => `${p.kind === 'screen' ? '▣' : '◇'} ${p.path}`),
    warnings: ex.warnings,
  };
}
