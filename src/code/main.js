// Sandbox Figma: 2 luồng
//  - 'upload': ảnh trên máy -> component (cập nhật lại theo pluginData 'sourcePath')
//  - 'psd'   : cây layer PSD -> frame; layer trùng tên component -> instance, còn lại -> ảnh
import { buildIndex, matchComponent } from './components.js';
import { toFigmaBlendMode } from './blend.js';
import { groupPathOf, gridPositions, contentBottom, fitBox } from './layout.js';

const GAP = 40;
const MAX_ROW_WIDTH = 2000;

figma.showUI(__html__, { width: 380, height: 480, themeColors: true });

const errorMessage = (err) => String(err && err.message ? err.message : err);

// ---------------------------------------------------------------------------
// Vị trí đặt nội dung mới trên page
// ---------------------------------------------------------------------------
function pageBounds(exclude) {
  let minX = null, minY = null, maxX = null, maxY = null;
  for (const n of figma.currentPage.children) {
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
// Luồng 2: PSD -> frame (dùng lại component theo tên layer)
// ---------------------------------------------------------------------------
async function collectComponentEntries() {
  await figma.loadAllPagesAsync();
  const entries = [];
  for (const n of figma.root.findAllWithCriteria({ types: ['COMPONENT', 'COMPONENT_SET'] })) {
    if (n.type === 'COMPONENT' && n.parent && n.parent.type === 'COMPONENT_SET') continue;
    const target = n.type === 'COMPONENT_SET' ? n.defaultVariant : n;
    if (target) entries.push({ name: n.name, target });
  }
  return entries;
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

  if (match && match.ambiguous) {
    ctx.warnings.push({ name: item.path, message: `Tên trùng phần cuối của nhiều component (${match.ambiguous.join(', ')}): chèn ảnh thường. Hãy đặt tên đầy đủ.` });
  } else if (item.marked) {
    ctx.warnings.push({ name: item.path, message: `Đánh dấu đỏ (component) nhưng không có component tên "${item.name}": chèn ảnh thường` });
  }
  if (!item.png) throw new Error('Không có dữ liệu ảnh');

  const image = figma.createImage(item.png);
  const rect = figma.createRectangle();
  frame.appendChild(rect);
  rect.resize(item.pixel.width, item.pixel.height);
  rect.x = item.pixel.x;
  rect.y = item.pixel.y;
  // Fill Opacity của Photoshop = opacity của fill (effect như shadow không bị mờ theo).
  const fillOpacity = item.fillOpacity == null ? 1 : Math.max(0, Math.min(1, item.fillOpacity));
  rect.fills = [{ type: 'IMAGE', imageHash: image.hash, scaleMode: 'FILL', opacity: fillOpacity }];
  applyCommon(rect, item, ctx, 'NORMAL');
  if (item.matchable === false) rect.locked = true;
  ctx.images++;
  return rect;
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

async function handlePsd(doc) {
  const ctx = {
    index: buildIndex(await collectComponentEntries()),
    instances: 0,
    images: 0,
    groups: 0,
    matches: [],
    warnings: [...(doc.warnings || [])],
    errors: [],
    done: 0,
    total: doc.layerCount || 0,
  };

  const b = pageBounds();
  const frame = figma.createFrame();
  frame.name = doc.name;
  frame.resize(doc.width, doc.height);
  frame.fills = [];
  frame.clipsContent = true;
  frame.x = b ? b.maxX + 200 : 0;
  frame.y = b ? b.minY : 0;
  figma.currentPage.appendChild(frame);
  frame.setPluginData('psdSource', doc.name);

  if (doc.preview) {
    try {
      await buildLayer(doc.preview, frame, ctx);
      ctx.images--; // ảnh preview không tính vào thống kê
    } catch (err) {
      ctx.warnings.push({ name: '_PSD preview', message: errorMessage(err) });
    }
  }
  await buildList(doc.children, frame, ctx);

  figma.currentPage.selection = [frame];
  figma.viewport.scrollAndZoomIntoView([frame]);
  figma.ui.postMessage({
    type: 'done',
    mode: 'psd',
    name: doc.name,
    instances: ctx.instances,
    images: ctx.images,
    groups: ctx.groups,
    matches: ctx.matches,
    warnings: ctx.warnings,
    errors: ctx.errors,
  });
  figma.notify(`${doc.name}: ${ctx.instances} instance, ${ctx.images} ảnh, ${ctx.errors.length} lỗi`);
}

// ---------------------------------------------------------------------------
figma.ui.onmessage = async (msg) => {
  try {
    if (msg.type === 'upload') await handleUpload(msg.files);
    else if (msg.type === 'psd') await handlePsd(msg.doc);
    else if (msg.type === 'close') figma.closePlugin();
  } catch (err) {
    figma.ui.postMessage({ type: 'fatal', message: errorMessage(err) });
  }
};
