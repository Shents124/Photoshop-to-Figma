// Cấu trúc file Figma -> đơn vị xuất Unity. Thuần JS (chỉ đọc type / name / parent / children), test được bằng Node.
//
//   Common                    frame gốc tên "Common": chỉ sinh sprite dùng chung
//   ├─ Btn                    frame con = thư mục con (Sprite dùng chung/Btn/)
//   │  └─ btn_red             ảnh -> Sprite dùng chung/Btn/btn_red.png
//   └─ icon_x                 ảnh nằm thẳng trong Common -> _Unsorted/
//   Leaderboard               frame gốc chỉ chứa frame con = thư mục
//   ├─ Leaderboard_tab_1      frame cấp 2 = prefab Leaderboard/Leaderboard_tab_1
//   └─ Leaderboard_tab_2
//   Home                      frame gốc có ảnh / text / group… = prefab Home (frame con bên trong là GameObject)
//
// "Frame gốc" = node nằm thẳng trên page hoặc trong section.
import { isCommonName, isDemoName } from '../common/naming.js';
import { shareName } from './shared.js';

const VECTORISH = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'ELLIPSE', 'RECTANGLE', 'STAR', 'LINE', 'POLYGON', 'GROUP']);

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

export const isCommonRoot = (node) => Boolean(node) && node.type === 'FRAME' && isTopLevel(node) && isCommonName(node.name);

/** Frame thư mục: frame gốc (không phải Common) mà mọi layer con (trừ demo_*) đều là frame. */
export function isFolderFrame(node) {
  if (!node || node.type !== 'FRAME' || !isTopLevel(node) || isCommonRoot(node)) return false;
  const kids = (node.children || []).filter((c) => !isDemoName(c.name));
  return kids.length > 0 && kids.every((c) => c.type === 'FRAME');
}

/**
 * Node nằm trong frame Common -> tên các frame thư mục giữa Common và node (["Btn"]); không nằm trong Common -> null.
 */
export function commonDirOf(node) {
  const dirs = [];
  for (let n = node && node.parent; n; n = n.parent) {
    if (n.type === 'PAGE' || n.type === 'DOCUMENT') return null;
    if (isTopLevel(n)) return isCommonRoot(n) ? dirs : null;
    if (n.type === 'FRAME') dirs.unshift(n.name);
  }
  return null;
}

export const isInCommon = (node) => isCommonRoot(node) || commonDirOf(node) !== null;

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
 * Selection -> đơn vị xuất.
 *  - {kind: 'common', node}               ảnh trong Common (cả frame Common / thư mục con / 1 ảnh)
 *  - {kind: 'screen', node, folder}       prefab màn hình; folder = tên frame thư mục ('' nếu frame gốc là prefab)
 *  - {kind: 'component', node}            component được chọn trực tiếp (ngoài Common)
 *  - {kind: 'instance', node}             instance được chọn trực tiếp (ngoài Common) -> prefab của component gốc
 * @returns {{units: any[], warnings: {node: any, message: string}[]}}
 */
export function resolveUnits(selection) {
  const units = [];
  const warnings = [];
  const seen = new Set();
  const add = (unit) => {
    if (seen.has(unit.node.id)) return;
    seen.add(unit.node.id);
    units.push(unit);
  };
  const demo = (node) => warnings.push({ node, message: 'Tên demo_*: không xuất sang Unity' });
  const screen = (node, folder) => (isDemoName(node.name) ? demo(node) : add({ kind: 'screen', node, folder }));

  const visit = (node) => {
    if (node.type === 'SECTION') return node.children.forEach(visit);
    if (isInCommon(node)) return isDemoName(node.name) ? demo(node) : add({ kind: 'common', node });
    if (node.type === 'COMPONENT_SET') return node.children.forEach(visit);
    if (node.type === 'COMPONENT') return isDemoName(node.name) ? demo(node) : add({ kind: 'component', node });
    if (node.type === 'INSTANCE' && isTopLevel(node)) return isDemoName(node.name) ? demo(node) : add({ kind: 'instance', node });

    const root = rootOf(node);
    if (!root || !['FRAME', 'GROUP'].includes(root.type)) return undefined;
    if (isDemoName(root.name)) return demo(root);
    if (!isFolderFrame(root)) return screen(root, '');
    // Frame thư mục: chọn cả thư mục -> mọi frame con; chọn layer bên trong -> frame cấp 2 chứa nó.
    if (node === root) return root.children.forEach((c) => (isDemoName(c.name) ? undefined : screen(c, root.name)));
    let level2 = node;
    while (level2.parent !== root) level2 = level2.parent;
    return screen(level2, root.name);
  };
  (selection || []).forEach(visit);
  return { units, warnings };
}
