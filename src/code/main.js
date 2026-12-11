// Sandbox Figma: 3 luồng
//  - 'upload': ảnh trên máy -> component (cập nhật lại theo pluginData 'sourcePath')
//  - 'psd'   : cây layer PSD -> frame <Dự án>/<Tính năng>/<Tính năng>_<phần> (tên file "{dự án}_{tính năng}_{phần}");
//              layer trùng tên component -> instance; layer cùng tên + cùng hình với màn khác CÙNG dự án -> component
//              dùng chung (frame Common của dự án); còn lại -> ảnh. Import lại -> thay frame cũ, giữ constraints
//  - 'unity' : frame đang chọn -> file JSON (layout + sprite) cho Unity dựng prefab
import { buildIndex, matchComponent } from './components.js';
import { toFigmaBlendMode } from './blend.js';
import { groupPathOf, gridPositions, contentBottom, fitBox, rightOf, pushApart } from './layout.js';
import { collectShareable, planShared, shareEntry, uniqueName } from './shared.js';
import { buildFontIndex, matchFont, FALLBACK_FONT } from './fonts.js';
import { exportUnity, nineSliceOf } from './unity.js';
import { borderLabel } from './nine-slice.js';
import { resolveUnits, isCommonFrame, isFolderFrame, isProjectFrame, projectOf } from './figma-structure.js';
import { carryConstraints } from './carry.js';
import { isCommonName, parsePsdName, snakeCase, stripExportSuffix } from '../common/naming.js';

const GAP = 40;
const MAX_ROW_WIDTH = 2000;

figma.showUI(__html__, { width: 380, height: 520, themeColors: true });

const errorMessage = (err) => String(err && err.message ? err.message : err);

// ---------------------------------------------------------------------------
// Vị trí đặt nội dung mới trên page
// ---------------------------------------------------------------------------
function pageBounds(exclude, page = figma.currentPage) {
  let minX = null, minY = null, maxX = null, maxY = null;
  for (const n of page.children) {
    if (!('x' in n) || (exclude && exclude.has(n))) continue;
    minX = minX === null ? n.x : Math.min(minX, n.x);
    minY = minY === null ? n.y : Math.min(minY, n.y);
    maxX = maxX === null ? n.x + n.width : Math.max(maxX, n.x + n.width);
    maxY = maxY === null ? n.y + n.height : Math.max(maxY, n.y + n.height);
  }
  return minX === null ? null : { minX, minY, maxX, maxY };
}

/** Xếp các node thành lưới trong cha của chúng, bắt đầu tại (startX, startY). */
function placeGrid(nodes, startX, startY) {
  const positions = gridPositions(nodes, { startX, startY, maxRowWidth: MAX_ROW_WIDTH, gap: GAP });
  nodes.forEach((n, i) => {
    n.x = positions[i].x;
    n.y = positions[i].y;
  });
}

// ---------------------------------------------------------------------------
// Luồng 1: ảnh -> component
// ---------------------------------------------------------------------------
function indexSourceComponents() {
  const map = new Map();
  for (const c of figma.currentPage.findAllWithCriteria({ types: ['COMPONENT'] })) {
    const key = c.getPluginData('sourcePath');
    if (key) map.set(key, c);
  }
  return map;
}

async function upsertBitmap(file, existing) {
  const image = figma.createImage(file.bytes);
  const { width, height } = await image.getSizeAsync();
  const fills = [{ type: 'IMAGE', imageHash: image.hash, scaleMode: 'FILL' }];
  if (existing) {
    existing.fills = fills;
    existing.resize(width, height);
    return { node: existing, created: false };
  }
  const comp = figma.createComponent();
  comp.resize(width, height);
  comp.fills = fills;
  return { node: comp, created: true };
}

function upsertSvg(file, existing) {
  const frame = figma.createNodeFromSvg(file.svg);
  if (existing) {
    for (const child of [...existing.children]) child.remove();
    for (const child of [...frame.children]) existing.appendChild(child);
    existing.resize(frame.width, frame.height);
    frame.remove();
    return { node: existing, created: false };
  }
  figma.currentPage.appendChild(frame);
  return { node: figma.createComponentFromNode(frame), created: true };
}

const SECTION_GAP = 80;
const SECTION_PADDING = 40;

/** Section do plugin quản lý, nhận diện bằng pluginData 'groupPath' (đổi tên tay vẫn nhận ra). */
function findSection(groupPath) {
  return figma.currentPage.findChild(
    (n) => n.type === 'SECTION' && n.getPluginData('groupPath') === groupPath,
  );
}

function fitSection(section) {
  const box = fitBox(section.children, SECTION_PADDING);
  section.resizeWithoutConstraints(box.width, box.height);
}

async function handleUpload(files) {
  const existingMap = indexSourceComponents();
  const touched = [];
  const errors = [];
  const toPlace = []; // component mới + component cũ đang nằm rời trên page
  let created = 0;
  let updated = 0;

  // Bước 1: tạo / cập nhật component
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    figma.ui.postMessage({ type: 'progress', done: i, total: files.length, name: file.key });
    try {
      const existing = existingMap.get(file.key);
      const result = file.svg != null ? upsertSvg(file, existing) : await upsertBitmap(file, existing);
      const node = result.node;
      node.name = file.key;
      node.setPluginData('sourcePath', file.key);
      if (result.created) {
        figma.currentPage.appendChild(node);
        existingMap.set(file.key, node);
        created++;
        toPlace.push(node);
      } else {
        updated++;
        if (node.parent === figma.currentPage) toPlace.push(node);
      }
      touched.push(node);
    } catch (err) {
      errors.push({ name: file.key, message: errorMessage(err) });
    }
  }

  // Bước 2: gom vào section theo thư mục (phần tên trước dấu "/" cuối)
  const groups = new Map();
  for (const node of toPlace) {
    const groupPath = groupPathOf(node.getPluginData('sourcePath'));
    if (!groups.has(groupPath)) groups.set(groupPath, []);
    groups.get(groupPath).push(node);
  }
  const placing = new Set(toPlace);
  const sections = new Map(); // groupPath -> {section, created}
  const selection = [];

  for (const [groupPath, nodes] of groups) {
    if (!groupPath) continue;
    let section = findSection(groupPath);
    const isNew = !section;
    if (isNew) {
      const b = pageBounds(placing);
      section = figma.createSection();
      section.name = groupPath;
      section.setPluginData('groupPath', groupPath);
      section.x = b ? b.minX : 0;
      section.y = b ? b.maxY + SECTION_GAP : 0;
    }
    const existingInside = section.children.filter((c) => !placing.has(c));
    const bottom = contentBottom(existingInside);
    for (const n of nodes) section.appendChild(n);
    placeGrid(nodes, SECTION_PADDING, bottom === null ? SECTION_PADDING : bottom + GAP);
    fitSection(section);
    nodes.forEach((n) => placing.delete(n));
    sections.set(groupPath, { section, created: isNew });
  }

  // Component không có nhóm: xếp lưới trên page như trước
  const loose = groups.get('') || [];
  if (loose.length) {
    const b = pageBounds(placing);
    placeGrid(loose, b ? b.minX : 0, b ? b.maxY + SECTION_GAP : 0);
    selection.push(...loose);
  }

  // Component cũ đã nằm trong section của plugin: co giãn lại section cho vừa ảnh mới
  for (const node of touched) {
    const parent = node.parent;
    if (parent && parent.type === 'SECTION' && parent.getPluginData('groupPath')) {
      const gp = parent.getPluginData('groupPath');
      if (!sections.has(gp)) {
        fitSection(parent);
        sections.set(gp, { section: parent, created: false });
      }
    }
  }

  const sectionSummary = [...sections.entries()].map(([groupPath, s]) => ({
    name: s.section.name,
    groupPath,
    created: s.created,
    count: s.section.children.length,
  }));
  selection.push(...[...sections.values()].map((s) => s.section));
  if (selection.length) {
    figma.currentPage.selection = selection;
    figma.viewport.scrollAndZoomIntoView(selection);
  }
  figma.ui.postMessage({ type: 'done', mode: 'upload', created, updated, errors, sections: sectionSummary });
  figma.notify(`${created} tạo mới, ${updated} cập nhật, ${errors.length} lỗi`);
}

// ---------------------------------------------------------------------------
// Luồng 2: PSD -> frame (dùng lại component theo tên layer / theo pixel)
// ---------------------------------------------------------------------------
function isInsideInstance(node) {
  for (let n = node.parent; n; n = n.parent) if (n.type === 'INSTANCE') return true;
  return false;
}

/** Tên file PSD của frame chứa node (frame có thể đã bị kéo vào section/frame khác). */
function psdSourceOf(node) {
  for (let n = node.parent; n && n.type !== 'PAGE' && n.type !== 'DOCUMENT'; n = n.parent) {
    const source = n.getPluginData('psdSource');
    if (source) return source;
  }
  return '';
}

/** Ảnh do plugin tạo từ PSD (có pluginData 'pixelHash'), trên mọi page. */
function findHashedRects() {
  let nodes;
  try {
    nodes = figma.root.findAllWithCriteria({ types: ['RECTANGLE'], pluginData: { keys: ['pixelHash'] } });
  } catch (err) {
    nodes = figma.root.findAllWithCriteria({ types: ['RECTANGLE'] }); // API cũ chưa lọc được theo pluginData
  }
  return nodes.filter((n) => n.getPluginData('pixelHash') && !isInsideInstance(n));
}

const idOf = (n) => (n ? n.id : '');
const psdKey = (name) => stripExportSuffix(name).toLowerCase();

/** node nằm trong (hoặc chính là) một trong các node có id thuộc `ids`. */
function isInsideAny(node, ids) {
  for (let n = node; n; n = n.parent) if (ids.has(n.id)) return true;
  return false;
}

/**
 * Quét cả file một lần trước khi import (đã loadAllPagesAsync). Chỉ tính trong phạm vi dự án của PSD
 * (project = null: phần nằm ngoài mọi dự án, kiểu cũ):
 *  - entries      : component để so khớp theo tên layer (bỏ component tự tạo, bỏ component của dự án khác)
 *  - components   : component dùng chung đã có trong dự án (tên + hash + ảnh thu nhỏ)
 *  - rects        : ảnh thường đã import trước đó trong dự án (bỏ ảnh trong frame sắp bị thay)
 */
function scanFile(docName, { project = null, replacing = new Set() /* id frame sắp bị thay */ } = {}) {
  const scope = idOf(project);
  const inScope = (n) => idOf(projectOf(n)) === scope;
  const shareable = (n) => !projectOf(n) || inScope(n); // thư viện ngoài dự án + dự án này
  const entries = [];
  const components = [];
  const takenNames = new Set();
  for (const n of figma.root.findAllWithCriteria({ types: ['COMPONENT', 'COMPONENT_SET'] })) {
    if (n.type === 'COMPONENT' && n.parent && n.parent.type === 'COMPONENT_SET') continue;
    if (!shareable(n)) continue;
    takenNames.add(n.name.toLowerCase());
    const hash = n.type === 'COMPONENT' ? n.getPluginData('pixelHash') : '';
    // shareName: tên gốc lúc tạo (component có thể bị artist đổi tên / chuyển nhóm sau đó).
    const shared = hash && inScope(n) ? shareEntry(n.getPluginData('shareName') || n.name, hash, n.getPluginData('thumb'), { node: n }) : null;
    if (shared) components.push(shared);
    // Component tự tạo lấy tên từ layer ("bg", "icon"...) -> chỉ khớp qua tên + hình, không khớp riêng theo tên.
    if (n.getPluginData('autoShared')) continue;
    const target = n.type === 'COMPONENT_SET' ? n.defaultVariant : n;
    if (target) entries.push({ name: n.name, target });
  }

  const rects = [];
  for (const r of findHashedRects()) {
    if (!inScope(r) || isInsideAny(r, replacing)) continue;
    const entry = shareEntry(r.name, r.getPluginData('pixelHash'), r.getPluginData('thumb'), {
      node: r,
      other: psdKey(psdSourceOf(r)) !== psdKey(docName),
    });
    if (entry) rects.push(entry);
  }
  return { entries, components, rects, takenNames };
}

/** Frame dựng từ PSD trên mọi page có cùng tên file (bỏ đuôi _export, không phân biệt hoa thường). */
function findOldFrames(docName) {
  let nodes;
  try {
    nodes = figma.root.findAllWithCriteria({ types: ['FRAME'], pluginData: { keys: ['psdSource'] } });
  } catch (err) {
    nodes = figma.root.findAllWithCriteria({ types: ['FRAME'] });
  }
  const key = psdKey(docName);
  return nodes.filter((n) => n.getPluginData('psdSource') && psdKey(n.getPluginData('psdSource')) === key && !isInsideInstance(n));
}

/** Frame con cùng tên (so dạng snake_case), ưu tiên frame plugin đã đánh dấu role. */
function findNamedFrame(children, name, role) {
  const key = snakeCase(name);
  const found = children.filter(
    (n) => n.type === 'FRAME' && !n.getPluginData('psdSource') && !isCommonName(n.name) && snakeCase(n.name) === key,
  );
  return found.find((n) => n.getPluginData('role') === role) || found[0] || null;
}

/** Frame dự án trên page hiện tại (cả trong section); chưa có -> tạo dưới nội dung page. */
function getProjectFrame(name) {
  const tops = [];
  const visit = (n) => (n.type === 'SECTION' ? n.children.forEach(visit) : tops.push(n));
  figma.currentPage.children.forEach(visit);
  let project = findNamedFrame(tops, name, 'project');
  if (!project) {
    const b = pageBounds();
    project = createHolder(name, figma.currentPage);
    project.x = b ? b.minX : 0;
    project.y = b ? b.maxY + SECTION_GAP : 0;
  }
  project.setPluginData('role', 'project');
  return project;
}

/** Frame tính năng trong dự án; chưa có -> tạo bên phải các frame đang có. */
function getFeatureFrame(project, name) {
  let feature = findNamedFrame(project.children, name, 'folder');
  if (!feature) {
    feature = figma.createFrame();
    feature.name = name;
    feature.fills = [];
    feature.clipsContent = false;
    appendRight(project, feature);
  }
  feature.setPluginData('role', 'folder');
  return feature;
}

/** Xếp lại các frame con không chồng nhau, rồi co giãn frame theo nội dung. */
function tidyFrame(frame) {
  const kids = frame.children;
  const xs = pushApart(kids.map((c) => ({ x: c.x, y: c.y, width: c.width, height: c.height })), GAP);
  kids.forEach((c, i) => {
    if (xs[i] !== c.x) c.x = xs[i];
  });
  fitFrame(frame);
}

// ---------------------------------------------------------------------------
// Component dùng chung: frame "Common" > "_Unsorted" (artist kéo sang Common/Btn, Common/Icon… để chọn thư mục sprite)
// ---------------------------------------------------------------------------
const SHARED_SECTION_KEY = '__psd_shared__';
const UNSORTED_NAME = '_Unsorted';

/** Frame Common trên mọi page (Common của từng dự án + Common dùng chung cả page kiểu cũ). Cần loadAllPagesAsync trước. */
function findCommonFrames() {
  const out = [];
  for (const page of figma.root.children) {
    const visit = (n) => {
      if (n.type === 'SECTION') n.children.forEach(visit);
      else if (isCommonFrame(n)) out.push(n);
      else if (isProjectFrame(n)) for (const c of n.children) if (isCommonFrame(c)) out.push(c);
    };
    page.children.forEach(visit);
  }
  // Frame do plugin tạo lên đầu, rồi frame ở page hiện tại.
  const rank = (f) => (f.getPluginData('role') === 'common' ? 0 : 2) + (pageOf(f) === figma.currentPage ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b));
}

function pageOf(node) {
  let n = node;
  while (n && n.type !== 'PAGE') n = n.parent;
  return n;
}

/** Frame chứa (không fill, không clip: chỉ để gom nhóm). */
function createHolder(name, parent) {
  const f = figma.createFrame();
  parent.appendChild(f);
  f.name = name;
  f.fills = [];
  f.clipsContent = false;
  return f;
}

/** Thêm node vào bên phải các node đang có trong frame cha. */
function appendRight(parent, node) {
  const pos = rightOf(parent.children, GAP, SECTION_PADDING);
  parent.appendChild(node);
  node.x = pos.x;
  node.y = pos.y;
}

/** Common của dự án (frame con "Common" của frame dự án); không có dự án -> Common dùng chung cả page (kiểu cũ). */
async function getCommonUnsorted(project) {
  let common = project
    ? project.children.find((n) => isCommonFrame(n) && n.getPluginData('role') === 'common') || project.children.find(isCommonFrame)
    : findCommonFrames().find((f) => !projectOf(f));
  if (!common && project) {
    common = figma.createFrame();
    common.name = 'Common';
    common.fills = [];
    common.clipsContent = false;
    appendRight(project, common);
  } else if (!common) {
    const b = pageBounds();
    common = createHolder('Common', figma.currentPage);
    common.x = b ? b.minX : 0;
    common.y = b ? b.maxY + SECTION_GAP : 0;
  }
  common.setPluginData('role', 'common');
  const page = pageOf(common);
  if (page) await page.loadAsync();

  let unsorted =
    common.findChild((n) => n.type === 'FRAME' && n.getPluginData('groupPath') === SHARED_SECTION_KEY) ||
    common.findChild((n) => n.type === 'FRAME' && n.name.toLowerCase() === UNSORTED_NAME.toLowerCase());
  if (!unsorted) {
    unsorted = figma.createFrame();
    const bottom = contentBottom(common.children);
    common.appendChild(unsorted);
    unsorted.name = UNSORTED_NAME;
    unsorted.fills = [];
    unsorted.clipsContent = false;
    unsorted.setPluginData('groupPath', SHARED_SECTION_KEY);
    unsorted.x = SECTION_PADDING;
    unsorted.y = bottom === null ? SECTION_PADDING : bottom + GAP;
  }
  return unsorted;
}

/** Co giãn frame theo nội dung bên trong (giống section). */
function fitFrame(frame) {
  const box = fitBox(frame.children, SECTION_PADDING);
  frame.resizeWithoutConstraints(box.width, box.height);
}

function setFillOpacity(inst, comp, opacity) {
  if (opacity == null || opacity >= 0.999) return;
  inst.fills = comp.fills.map((p) => Object.assign({}, p, { opacity }));
}

/** Thay ảnh thường (import trước đây) bằng instance của component dùng chung, giữ vị trí/thuộc tính. */
function replaceWithInstance(rect, comp) {
  const parent = rect.parent;
  const inst = comp.createInstance();
  // Chèn trước rồi mới xoá ảnh: group mất con cuối cùng sẽ tự bị xoá.
  parent.insertChild(parent.children.indexOf(rect), inst);
  sizeInstance(inst, comp, rect.width, rect.height);
  inst.relativeTransform = rect.relativeTransform;
  inst.name = rect.name;
  inst.visible = rect.visible;
  inst.opacity = rect.opacity;
  inst.blendMode = rect.blendMode;
  if (rect.effects.length) inst.effects = rect.effects;
  inst.constraints = rect.constraints;
  const fill = rect.fills[0];
  setFillOpacity(inst, comp, fill && fill.opacity);
  for (const key of rect.getPluginDataKeys()) {
    if (key !== 'pixelHash' && key !== 'thumb') inst.setPluginData(key, rect.getPluginData(key));
  }
  inst.locked = rect.locked;
  rect.remove();
  return inst;
}

/** Tạo / lấy component dùng chung cho từng nhóm (cùng tên + cùng hình), đổi ảnh cũ trong nhóm thành instance. */
class SharedLibrary {
  constructor({ plan, takenNames, folder, warn }) {
    this.warn = warn;
    this.byItem = plan.byItem;
    this.takenNames = takenNames;
    this.folder = folder; // frame Common/_Unsorted
    this.created = [];
    this.report = []; // {name, created, uses, promoted}
  }

  async componentFor(item) {
    const c = this.byItem.get(item);
    if (!c || c.failed) return null;
    if (!c.comp) {
      const existing = c.component && !c.component.node.removed ? c.component.node : null;
      try {
        c.comp = existing || this.create(c);
      } catch (err) {
        c.failed = true; // chèn ảnh thường thay vì mất layer
        this.warn(item.path, `Không tạo được component dùng chung "${c.name}": ${errorMessage(err)}`);
        return null;
      }
      c.entry = { name: c.comp.name, created: !existing, uses: 0, promoted: this.promote(c) };
      this.report.push(c.entry);
    }
    c.entry.uses++;
    return c.comp;
  }

  /** Component lấy ảnh lớn nhất trong nhóm (thu nhỏ thì không vỡ). */
  create(c) {
    const src = c.source;
    let imageHash;
    if (src.item) {
      imageHash = figma.createImage(src.item.png).hash;
    } else {
      const fill = src.node.fills.find((p) => p.type === 'IMAGE');
      imageHash = fill && fill.imageHash;
    }
    if (!imageHash) throw new Error(`Không lấy được ảnh cho component "${c.name}"`);
    const comp = figma.createComponent();
    comp.resize(src.width, src.height);
    comp.fills = [{ type: 'IMAGE', imageHash, scaleMode: 'FILL' }];
    comp.name = uniqueName(c.name, this.takenNames); // cùng tên khác hình -> _2
    comp.setPluginData('pixelHash', src.hash);
    if (src.thumb) comp.setPluginData('thumb', src.thumb);
    comp.setPluginData('shareName', c.name);
    comp.setPluginData('autoShared', '1');
    this.folder.appendChild(comp);
    this.created.push(comp);
    return comp;
  }

  /** Ảnh thường cùng nhóm ở các màn đã import -> instance (giữ kích thước của từng ảnh). */
  promote(c) {
    const comp = c.comp;
    let count = 0;
    for (const { node: rect } of c.rects) {
      if (rect.removed) continue;
      try {
        replaceWithInstance(rect, comp);
        count++;
      } catch (err) {
        this.warn(rect.name, `Không đổi được ảnh cũ thành instance "${comp.name}": ${errorMessage(err)}`);
      }
    }
    return count;
  }

  /** Xếp component mới vào Common/_Unsorted (dưới nội dung cũ), co giãn _Unsorted rồi Common. */
  finish() {
    if (!this.created.length) return;
    const placing = new Set(this.created);
    const bottom = contentBottom(this.folder.children.filter((c) => !placing.has(c)));
    placeGrid(this.created, SECTION_PADDING, bottom === null ? SECTION_PADDING : bottom + GAP);
    fitFrame(this.folder);
    if (this.folder.parent && this.folder.parent.type === 'FRAME') fitFrame(this.folder.parent);
  }

  summary() {
    return [...this.report.values()];
  }
}

function applyCommon(node, item, ctx, fallbackBlend, { withEffects = true } = {}) {
  node.name = item.name;
  node.visible = item.visible !== false;
  node.opacity = Math.max(0, Math.min(1, item.opacity == null ? 1 : item.opacity));
  const blend = toFigmaBlendMode(item.blendMode, fallbackBlend);
  if (!blend.supported) {
    ctx.warnings.push({ name: item.path, message: `Blend mode "${item.blendMode}" không có trong Figma, dùng ${blend.mode}` });
  }
  node.blendMode = blend.mode;
  if (withEffects && item.effects && item.effects.length) {
    try {
      node.effects = item.effects;
    } catch (err) {
      ctx.warnings.push({ name: item.path, message: `Không gắn được effect: ${errorMessage(err)}` });
    }
  }
}

function sizeInstance(inst, comp, width, height) {
  const sx = width / comp.width;
  const sy = height / comp.height;
  if (Math.abs(sx - sy) / Math.max(sx, sy) < 0.01) {
    // Cùng tỉ lệ: scale cả nội dung bên trong (như kéo Shift trong Figma).
    if (Math.abs(sx - 1) > 0.0001) inst.rescale(sx);
  } else {
    inst.resize(width, height);
  }
}

async function buildLayer(item, frame, ctx) {
  const match = item.matchable === false ? null : matchComponent(item.name, ctx.index);

  if (match && match.target) {
    const comp = match.target;
    const inst = comp.createInstance();
    frame.appendChild(inst);
    sizeInstance(inst, comp, item.frame.width, item.frame.height);
    inst.x = item.frame.x;
    inst.y = item.frame.y;
    // Ảnh component (artist cắt ra) đã gồm stroke/effect -> không gắn thêm effect Figma để tránh bị đôi.
    applyCommon(inst, item, ctx, 'NORMAL', { withEffects: false });
    ctx.instances++;
    ctx.matches.push({ layer: item.path, component: match.name, how: match.how });
    if (item.liveEffects) {
      ctx.warnings.push({
        name: item.path,
        message: `Khớp "${match.name}" nhưng layer còn Layer Style chưa flatten: kích thước instance chưa gồm stroke/effect. Chạy export-for-figma.jsx hoặc Flatten All Layer Effects trước`,
      });
    }
    if (item.fillOpacity != null && item.fillOpacity < 0.999) {
      ctx.warnings.push({
        name: item.path,
        message: `Fill Opacity ${Math.round(item.fillOpacity * 100)}% không áp được cho instance. Chạy export-for-figma.jsx để gộp vào ảnh`,
      });
    }
    if (!item.liveEffects && !item.smartObject) {
      const sameSize = Math.abs(item.frame.width - comp.width) < 1 && Math.abs(item.frame.height - comp.height) < 1;
      if (!sameSize) {
        ctx.warnings.push({
          name: item.path,
          message: `Khớp "${match.name}" nhưng không phải Smart Object: kích thước lấy theo pixel (${item.frame.width}×${item.frame.height}), có thể lệch nếu ảnh có viền trong suốt`,
        });
      }
    }
    return inst;
  }

  if (item.text && ctx.fonts) {
    try {
      return await buildText(item, frame, ctx);
    } catch (err) {
      ctx.warnings.push({ name: item.path, message: `Không tạo được text (${errorMessage(err)}): chèn dạng ảnh` });
    }
  }

  if (!item.png) throw new Error('Không có dữ liệu ảnh');
  // Fill Opacity của Photoshop = opacity của fill (effect như shadow không bị mờ theo).
  const fillOpacity = item.fillOpacity == null ? 1 : Math.max(0, Math.min(1, item.fillOpacity));

  // Layer cùng tên + cùng hình (có thể khác kích thước) với layer ở màn khác (hoặc lặp trong file này) -> instance component dùng chung.
  const shared = ctx.shared ? await ctx.shared.componentFor(item) : null;
  if (shared) {
    const inst = shared.createInstance();
    frame.appendChild(inst);
    sizeInstance(inst, shared, item.pixel.width, item.pixel.height);
    inst.x = item.pixel.x;
    inst.y = item.pixel.y;
    applyCommon(inst, item, ctx, 'NORMAL');
    setFillOpacity(inst, shared, fillOpacity);
    inst.setPluginData('psdPath', item.path);
    ctx.sharedUses++;
    return inst;
  }

  if (match && match.ambiguous) {
    ctx.warnings.push({ name: item.path, message: `Tên trùng phần cuối của nhiều component (${match.ambiguous.join(', ')}): chèn ảnh thường. Hãy đặt tên đầy đủ.` });
  } else if (item.marked) {
    ctx.warnings.push({ name: item.path, message: `Đánh dấu đỏ (component) nhưng không có component tên "${item.name}": chèn ảnh thường` });
  }

  const image = figma.createImage(item.png);
  const rect = figma.createRectangle();
  frame.appendChild(rect);
  rect.resize(item.pixel.width, item.pixel.height);
  rect.x = item.pixel.x;
  rect.y = item.pixel.y;
  rect.fills = [{ type: 'IMAGE', imageHash: image.hash, scaleMode: 'FILL', opacity: fillOpacity }];
  applyCommon(rect, item, ctx, 'NORMAL');
  if (item.matchable === false) {
    rect.locked = true;
  } else {
    // Để lần import sau nhận ra ảnh trùng, và để xuất Unity biết layer gốc.
    if (item.hash) rect.setPluginData('pixelHash', item.hash);
    if (item.thumb) rect.setPluginData('thumb', item.thumb);
    rect.setPluginData('psdPath', item.path);
  }
  ctx.images++;
  return rect;
}

// ---------------------------------------------------------------------------
// Text layer PSD -> TEXT của Figma
// ---------------------------------------------------------------------------
/** Tên font PostScript trong PSD -> font có trên máy (đã load). Thiếu font -> font thay thế + cảnh báo. */
class FontResolver {
  constructor() {
    this.index = null;
    this.cache = new Map();
    this.substituted = new Map();
  }

  resolve(psName) {
    if (!this.cache.has(psName)) this.cache.set(psName, this.load(psName));
    return this.cache.get(psName);
  }

  async load(psName) {
    if (!this.index) this.index = buildFontIndex((await figma.listAvailableFontsAsync()).map((f) => f.fontName));
    let m = matchFont(psName, this.index) || { font: FALLBACK_FONT, how: 'fallback' };
    try {
      await figma.loadFontAsync(m.font);
    } catch (err) {
      m = { font: FALLBACK_FONT, how: 'fallback' };
      await figma.loadFontAsync(FALLBACK_FONT);
    }
    if (m.how !== 'exact') this.substituted.set(psName, m);
    return m;
  }

  warnings() {
    return [...this.substituted].map(([ps, m]) => ({
      name: 'Font',
      message: `"${ps}" không có trên máy → dùng ${m.font.family} ${m.font.style}${m.how === 'family' ? ' (cùng họ, khác kiểu)' : ''}. Cài font rồi import lại để đúng`,
    }));
  }
}

const STROKE_ALIGN = { outside: 'OUTSIDE', inside: 'INSIDE', center: 'CENTER' };
const solidPaint = (c, opacity = 1) => ({ type: 'SOLID', color: { r: c.r, g: c.g, b: c.b }, opacity });
const sameColor = (a, b) => a.r === b.r && a.g === b.g && a.b === b.b;
const lineHeightOf = (run) => (run.leading ? { unit: 'PIXELS', value: run.leading } : { unit: 'AUTO' });
const letterSpacingOf = (run) => ({ unit: 'PERCENT', value: run.tracking / 10 }); // Photoshop: 1/1000 em
const decorationOf = (run) => (run.underline ? 'UNDERLINE' : run.strikethrough ? 'STRIKETHROUGH' : 'NONE');

/**
 * Đặt text sao cho vùng mực chữ (absoluteRenderBounds) trùng vùng pixel của layer PSD,
 * không phụ thuộc ascent/descent của font. Đúng font + 1 kiểu chữ mà cao lệch nhiều -> chỉnh cỡ chữ
 * (PSD có độ phân giải khác 72 ppi làm cỡ chữ đọc ra bị sai tỉ lệ).
 */
function fitInk(node, item, frame, align, exactFont, ctx) {
  const p = item.pixel;
  const target = { x: frame.absoluteTransform[0][2] + p.x, y: frame.absoluteTransform[1][2] + p.y, w: p.width, h: p.height };
  let r = node.absoluteRenderBounds;
  // Chỉ tin render bounds khi nó là khung mực chữ (nhỏ hơn khung text), không phải khung text.
  if (!r || !r.width || !r.height || r.height >= node.height * 0.98) {
    node.x = p.x + (p.width - node.width) / 2;
    node.y = p.y + (p.height - node.height) / 2;
    return;
  }
  if (exactFont) {
    const ratio = target.h / r.height;
    if (ratio < 0.85 || ratio > 1.15) {
      node.fontSize = Math.round(node.fontSize * ratio * 100) / 100;
      if (node.lineHeight.unit === 'PIXELS') node.lineHeight = { unit: 'PIXELS', value: node.lineHeight.value * ratio };
      ctx.warnings.push({ name: item.path, message: `Cỡ chữ chỉnh ×${ratio.toFixed(2)} cho khớp ảnh PSD` });
      r = node.absoluteRenderBounds || r;
    }
  }
  const dx =
    align === 'CENTER'
      ? target.x + target.w / 2 - (r.x + r.width / 2)
      : align === 'RIGHT'
        ? target.x + target.w - (r.x + r.width)
        : target.x - r.x;
  node.x += dx;
  node.y += target.y + target.h / 2 - (r.y + r.height / 2);
}

async function buildText(item, frame, ctx) {
  const t = item.text;
  const fonts = new Map();
  for (const run of t.runs) if (!fonts.has(run.font)) fonts.set(run.font, await ctx.fonts.resolve(run.font));
  const base = t.runs.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
  const fillOpacity = item.fillOpacity == null ? 1 : Math.max(0, Math.min(1, item.fillOpacity));

  const node = figma.createText();
  frame.appendChild(node);
  try {
    node.fontName = fonts.get(base.font).font;
    node.characters = t.characters;
    node.fontSize = Math.max(1, base.size);
    node.fills = [solidPaint(base.color, fillOpacity)];
    node.lineHeight = lineHeightOf(base);
    node.letterSpacing = letterSpacingOf(base);
    node.textDecoration = decorationOf(base);
    for (const run of t.runs) {
      if (run === base) continue;
      const { start, end } = run;
      if (run.font !== base.font) node.setRangeFontName(start, end, fonts.get(run.font).font);
      if (run.size !== base.size) node.setRangeFontSize(start, end, Math.max(1, run.size));
      if (!sameColor(run.color, base.color)) node.setRangeFills(start, end, [solidPaint(run.color, fillOpacity)]);
      if (run.leading !== base.leading) node.setRangeLineHeight(start, end, lineHeightOf(run));
      if (run.tracking !== base.tracking) node.setRangeLetterSpacing(start, end, letterSpacingOf(run));
      if (decorationOf(run) !== decorationOf(base)) node.setRangeTextDecoration(start, end, decorationOf(run));
    }
    for (const run of t.runs) {
      if (run.caps === 'ORIGINAL') continue;
      try {
        node.setRangeTextCase(run.start, run.end, run.caps);
      } catch (err) {
        ctx.warnings.push({ name: item.path, message: `Font không hỗ trợ ${run.caps}: giữ chữ gốc` });
      }
    }
    node.textAlignHorizontal = t.align;
    if (t.box) {
      node.resize(Math.max(1, t.box.width), Math.max(1, t.box.height));
      node.textAutoResize = 'HEIGHT';
      node.x = t.box.x;
      node.y = t.box.y;
    } else {
      node.textAutoResize = 'WIDTH_AND_HEIGHT';
      fitInk(node, item, frame, t.align, t.runs.length === 1 && fonts.get(base.font).how === 'exact', ctx);
    }
    // Stroke + effect sau khi canh vị trí (vùng mực chưa gồm viền / bóng).
    if (t.stroke) {
      node.strokes = [solidPaint(t.stroke.color, t.stroke.opacity)];
      node.strokeWeight = Math.max(0.5, t.stroke.size);
      try {
        node.strokeAlign = STROKE_ALIGN[t.stroke.position] || 'OUTSIDE';
      } catch (err) {
        // bản Figma cũ: text chỉ có stroke giữa
      }
    }
    applyCommon(node, item, ctx, 'NORMAL');
    node.setPluginData('psdPath', item.path);
  } catch (err) {
    node.remove();
    throw err;
  }
  ctx.texts++;
  return node;
}

async function buildList(items, frame, ctx) {
  const nodes = [];
  for (const item of items || []) {
    try {
      const node = item.kind === 'group' ? await buildGroup(item, frame, ctx) : await buildLayer(item, frame, ctx);
      if (node) nodes.push(node);
    } catch (err) {
      ctx.errors.push({ name: item.path, message: errorMessage(err) });
    }
    if (item.kind !== 'group') {
      ctx.done++;
      figma.ui.postMessage({ type: 'progress', done: ctx.done, total: ctx.total, name: item.path });
    }
  }
  return nodes;
}

async function buildGroup(item, frame, ctx) {
  const children = await buildList(item.children, frame, ctx);
  if (!children.length) return null;
  const group = figma.group(children, frame);
  applyCommon(group, item, ctx, 'PASS_THROUGH');
  ctx.groups++;
  return group;
}

/**
 * Chỗ đặt frame PSD:
 *  - import lại, frame cũ đã nằm trong dự án -> thay đúng chỗ frame cũ (artist có thể đã kéo sang tính năng khác / đổi tên)
 *  - tên đúng dạng "{dự án}_{tính năng}_{phần}" -> <Dự án>/<Tính năng>/<Tính năng>_<phần> (tạo frame dự án / tính năng
 *    nếu chưa có); frame cũ kiểu cũ (nằm ngoài dự án) bị thay bằng frame trong dự án
 *  - sai dạng -> như cũ: chỗ frame cũ hoặc thẳng trên page, dùng Common chung của page
 * Frame cũ ở page khác -> chuyển sang page đó trước.
 */
async function placePsd(doc, ctx) {
  const old = findOldFrames(doc.name);
  const inProject = old.find((f) => projectOf(f)) || null;
  const first = inProject || old[0] || null;
  const page = first && pageOf(first);
  if (page && page.id !== figma.currentPage.id) await figma.setCurrentPageAsync(page);

  const parsed = parsePsdName(doc.name);
  if (!parsed) {
    ctx.warnings.unshift({
      name: doc.name,
      message: 'Tên file PSD chưa đúng dạng {dự án}_{tính năng}_{phần} (vd Warrior_Leaderboard_tab_1): frame không vào frame dự án, dùng Common chung của page',
    });
  }
  const prev = inProject || (parsed ? null : old[0] || null);
  if (prev) {
    const project = projectOf(prev);
    const managed = Boolean(project) && (prev.parent.id === project.id || isFolderFrame(prev.parent));
    return { old, prev, project, holder: managed ? prev.parent : null, parent: prev.parent, name: prev.name };
  }
  if (!parsed) return { old, prev: null, project: null, holder: null, parent: figma.currentPage, name: stripExportSuffix(doc.name) };
  const project = getProjectFrame(parsed.project);
  const feature = getFeatureFrame(project, parsed.feature);
  return { old, prev: null, project, holder: feature, parent: feature, name: `${feature.name}_${parsed.part}` };
}

async function handlePsd(doc, options = {}) {
  await figma.loadAllPagesAsync(); // component / ảnh dùng chung / frame cũ có thể nằm ở page khác
  const ctx = {
    index: null,
    shared: null,
    fonts: options.textAsText !== false ? new FontResolver() : null,
    instances: 0,
    sharedUses: 0,
    texts: 0,
    images: 0,
    groups: 0,
    matches: [],
    warnings: [...(doc.warnings || [])],
    errors: [],
    done: 0,
    total: doc.layerCount || 0,
  };
  const place = await placePsd(doc, ctx);
  const replacing = new Set(place.old.map((f) => f.id));
  const scan = scanFile(doc.name, { project: place.project, replacing });
  ctx.index = buildIndex(scan.entries);

  if (options.autoShare !== false) {
    // Layer đã khớp component theo tên thì không tính vào việc tìm trùng.
    const docEntries = collectShareable(doc.children, (item) => {
      const m = matchComponent(item.name, ctx.index);
      return Boolean(m && m.target);
    });
    const plan = planShared(docEntries, scan, { sameFile: options.sameFile !== false });
    for (const e of plan.mismatches) {
      ctx.warnings.push({ name: e.item.path, message: `Cùng tên "${e.name}" với ảnh dùng chung nhưng khác hình: không gộp. Nếu là ảnh khác, hãy đặt tên khác` });
    }
    if (plan.clusters.length) {
      ctx.shared = new SharedLibrary({
        plan,
        takenNames: scan.takenNames,
        folder: await getCommonUnsorted(place.project),
        warn: (name, message) => ctx.warnings.push({ name, message }),
      });
    }
  }

  // Thay frame cũ -> đúng chỗ (vị trí + thứ tự layer); frame mới trong tính năng -> bên phải các màn đang có.
  const { parent, prev } = place;
  const frame = figma.createFrame();
  frame.name = place.name;
  frame.resize(doc.width, doc.height);
  frame.fills = [];
  frame.clipsContent = true;
  if (prev) {
    parent.insertChild(parent.children.findIndex((c) => c.id === prev.id) + 1, frame);
    frame.x = prev.x;
    frame.y = prev.y;
  } else if (parent.type === 'PAGE') {
    const b = pageBounds();
    parent.appendChild(frame);
    frame.x = b ? b.maxX + 200 : 0;
    frame.y = b ? b.minY : 0;
  } else {
    appendRight(parent, frame);
  }
  // Giữ psdSource của frame cũ: Unity nhận ra prefab cũ (id theo tên file PSD) dù tên file đổi đuôi _export.
  const before = prev || place.old[0];
  frame.setPluginData('psdSource', (before && before.getPluginData('psdSource')) || doc.name);

  if (doc.preview) {
    try {
      const preview = await buildLayer(doc.preview, frame, ctx);
      preview.setPluginData('role', 'preview'); // xuất Unity bỏ qua layer này
      ctx.images--; // ảnh preview không tính vào thống kê
    } catch (err) {
      ctx.warnings.push({ name: '_PSD preview', message: errorMessage(err) });
    }
  }
  await buildList(doc.children, frame, ctx);

  // Import lại: giữ constraints artist đã chỉnh trên frame cũ, rồi xoá frame cũ.
  let carried = 0;
  if (place.old.length) {
    const r = carryConstraints(prev || place.old[0], frame);
    carried = r.carried;
    if (r.dropped.length) {
      const sample = r.dropped.slice(0, 3).join(', ');
      ctx.warnings.push({
        name: frame.name,
        message: `${r.dropped.length} layer chỉ có ở frame cũ (đã bỏ khỏi PSD hoặc thêm tay trong Figma) bị xoá theo frame cũ: ${sample}${r.dropped.length > 3 ? '…' : ''}`,
      });
    }
    for (const f of place.old) if (!f.removed) f.remove();
  }

  let shared = [];
  if (ctx.shared) {
    ctx.shared.finish();
    shared = ctx.shared.summary();
  }
  // Frame tính năng / dự án: xếp lại cho khỏi chồng (màn / Common vừa lớn ra), co giãn theo nội dung.
  if (place.holder) tidyFrame(place.holder);
  if (place.project && (!place.holder || place.holder.id !== place.project.id)) tidyFrame(place.project);
  if (ctx.fonts) ctx.warnings.unshift(...ctx.fonts.warnings());

  const path = [place.project, place.holder, frame]
    .filter((n, i, all) => n && all.findIndex((m) => m && m.id === n.id) === i)
    .map((n) => n.name)
    .join('/');
  figma.currentPage.selection = [frame];
  figma.viewport.scrollAndZoomIntoView([frame]);
  figma.ui.postMessage({
    type: 'done',
    mode: 'psd',
    name: doc.name,
    path,
    replaced: place.old.length,
    carried,
    instances: ctx.instances,
    sharedUses: ctx.sharedUses,
    texts: ctx.texts,
    images: ctx.images,
    groups: ctx.groups,
    matches: ctx.matches,
    shared,
    common: place.project ? `${place.project.name}/Common` : 'Common',
    warnings: ctx.warnings,
    errors: ctx.errors,
  });
  const newShared = shared.filter((s) => s.created).length;
  figma.notify(
    `${path}${place.old.length ? ' (thay frame cũ)' : ''}: ${ctx.instances} instance, ${ctx.sharedUses} dùng chung (${newShared} component mới), ${ctx.texts} text, ${ctx.images} ảnh, ${ctx.errors.length} lỗi`,
  );
}

// ---------------------------------------------------------------------------
// Luồng 3: frame -> JSON cho Unity
// ---------------------------------------------------------------------------
/** Phần đang chọn sẽ xuất thành gì (prefab nào / sprite dùng chung), để artist thấy trước khi xuất Unity. */
function postSelection() {
  const selection = figma.currentPage.selection;
  const names = selection.map((n) => n.name);
  const { units } = resolveUnits(selection);
  const slice = (n) => {
    const r = n.type === 'COMPONENT' ? nineSliceOf(n) : null;
    return r && r.border ? ` 9-slice (${borderLabel(r.border)})` : '';
  };
  const labels = units.map((u) =>
    u.kind === 'common'
      ? `${u.project ? `${u.project.name}/` : ''}${u.node.name} → sprite dùng chung${slice(u.node)}`
      : u.kind === 'screen'
        ? `▣ ${u.folder ? `${u.folder}/` : ''}${u.node.name}`
        : `◇ ${u.node.name} → sprite${slice(u.node)}`,
  );
  figma.ui.postMessage({ type: 'selection', count: names.length, names: names.slice(0, 5), units: labels.slice(0, 8), unitCount: labels.length });
}
figma.on('selectionchange', postSelection);
figma.on('currentpagechange', postSelection);
postSelection();

/** Id ngẫu nhiên lưu trong file Figma: Unity phân biệt màn hình của các file Figma khác nhau. */
function figmaFileId() {
  let id = figma.root.getPluginData('fileId');
  if (!id) {
    id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    figma.root.setPluginData('fileId', id);
  }
  return id;
}

async function handleUnity(options = {}) {
  await figma.loadAllPagesAsync(); // ảnh Common có thể nằm ở page khác
  const result = await exportUnity(figma.currentPage.selection, {
    commonFrames: findCommonFrames(),
    fileName: figma.root.name,
    fileId: figmaFileId(),
    textMode: options.textMode,
    progress: (done, total, name) => figma.ui.postMessage({ type: 'progress', done, total, name }),
  });
  figma.ui.postMessage({ type: 'done', mode: 'unity', ...result });
  figma.notify(`Unity: ${result.prefabCount} prefab, ${result.spriteCount} sprite, ${result.warnings.length} cảnh báo`);
}

// ---------------------------------------------------------------------------
figma.ui.onmessage = async (msg) => {
  try {
    if (msg.type === 'upload') await handleUpload(msg.files);
    else if (msg.type === 'psd') await handlePsd(msg.doc, msg.options);
    else if (msg.type === 'unity') await handleUnity(msg.options);
    else if (msg.type === 'close') figma.closePlugin();
  } catch (err) {
    figma.ui.postMessage({ type: 'fatal', message: errorMessage(err) });
  }
};
