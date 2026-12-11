// Cấu trúc file Figma -> đơn vị xuất Unity. Thuần JS (chỉ đọc type / name / parent / children / pluginData), test được bằng Node.
//
//   Warrior                       frame dự án (plugin đánh dấu role=project, hoặc frame gốc có chứa frame Common)
//   ├─ Common                     ảnh dùng chung CỦA DỰ ÁN: chỉ sinh sprite
//   │  ├─ Btn                     frame con = thư mục con (Sprite dùng chung/Btn/)
//   │  │  └─ btn_red              ảnh -> Sprite dùng chung/Btn/btn_red.png
//   │  └─ icon_x                  ảnh nằm thẳng trong Common -> _Unsorted/
//   ├─ Leaderboard                frame tính năng = thư mục (role=folder, hoặc mọi layer con là frame)
//   │  ├─ Leaderboard_tab_1       phần = prefab Leaderboard/Leaderboard_tab_1 (không có thư mục dự án)
//   │  └─ Leaderboard_tab_2
//   └─ Home                       frame có nội dung nằm thẳng trong dự án = prefab Home
//
// Kiểu cũ (không có frame dự án) vẫn chạy: frame gốc "Common" dùng chung cả page; frame gốc chỉ chứa frame = thư mục;
// frame gốc khác = prefab. Frame dựng từ PSD (pluginData psdSource) luôn là prefab, kể cả khi bên trong chỉ có frame.
//
// "Frame gốc" = node nằm thẳng trên page hoặc trong section.
import { isCommonName, isDemoName } from '../common/naming.js';
import { shareName } from './shared.js';

const VECTORISH = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'ELLIPSE', 'RECTANGLE', 'STAR', 'LINE', 'POLYGON', 'GROUP']);
const pluginData = (n, key) => (n && typeof n.getPluginData === 'function' ? n.getPluginData(key) : '');

export function isTopLevel(node) {
  const p = node && node.parent;
  return !p || p.type === 'PAGE' || p.type === 'SECTION' || p.type === 'DOCUMENT';
}

/** Node gốc (frame/group nằm thẳng trên page / trong section) chứa node. */
export function rootOf(node) {
  let n = node;
  while (n && !isTopLevel(n)) n = n.parent;
  return n;
}

/** Frame dự án: frame gốc được plugin đánh dấu, hoặc có chứa frame Common. */
export function isProjectFrame(node) {
  if (!node || node.type !== 'FRAME' || !isTopLevel(node) || isCommonName(node.name)) return false;
  if (pluginData(node, 'role') === 'project') return true;
  return (node.children || []).some((c) => c.type === 'FRAME' && isCommonName(c.name));
}

/** Dự án chứa node (null nếu không nằm trong dự án nào). */
export function projectOf(node) {
  const root = rootOf(node);
  return isProjectFrame(root) ? root : null;
}

/** Frame Common: nằm thẳng trên page (dùng chung cả page, kiểu cũ) hoặc thẳng trong frame dự án. */
export function isCommonFrame(node) {
  if (!node || node.type !== 'FRAME' || !isCommonName(node.name)) return false;
  return isTopLevel(node) || isProjectFrame(node.parent);
}

const nonDemoChildren = (n) => (n.children || []).filter((c) => !isDemoName(c.name));

/**
 * Frame thư mục (tính năng): frame gốc (không phải dự án) hoặc frame con trực tiếp của dự án,
 * được đánh dấu role=folder hoặc mọi layer con (trừ demo_*) đều là frame. Frame dựng từ PSD không bao giờ là thư mục.
 */
export function isFolderFrame(node) {
  if (!node || node.type !== 'FRAME' || isCommonName(node.name) || isProjectFrame(node)) return false;
  if (!(isTopLevel(node) || isProjectFrame(node.parent))) return false;
  if (pluginData(node, 'psdSource')) return false;
  if (pluginData(node, 'role') === 'folder') return true;
  const kids = nonDemoChildren(node);
  return kids.length > 0 && kids.every((c) => c.type === 'FRAME');
}

/**
 * Node nằm trong frame Common -> tên các frame thư mục giữa Common và node (["Btn"]); không nằm trong Common -> null.
 */
export function commonDirOf(node) {
  const dirs = [];
  for (let n = node && node.parent; n && n.type !== 'PAGE' && n.type !== 'DOCUMENT'; n = n.parent) {
    if (isCommonFrame(n)) return dirs;
    if (n.type === 'FRAME') dirs.unshift(n.name);
  }
  return null;
}

export const isInCommon = (node) => isCommonFrame(node) || commonDirOf(node) !== null;

/** Group chỉ gồm vector (icon vẽ bằng vector) -> 1 ảnh. */
function isVectorGroup(node) {
  const ok = (n) =>
    VECTORISH.has(n.type) &&
    !('fills' in n && Array.isArray(n.fills) && n.fills.some((p) => p.type === 'IMAGE')) &&
    (!('children' in n) || n.children.every(ok));
  return 'children' in node && node.children.length > 0 && node.children.every(ok);
}

const isSimpleComponent = (c) => Boolean(c) && (!('children' in c) || c.children.length === 0 || isVectorGroup(c));

/**
 * Ảnh trong các frame Common.
 * @returns {{
 *   entries: {name: string, node: any, dir: string[], path: string}[],  ảnh (xuất thành sprite dùng chung)
 *   components: any[],                                                    component phức tạp (xuất thành prefab)
 *   index: Map<string, any>,                                              tên (shareName) -> entry, để tra theo tên
 *   duplicates: {name: string, paths: string[]}[],
 * }}
 */
export function buildCommonIndex(commonFrames) {
  const entries = [];
  const components = [];
  const seen = new Set();
  const walk = (node, dir) => {
    for (const child of node.children || []) {
      if (isDemoName(child.name) || child.type === 'TEXT' || child.type === 'SLICE') continue;
      if (child.type === 'FRAME' || child.type === 'SECTION') {
        walk(child, child.type === 'FRAME' ? [...dir, child.name] : dir);
      } else if (child.type === 'GROUP' && !isVectorGroup(child)) {
        walk(child, dir); // group thường: không phải thư mục, chỉ gom layer
      } else if (child.type === 'COMPONENT' && !isSimpleComponent(child)) {
        components.push(child);
      } else if (child.type === 'COMPONENT_SET') {
        const main = child.defaultVariant || (child.children || [])[0];
        if (isSimpleComponent(main)) entries.push({ name: shareName(child.name), node: child, dir, path: [...dir, child.name].join('/') });
        else components.push(...(child.children || []));
      } else {
        entries.push({ name: shareName(child.name), node: child, dir, path: [...dir, child.name].join('/') });
      }
    }
  };
  for (const frame of commonFrames || []) {
    if (!frame || seen.has(frame.id)) continue;
    seen.add(frame.id);
    walk(frame, []);
  }

  const index = new Map();
  const dup = new Map();
  for (const e of entries) {
    if (!e.name) continue;
    if (!index.has(e.name)) index.set(e.name, e);
    else dup.set(e.name, [...(dup.get(e.name) || [index.get(e.name).path]), e.path]);
  }
  return { entries, components, index, duplicates: [...dup].map(([name, paths]) => ({ name, paths })) };
}

/**
 * Selection -> đơn vị xuất. `project`: frame dự án chứa đơn vị (null nếu kiểu cũ), để tra ảnh Common đúng dự án.
 *  - {kind: 'common', node, project}            ảnh trong Common (cả frame Common / thư mục con / 1 ảnh)
 *  - {kind: 'screen', node, folder, project}    prefab màn hình; folder = tên frame tính năng ('' nếu không có)
 *  - {kind: 'component', node, project}         component được chọn trực tiếp (ngoài Common)
 *  - {kind: 'instance', node, project}          instance được chọn trực tiếp (ngoài Common) -> prefab của component gốc
 * @returns {{units: any[], warnings: {node: any, message: string}[]}}
 */
export function resolveUnits(selection) {
  const units = [];
  const warnings = [];
  const seen = new Set();
  const add = (unit) => {
    if (seen.has(unit.node.id)) return;
    seen.add(unit.node.id);
    units.push({ ...unit, project: projectOf(unit.node) });
  };
  const demo = (node) => warnings.push({ node, message: 'Tên demo_*: không xuất sang Unity' });
  const loose = (node, parent) =>
    warnings.push({ node, message: `Nằm thẳng trong frame "${parent.name}" (không thuộc frame màn nào): không xuất` });
  const screen = (node) => {
    if (isDemoName(node.name)) return demo(node);
    return add({ kind: 'screen', node, folder: isFolderFrame(node.parent) ? node.parent.name : '' });
  };
  const expandFolder = (folder) => {
    for (const c of folder.children) {
      if (isDemoName(c.name)) continue;
      if (c.type === 'FRAME') screen(c);
      else loose(c, folder);
    }
  };
  const expandProject = (project) => {
    for (const c of project.children) {
      if (isDemoName(c.name)) continue;
      if (isCommonFrame(c)) add({ kind: 'common', node: c });
      else if (isFolderFrame(c)) expandFolder(c);
      else if (c.type === 'FRAME') screen(c);
      else loose(c, project);
    }
  };

  const visit = (node) => {
    if (node.type === 'SECTION') return node.children.forEach(visit);
    if (isInCommon(node)) return isDemoName(node.name) ? demo(node) : add({ kind: 'common', node });
    if (node.type === 'COMPONENT_SET') return node.children.forEach(visit);
    if (node.type === 'COMPONENT') return isDemoName(node.name) ? demo(node) : add({ kind: 'component', node });
    if (node.type === 'INSTANCE' && isTopLevel(node)) return isDemoName(node.name) ? demo(node) : add({ kind: 'instance', node });

    const root = rootOf(node);
    if (!root || !['FRAME', 'GROUP'].includes(root.type)) return undefined;
    if (isDemoName(root.name)) return demo(root);
    // Đường đi từ gốc xuống node: [dự án] -> [tính năng] -> màn
    const chain = [];
    for (let n = node; n; n = n.parent) {
      chain.unshift(n);
      if (n === root) break;
    }
    let i = 0;
    if (isProjectFrame(root)) {
      if (node === root) return expandProject(root);
      i = 1;
      if (isDemoName(chain[1].name)) return demo(chain[1]);
    }
    const level = chain[i];
    if (isFolderFrame(level)) {
      if (node === level) return expandFolder(level);
      const part = chain[i + 1];
      return part.type === 'FRAME' ? screen(part) : loose(part, level);
    }
    if (level !== root && level.type !== 'FRAME') return loose(level, root);
    return screen(level);
  };
  (selection || []).forEach(visit);
  return { units, warnings };
}
