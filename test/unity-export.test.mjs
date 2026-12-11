// exportUnity với API `figma` giả lập. Đặt FIGMA_UNITY_OUT=<file> để ghi JSON ra (dùng thử importer trong Unity).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { exportUnity } from '../src/code/unity.js';
import { resolveUnits } from '../src/code/figma-structure.js';

const pngSize = (bytes) => {
  const png = PNG.sync.read(Buffer.from(bytes));
  return { width: png.width, height: png.height };
};
const solidPng = (w, h, rgba) => {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < png.data.length; i += 4) png.data.set(rgba, i);
  return new Uint8Array(PNG.sync.write(png));
};

const images = new Map([
  ['h-bg', new Uint8Array(readFileSync('Component/avatar_0.png'))],
  ['h-icon', new Uint8Array(readFileSync('Component/avatar_1.png'))],
  ['h-gear', new Uint8Array(readFileSync('Component/avatar_12.png'))],
  ['h-shine', new Uint8Array(readFileSync('Component/avatar_13.png'))],
  ['h-ok', new Uint8Array(readFileSync('Component/avatar_18.png'))],
  ['h-demo', new Uint8Array(readFileSync('Component/avatar_6.png'))],
]);
const BG = pngSize(images.get('h-bg'));
const ICON = pngSize(images.get('h-icon'));

globalThis.figma = {
  getImageByHash: (h) =>
    images.has(h)
      ? { getBytesAsync: async () => images.get(h), getSizeAsync: async () => pngSize(images.get(h)) }
      : null,
  base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
};

/** Màu riêng theo id node: ảnh export của 2 node khác nhau không trùng bytes. */
const colorOf = (s) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return [h & 255, (h >>> 8) & 255, (h >>> 16) & 255, 255];
};

/**
 * exportAsync giả (Export PNG 1x): kích thước = vùng render; layer chỉ là 1 ảnh cùng cỡ -> đúng bytes ảnh đó
 * (2 layer cùng ảnh cùng cỡ export ra giống hệt nhau, như Figma).
 */
async function fakeExport(n) {
  const rb = n.absoluteRenderBounds;
  const w = Math.round(rb.width);
  const h = Math.round(rb.height);
  const f = !n.children && n.fills.length === 1 && n.fills[0].type === 'IMAGE' ? images.get(n.fills[0].imageHash) : null;
  if (f) {
    const s = pngSize(f);
    if (s.width === w && s.height === h) return f;
  }
  return solidPng(w, h, colorOf(n.id));
}

/** Sprite theo đường dẫn file (key sprite là hash ảnh export). */
const spriteAt = (data, path) => data.sprites.find((s) => s.path === path);

let nextId = 1;
/** Node giả: ax/ay là toạ độ tuyệt đối góc trên-trái. */
function node(type, props = {}, children) {
  const { ax = 0, ay = 0, pluginData = {}, ...rest } = props;
  const n = {
    type,
    id: `${nextId++}:1`,
    name: type.toLowerCase(),
    visible: true,
    opacity: 1,
    blendMode: type === 'GROUP' || type === 'FRAME' ? 'PASS_THROUGH' : 'NORMAL',
    width: 10,
    height: 10,
    fills: [],
    strokes: [],
    effects: [],
    constraints: { horizontal: 'MIN', vertical: 'MIN' },
    getPluginData: (k) => pluginData[k] || '',
    exportAsync: async () => fakeExport(n),
    ...rest,
  };
  if (type === 'GROUP') delete n.constraints;
  if (!('cornerRadius' in rest) && type !== 'GROUP') n.cornerRadius = 0;
  n.absoluteTransform = [
    [1, 0, ax],
    [0, 1, ay],
  ];
  n.absoluteRenderBounds = { x: ax, y: ay, width: n.width, height: n.height };
  if (children) {
    n.children = children;
    children.forEach((c) => (c.parent = n));
  }
  return n;
}
const imageFill = (imageHash) => [{ type: 'IMAGE', imageHash, scaleMode: 'FILL', visible: true, opacity: 1 }];
const solid = (r, g, b, opacity = 1) => [{ type: 'SOLID', color: { r, g, b }, opacity, visible: true }];
const seg = (start, end, extra = {}) => ({
  start,
  end,
  fontName: { family: 'Roboto', style: 'Bold' },
  fontSize: 32,
  fills: solid(1, 1, 1),
  textCase: 'ORIGINAL',
  textDecoration: 'NONE',
  letterSpacing: { unit: 'PERCENT', value: 0 },
  lineHeight: { unit: 'AUTO' },
  ...extra,
});
/** TEXT giả: segments = kết quả getStyledTextSegments */
function textNode(characters, segments, props = {}) {
  return node('TEXT', {
    characters,
    textAlignHorizontal: 'CENTER',
    textAlignVertical: 'CENTER',
    textAutoResize: 'WIDTH_AND_HEIGHT',
    strokeWeight: 0,
    strokeAlign: 'OUTSIDE',
    getStyledTextSegments: () => segments,
    ...props,
  });
}
const byNameIn = (prefab, name) => prefab.nodes.find((n) => n.name === name);
const instance = (main, props) => node('INSTANCE', { ...props, getMainComponentAsync: async () => main });

// Component 1 ảnh (giống component dùng chung tạo từ PSD)
const iconComp = node('COMPONENT', { name: 'Shared/icon', key: 'k-icon', width: ICON.width, height: ICON.height, fills: imageFill('h-icon') });
// Page Shared: section tự tạo của plugin (không phải nhóm) và section nhóm "icon_gear"
node('SECTION', { name: 'Dùng chung (từ PSD)', pluginData: { groupPath: '__psd_shared__' } }, [iconComp]);
const gearComp = node('COMPONENT', { name: 'icon_gear_01', key: 'k-gear', width: 50, height: 50, fills: imageFill('h-gear') });
node('SECTION', { name: 'icon_gear' }, [gearComp]);
const okBtnComp = node('COMPONENT', { name: 'button/btn_ok', key: 'k-ok', width: 50, height: 50, fills: imageFill('h-ok') });
// Component phức tạp: nền + chữ
const okComp = node('COMPONENT', { name: 'Buttons/OK', width: 120, height: 40, ax: 5000, ay: 0 }, [
  node('RECTANGLE', { name: 'bg', ax: 5000, ay: 0, width: 120, height: 40, fills: [{ type: 'SOLID', color: { r: 0, g: 0.5, b: 1 }, visible: true }] }),
  node('RECTANGLE', { name: 'shine', ax: 5000, ay: 0, width: 40, height: 40, fills: imageFill('h-shine') }),
  textNode('OK', [seg(0, 2, { fontSize: 20 })], { name: 'txt_label', ax: 5010, ay: 10, width: 100, height: 20 }),
  // text không có tên txt_: mặc định vẫn xuất; txtOnly -> bỏ
  textNode('Mua', [seg(0, 3)], { name: 'Mua', ax: 5010, ay: 10, width: 100, height: 20 }),
]);

function screens() {
  const home = node(
    'FRAME',
    { name: 'Home', ax: 1000, ay: 0, width: 400, height: 300, clipsContent: true },
    [
      node('RECTANGLE', { name: '_PSD preview', ax: 1000, ay: 0, width: 400, height: 300, fills: imageFill('h-bg'), pluginData: { role: 'preview' } }),
      node('RECTANGLE', { name: 'bg', ax: 1000, ay: 0, width: BG.width, height: BG.height, fills: imageFill('h-bg') }),
      // ảnh thường trùng ảnh của component, đứng trước instance -> sprite vẫn thuộc component
      node('RECTANGLE', { name: 'icon_flat', ax: 1300, ay: 0, width: ICON.width, height: ICON.height, fills: imageFill('h-icon') }),
      node('GROUP', { name: 'row', ax: 1010, ay: 100, width: 300, height: 80 }, [
        instance(iconComp, { name: 'icon', ax: 1010, ay: 100, width: ICON.width, height: ICON.height }),
        instance(iconComp, { name: 'icon', ax: 1100, ay: 100, width: ICON.width * 2, height: ICON.height * 2, opacity: 0.5 }),
        instance(okComp, { name: 'btn', ax: 1200, ay: 100, width: 240, height: 80 }), // scale x2
      ]),
      textNode('Gold: 100', [seg(0, 6), seg(6, 9, { fills: solid(1, 0.8, 0), fontName: { family: 'Roboto', style: 'Black' } })], {
        name: 'txt_title',
        ax: 1100,
        ay: 250,
        width: 200,
        height: 30,
        strokes: solid(0, 0, 0),
        strokeWeight: 3,
        effects: [{ type: 'DROP_SHADOW', visible: true, color: { r: 0, g: 0, b: 0, a: 0.5 }, offset: { x: 0, y: 4 }, radius: 2 }],
      }),
      textNode('Fancy', [seg(0, 5, { fills: [{ type: 'GRADIENT_LINEAR', visible: true }] })], {
        name: 'txt_fancy',
        ax: 1100,
        ay: 200,
        width: 100,
        height: 30,
      }),
      node('RECTANGLE', {
        name: 'overlay',
        ax: 1000,
        ay: 0,
        width: 400,
        height: 300,
        opacity: 0.5,
        constraints: { horizontal: 'STRETCH', vertical: 'STRETCH' },
        fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 }, opacity: 0.8, visible: true }],
      }),
    ],
  );
  const shop = node('FRAME', { name: 'Shop', ax: 2000, ay: 0, width: 400, height: 300, pluginData: { psdSource: 'Shop_export' } }, [
    // Dữ liệu mẫu: không xuất sang Unity
    node('GROUP', { name: 'demo_list', ax: 2000, ay: 100, width: 100, height: 100 }, [
      node('RECTANGLE', { name: 'demo_row_bg', ax: 2000, ay: 100, width: 100, height: 100, fills: imageFill('h-demo') }),
    ]),
    node('RECTANGLE', { name: 'Demo Avatar', ax: 2300, ay: 100, width: 50, height: 50, fills: imageFill('h-demo') }),
    instance(iconComp, { name: 'gem', ax: 2010, ay: 10, width: ICON.width, height: ICON.height }),
    instance(gearComp, { name: 'gear', ax: 2100, ay: 10, width: 50, height: 50 }),
    instance(okBtnComp, { name: 'ok', ax: 2200, ay: 10, width: 50, height: 50 }),
    instance(okComp, { name: 'buy', ax: 2100, ay: 200, width: 150, height: 40 }), // khác tỉ lệ -> resize
  ]);
  return [home, shop];
}

test('exportUnity: prefab, sprite dùng chung, component = ảnh, constraints', async () => {
  const result = await exportUnity(screens(), { fileName: 'Test file', fileId: 'F1' });
  const data = JSON.parse(result.json);
  if (process.env.FIGMA_UNITY_OUT) writeFileSync(process.env.FIGMA_UNITY_OUT, result.json);

  assert.equal(data.format, 'figma-unity');
  assert.equal(result.fileName, 'Test_file.unity.json');
  // component không thành prefab: chỉ có prefab màn hình
  assert.deepEqual(
    data.prefabs.map((p) => p.path),
    ['Home', 'Shop'],
  );

  // id ổn định để Unity tìm lại asset dù đã bị chuyển thư mục
  assert.equal(data.fileId, 'F1');
  assert.deepEqual(
    data.prefabs.map((p) => p.key.replace(/_\d+:1$/, '_<id>')),
    ['screen_F1_<id>', 'screen_F1_psd:Shop_export'],
  );
  const sprites = new Map(data.sprites.map((s) => [s.key, s]));
  // Mọi sprite là ảnh export (PNG), không còn ảnh gốc / border 9-slice
  assert.ok(data.sprites.every((s) => s.key.startsWith('ras_') && !('border' in s)));
  // Sprite dùng chung: đường dẫn trong thư mục dùng chung (bỏ "Shared/"), nhóm theo tên / section
  const icon = spriteAt(data, 'icon.png');
  assert.deepEqual([icon.scope, icon.slot], ['shared', 'comp_k-icon']);
  assert.ok(spriteAt(data, 'icon_gear/icon_gear_01.png'));
  assert.ok(spriteAt(data, 'button/btn_ok.png'));
  // component nhiều layer: render cả component thành 1 sprite dùng chung, không tách ảnh con
  assert.ok(!data.sprites.some((s) => /shine/.test(s.path)));
  // ảnh thường giống hệt ảnh của component (export ra cùng bytes) -> 1 sprite, thuộc component
  assert.equal(byNameIn(data.prefabs[0], 'icon_flat').sprite, icon.key);
  const bg = spriteAt(data, 'Home/bg.png');
  assert.equal(bg.scope, 'screen');
  assert.match(bg.slot, /^screen_F1_\d+:1\/bg$/);
  assert.equal(data.sprites.length, new Set(data.sprites.map((s) => s.path.toLowerCase())).size);

  const home = data.prefabs[0];
  const byName = (prefab, name) => prefab.nodes.filter((n) => n.name === name);
  assert.equal(byName(home, '_PSD preview').length, 0, 'bỏ qua preview');
  assert.deepEqual(home.nodes[0].anchorMin, { x: 0, y: 0 });
  assert.deepEqual(home.nodes[0].anchorMax, { x: 1, y: 1 });
  assert.equal(home.nodes[0].mask, false, 'gốc màn hình không cần RectMask2D');

  const [icon1, icon2] = byName(home, 'icon');
  assert.equal(icon1.sprite, icon.key);
  assert.equal(icon2.sprite, icon.key);
  assert.equal(icon2.offsetMax.x - icon2.offsetMin.x, ICON.width * 2, 'instance x2 giữ kích thước của nó');
  assert.equal(icon2.color.a, 0.5, 'opacity của ảnh gộp vào màu');
  const row = byName(home, 'row')[0];
  assert.equal(home.nodes[icon1.parent], row);
  // con của group tính từ góc group: icon1 ở (0,0) trong group 300x80
  assert.deepEqual(icon1.offsetMax, { x: ICON.width, y: 0 });

  const btn = byName(home, 'btn')[0];
  assert.equal(btn.kind, 'image');
  const okSprite = sprites.get(btn.sprite);
  assert.match(okSprite.slot, /^comp_F1_\d+:1$/);
  assert.deepEqual([okSprite.path, okSprite.scope], ['Buttons/OK.png', 'shared']);
  assert.equal(btn.offsetMax.x - btn.offsetMin.x, 240, 'sprite kéo theo khung instance');
  assert.deepEqual(btn.scale, { x: 1, y: 1 });
  assert.ok(result.warnings.some((w) => /Component có text \(txt_label, Mua\)/.test(w.message)));

  assert.equal(data.textMode, 'tmp');
  const title = byName(home, 'txt_title')[0];
  assert.equal(title.kind, 'text');
  assert.equal(title.text.characters, 'Gold: 100');
  assert.equal(title.text.fontFamily, 'Roboto');
  assert.equal(title.text.alignH, 'CENTER');
  assert.equal(title.text.autoWidth, true);
  assert.deepEqual([title.text.outline, title.text.outlineWidth, title.text.outlinePosition], [true, 3, 'OUTSIDE']);
  assert.deepEqual([title.text.shadow, title.text.shadowOffset, title.text.shadowColor.a], [true, { x: 0, y: 4 }, 0.5]);
  assert.deepEqual(
    title.text.runs.map((r) => [r.start, r.end, r.fontStyle, r.color.b]),
    [
      [0, 6, 'Bold', 1],
      [6, 9, 'Black', 0],
    ],
  );
  const fancy = byName(home, 'txt_fancy')[0];
  assert.equal(fancy.kind, 'image', 'text gradient -> ảnh');
  assert.match(sprites.get(fancy.sprite).path, /^Home\/txt_fancy\.png$/);
  assert.ok(!result.warnings.some((w) => /txt_ → bỏ qua/.test(w.message)));

  const overlay = byName(home, 'overlay')[0];
  assert.deepEqual([overlay.anchorMin, overlay.anchorMax], [{ x: 0, y: 0 }, { x: 1, y: 1 }]);
  assert.deepEqual(overlay.color, { r: 0, g: 0, b: 0, a: 0.4 });

  const shop = data.prefabs[1];
  assert.equal(byName(shop, 'gem')[0].sprite, icon.key);
  const buy = byName(shop, 'buy')[0];
  assert.equal(buy.sprite, btn.sprite, 'component dùng ở 2 màn: 1 sprite');
  assert.equal(buy.offsetMax.x - buy.offsetMin.x, 150);

  assert.ok(result.warnings.some((w) => /gradient/.test(w.message)));
  // demo_*: không có node, không có sprite, có cảnh báo tổng hợp
  const allNodes = data.prefabs.flatMap((p) => p.nodes.map((n) => n.name));
  assert.ok(!allNodes.some((n) => /demo/i.test(n)), 'không xuất layer demo');
  assert.ok(!data.sprites.some((s) => /demo/i.test(s.path)), 'không xuất sprite demo');
  assert.ok(result.warnings.some((w) => /2 layer demo_ không xuất/.test(w.message)));
  assert.equal(result.textCount, 1);
});

test('exportUnity: chế độ Ảnh -> mọi text render thành sprite', async () => {
  const result = await exportUnity(screens(), { fileName: 'x', textMode: 'image' });
  const data = JSON.parse(result.json);
  assert.equal(data.textMode, 'image');
  const texts = data.prefabs.flatMap((p) => p.nodes).filter((n) => n.kind === 'text');
  assert.equal(texts.length, 0);
  assert.ok(result.warnings.some((w) => /2 text xuất dạng ảnh/.test(w.message)));
});

test('exportUnity: frame được chọn tên demo_* -> bỏ qua', async () => {
  const demoFrame = node('FRAME', { name: 'demo_screen', ax: 0, ay: 0, width: 10, height: 10 }, []);
  await assert.rejects(exportUnity([demoFrame], { fileName: 'x' }), /demo_/);
  const result = await exportUnity([demoFrame, ...screens()], { fileName: 'x' });
  assert.ok(result.warnings.some((w) => w.node === 'demo_screen' && /demo_/.test(w.message)));
  assert.ok(!JSON.parse(result.json).prefabs.some((p) => p.name === 'demo_screen'));
});

test('exportUnity: không chọn frame -> lỗi rõ ràng', async () => {
  await assert.rejects(exportUnity([node('RECTANGLE')], { fileName: 'x' }), /Hãy chọn/);
});

// ---------------------------------------------------------------- cấu trúc frame: Common / thư mục / prefab
const OK = pngSize(images.get('h-ok'));

function project() {
  const iconC = node('COMPONENT', { name: 'icon_gem', key: 'k-gem', width: ICON.width, height: ICON.height, fills: imageFill('h-icon') });
  const bigC = node('COMPONENT', { name: 'popup_frame', width: 200, height: 100, ax: 0, ay: 900 }, [
    node('RECTANGLE', { name: 'shine', ax: 0, ay: 900, width: 40, height: 40, fills: imageFill('h-shine') }),
  ]);
  const common = node('FRAME', { name: 'Common', ax: 0, ay: 0, width: 800, height: 600 }, [
    node('FRAME', { name: 'Btn', ax: 0, ay: 0, width: 400, height: 200 }, [
      node('RECTANGLE', { name: 'btn_red', ax: 0, ay: 0, width: OK.width, height: OK.height, fills: imageFill('h-ok') }),
    ]),
    node('FRAME', { name: '_Unsorted', ax: 0, ay: 300, width: 400, height: 200 }, [iconC]),
    bigC,
    textNode('ghi chú', [seg(0, 7)], { name: 'ghi chú' }),
  ]);
  const tab1 = node('FRAME', { name: 'Leaderboard_tab_1', ax: 2000, ay: 0, width: 400, height: 300 }, [
    node('RECTANGLE', { name: 'bg', ax: 2000, ay: 0, width: BG.width, height: BG.height, fills: imageFill('h-bg') }),
    // cùng tên với Common/Btn/btn_red (ảnh khác) -> dùng sprite Common
    node('RECTANGLE', { name: 'btn_red copy', ax: 2010, ay: 10, width: OK.width * 2, height: OK.height * 2, fills: imageFill('h-shine') }),
    node('RECTANGLE', { name: 'btn_red', ax: 2010, ay: 200, width: OK.width * 3, height: OK.height, fills: imageFill('h-ok') }), // lệch tỉ lệ
    instance(iconC, { name: 'gem', ax: 2100, ay: 10, width: ICON.width, height: ICON.height }),
    textNode('100', [seg(0, 3)], { name: 'txt_score', ax: 2100, ay: 100, width: 50, height: 30 }),
    textNode('BẢNG XẾP HẠNG', [seg(0, 13)], { name: 'Title', ax: 2100, ay: 150, width: 200, height: 30 }),
  ]);
  const tab2 = node('FRAME', { name: 'Leaderboard_tab_2', ax: 2500, ay: 0, width: 400, height: 300 }, [
    node('FRAME', { name: 'content', ax: 2500, ay: 0, width: 400, height: 300 }, [
      node('RECTANGLE', { name: 'row', ax: 2500, ay: 0, width: 100, height: 20, fills: solid(1, 1, 1) }),
    ]),
  ]);
  const leaderboard = node('FRAME', { name: 'Leaderboard', ax: 2000, ay: 0, width: 1000, height: 300 }, [
    tab1,
    tab2,
    node('FRAME', { name: 'demo_tab', ax: 3000, ay: 0, width: 10, height: 10 }, []),
  ]);
  const home = node('FRAME', { name: 'Home', ax: 4000, ay: 0, width: 400, height: 300 }, [
    node('RECTANGLE', { name: 'bg', ax: 4000, ay: 0, width: BG.width, height: BG.height, fills: imageFill('h-bg') }),
    node('FRAME', { name: 'content', ax: 4000, ay: 0, width: 400, height: 300 }, []),
  ]);
  const page = { type: 'PAGE', name: 'UI', children: [common, leaderboard, home] };
  page.children.forEach((c) => (c.parent = page));
  return { common, leaderboard, tab1, tab2, home, iconC };
}

test('cấu trúc: frame thư mục -> mỗi frame con 1 prefab; layer cùng tên Common dùng sprite Common; xuất mọi text', async () => {
  const p = project();
  const result = await exportUnity([p.leaderboard], { fileName: 'x', fileId: 'F', commonFrames: [p.common] });
  const data = JSON.parse(result.json);
  if (process.env.FIGMA_UNITY_OUT_TREE) writeFileSync(process.env.FIGMA_UNITY_OUT_TREE, result.json);
  assert.deepEqual(data.prefabs.map((x) => x.path), ['Leaderboard/Leaderboard_tab_1', 'Leaderboard/Leaderboard_tab_2']);
  const sprites = new Map(data.sprites.map((s) => [s.key, s]));
  const tab1 = data.prefabs[0];

  const [copy, wide] = [byNameIn(tab1, 'btn_red copy'), tab1.nodes.find((n) => n.name === 'btn_red')];
  const red = spriteAt(data, 'Btn/btn_red.png');
  assert.equal(copy.sprite, red.key, 'dùng ảnh Common, không phải ảnh của layer');
  assert.equal(wide.sprite, red.key);
  assert.deepEqual([red.scope, red.slot], ['shared', 'common_F_btn_red']);
  assert.equal(copy.offsetMax.x - copy.offsetMin.x, OK.width * 2, 'giữ kích thước của layer');
  assert.ok(!data.sprites.some((s) => /btn_red copy/.test(s.path)), 'không xuất ảnh riêng cho layer trùng tên Common');
  assert.equal(result.commonUses, 2);
  assert.equal(result.warnings.filter((w) => /Khác tỉ lệ với Common\/Btn\/btn_red/.test(w.message)).length, 1);

  // instance của component nằm trong Common/_Unsorted -> thư mục theo cây Common
  const gem = spriteAt(data, '_Unsorted/icon_gem.png');
  assert.equal(byNameIn(tab1, 'gem').sprite, gem.key);
  assert.equal(gem.slot, 'comp_k-gem');
  // ảnh riêng của màn: thư mục <thư mục>/<prefab>
  assert.equal(spriteAt(data, 'Leaderboard/Leaderboard_tab_1/bg.png').scope, 'screen');

  assert.equal(byNameIn(tab1, 'txt_score').kind, 'text');
  assert.equal(byNameIn(tab1, 'Title').kind, 'text', 'luật txt_ đang tắt: text khác vẫn xuất');
  // frame lồng bên trong prefab = GameObject
  assert.equal(byNameIn(data.prefabs[1], 'content').kind, 'container');
  assert.ok(!data.prefabs.some((x) => /demo_tab/.test(x.path)));
});

test('cấu trúc: chọn layer bên trong -> prefab chứa nó; frame có nội dung = 1 prefab', async () => {
  const p = project();
  const inner = p.tab2.children[0].children[0];
  let data = JSON.parse((await exportUnity([inner], { fileName: 'x', commonFrames: [p.common] })).json);
  assert.deepEqual(data.prefabs.map((x) => x.path), ['Leaderboard/Leaderboard_tab_2']);

  data = JSON.parse((await exportUnity([p.home], { fileName: 'x', commonFrames: [p.common] })).json);
  assert.deepEqual(data.prefabs.map((x) => x.path), ['Home']);
  assert.equal(byNameIn(data.prefabs[0], 'content').kind, 'container');
  assert.ok(spriteAt(data, 'Home/bg.png'));
});

test('cấu trúc: chọn Common / thư mục con -> chỉ sprite dùng chung (component nhiều layer cũng là ảnh)', async () => {
  const p = project();
  let result = await exportUnity([p.common.children[0]], { fileName: 'x', fileId: 'F' }); // Common/Btn
  let data = JSON.parse(result.json);
  if (process.env.FIGMA_UNITY_OUT_COMMON) writeFileSync(process.env.FIGMA_UNITY_OUT_COMMON, result.json);
  assert.equal(data.prefabs.length, 0);
  assert.deepEqual(data.sprites.map((s) => [s.path, s.scope]), [['Btn/btn_red.png', 'shared']]);
  assert.equal(result.commonCount, 1);

  result = await exportUnity([p.common], { fileName: 'x', fileId: 'F' });
  data = JSON.parse(result.json);
  assert.deepEqual(data.sprites.map((s) => s.path).sort(), ['Btn/btn_red.png', '_Unsorted/icon_gem.png', 'popup_frame.png']);
  assert.equal(data.prefabs.length, 0);
  assert.equal(result.commonCount, 3);
});

test('cấu trúc: tên trùng trong Common -> cảnh báo, dùng ảnh đầu tiên', async () => {
  const p = project();
  p.common.children[1].children.push(
    Object.assign(node('RECTANGLE', { name: 'btn_red', width: 10, height: 10, fills: imageFill('h-gear') }), { parent: p.common.children[1] }),
  );
  const result = await exportUnity([p.tab1], { fileName: 'x', commonFrames: [p.common] });
  assert.ok(result.warnings.some((w) => /Nhiều ảnh tên "btn_red" \(Btn\/btn_red, _Unsorted\/btn_red\)/.test(w.message)));
  const data = JSON.parse(result.json);
  assert.equal(byNameIn(data.prefabs[0], 'btn_red copy').sprite, spriteAt(data, 'Btn/btn_red.png').key);
});

test('txtOnly (đang tắt mặc định): bật thì chỉ xuất text tên txt_*', async () => {
  const p = project();
  const result = await exportUnity([p.tab1], { fileName: 'x', commonFrames: [p.common], txtOnly: true });
  const tab1 = JSON.parse(result.json).prefabs[0];
  assert.equal(byNameIn(tab1, 'txt_score').kind, 'text');
  assert.equal(byNameIn(tab1, 'Title'), undefined);
  assert.ok(result.warnings.some((w) => /1 text không có tên txt_ → bỏ qua \(vd "Title"\)/.test(w.message)));
});

// ---------------------------------------------------------------- nhiều dự án trên 1 page: Dự án > Tính năng > Phần
function projects() {
  const mk = (name, btnHash, ax, marked) => {
    const common = node('FRAME', { name: 'Common', ax, ay: 0, width: 400, height: 200 }, [
      node('FRAME', { name: 'Btn', ax, ay: 0, width: 300, height: 100 }, [
        node('RECTANGLE', { name: 'btn_red', ax, ay: 0, width: OK.width, height: OK.height, fills: imageFill(btnHash) }),
      ]),
    ]);
    const tab1 = node('FRAME', { name: 'Leaderboard_tab_1', ax: ax + 500, ay: 0, width: 400, height: 300, pluginData: { psdSource: `${name}_Leaderboard_tab_1_export` } }, [
      node('RECTANGLE', { name: 'btn_red copy', ax: ax + 510, ay: 10, width: OK.width, height: OK.height, fills: imageFill('h-shine') }),
    ]);
    // frame dựng từ PSD chỉ chứa frame: vẫn là prefab (không bị coi là thư mục)
    const tab2 = node('FRAME', { name: 'Leaderboard_tab_2', ax: ax + 1000, ay: 0, width: 400, height: 300, pluginData: { psdSource: `${name}_Leaderboard_tab_2` } }, [
      node('FRAME', { name: 'content', ax: ax + 1000, ay: 0, width: 400, height: 300 }, []),
    ]);
    const lb = node('FRAME', { name: 'Leaderboard', ax: ax + 500, ay: 0, width: 1000, height: 400, pluginData: marked ? { role: 'folder' } : {} }, [tab1, tab2]);
    const proj = node('FRAME', { name, ax, ay: 0, width: 2000, height: 600, pluginData: marked ? { role: 'project' } : {} }, [common, lb]);
    return { proj, common, lb, tab1, tab2 };
  };
  // Warrior: plugin đã đánh dấu role; Kingdom: tạo tay, nhận ra nhờ có frame Common bên trong
  const w = mk('Warrior', 'h-ok', 0, true);
  const k = mk('Kingdom', 'h-gear', 10000, false);
  // Common chung cả page (kiểu cũ): không áp cho dự án
  const pageCommon = node('FRAME', { name: 'Common', ax: 0, ay: 5000, width: 400, height: 200 }, [
    node('RECTANGLE', { name: 'btn_red', ax: 0, ay: 5000, width: OK.width, height: OK.height, fills: imageFill('h-bg') }),
  ]);
  const page = { type: 'PAGE', name: 'UI', children: [w.proj, k.proj, pageCommon] };
  page.children.forEach((c) => (c.parent = page));
  return { w, k, pageCommon, commonFrames: [w.common, k.common, pageCommon] };
}

test('nhiều dự án: prefab <Tính năng>/<Tính năng>_<phần>, ảnh Common tra trong đúng dự án', async () => {
  const p = projects();
  const { units } = resolveUnits([p.w.lb]);
  assert.deepEqual(units.map((u) => [u.kind, u.folder, u.project && u.project.name]), [
    ['screen', 'Leaderboard', 'Warrior'],
    ['screen', 'Leaderboard', 'Warrior'],
  ]);

  let result = await exportUnity([p.w.lb], { fileName: 'x', fileId: 'F', commonFrames: p.commonFrames });
  let data = JSON.parse(result.json);
  assert.deepEqual(data.prefabs.map((x) => x.path), ['Leaderboard/Leaderboard_tab_1', 'Leaderboard/Leaderboard_tab_2']);
  const wSprite = spriteAt(data, 'Btn/btn_red.png');
  assert.equal(byNameIn(data.prefabs[0], 'btn_red copy').sprite, wSprite.key);
  assert.deepEqual([wSprite.scope, wSprite.slot], ['shared', `common_F_${p.w.proj.id}_btn_red`]);
  assert.equal(byNameIn(data.prefabs[1], 'content').kind, 'container');

  // Kingdom: cùng tên btn_red nhưng ảnh của Common Kingdom, slot khác
  result = await exportUnity([p.k.tab1.children[0]], { fileName: 'x', fileId: 'F', commonFrames: p.commonFrames });
  data = JSON.parse(result.json);
  assert.deepEqual(data.prefabs.map((x) => x.path), ['Leaderboard/Leaderboard_tab_1']);
  const kSprite = spriteAt(data, 'Btn/btn_red.png');
  assert.equal(byNameIn(data.prefabs[0], 'btn_red copy').sprite, kSprite.key);
  assert.equal(kSprite.slot, `common_F_${p.k.proj.id}_btn_red`);
  assert.notEqual(kSprite.key, wSprite.key, 'ảnh Common của Kingdom, không phải của Warrior');
  assert.equal(data.sprites.length, 1, 'không dùng Common chung của page');
});

test('nhiều dự án: chọn frame dự án -> Common của dự án + mọi prefab; chọn 2 dự án -> cảnh báo', async () => {
  const p = projects();
  let result = await exportUnity([p.w.proj], { fileName: 'x', fileId: 'F', commonFrames: p.commonFrames });
  let data = JSON.parse(result.json);
  assert.equal(result.commonCount, 1);
  assert.deepEqual(data.prefabs.map((x) => x.path), ['Leaderboard/Leaderboard_tab_1', 'Leaderboard/Leaderboard_tab_2']);
  assert.deepEqual(data.sprites.map((s) => [s.path, s.scope]), [['Btn/btn_red.png', 'shared']]);
  assert.ok(!result.warnings.some((w) => /dự án cùng lúc/.test(w.message)));

  result = await exportUnity([p.w.proj, p.k.proj], { fileName: 'x', fileId: 'F', commonFrames: p.commonFrames });
  assert.ok(result.warnings.some((w) => /2 dự án cùng lúc \(Warrior, Kingdom\)/.test(w.message)));
});

test('component -> sprite = ảnh export của component; instance có override -> ảnh riêng; chọn thẳng component -> chỉ sprite', async () => {
  const wrapped = node('COMPONENT', { name: 'icon_star', key: 'k-star', ax: 9000, ay: 0, width: ICON.width, height: ICON.height }, [
    node('RECTANGLE', { name: 'icon_star', ax: 9000, ay: 0, width: ICON.width, height: ICON.height, fills: imageFill('h-icon') }),
  ]);
  const label = node('COMPONENT', { name: 'tag', key: 'k-tag', ax: 9500, ay: 0, width: 100, height: 30 }, [
    textNode('NEW', [seg(0, 3)], { name: 'txt_tag', ax: 9500, ay: 0, width: 100, height: 30 }),
  ]);
  const screen = node('FRAME', { name: 'Event', ax: 0, ay: 0, width: 400, height: 300 }, [
    instance(wrapped, { name: 'star', ax: 10, ay: 10, width: ICON.width * 2, height: ICON.height * 2 }),
    instance(label, { name: 'tag_hot', ax: 10, ay: 200, width: 100, height: 30, overrides: [{ id: 'I1;2', overriddenFields: ['characters'] }] }),
  ]);
  const result = await exportUnity([screen], { fileName: 'x', fileId: 'F' });
  const data = JSON.parse(result.json);
  assert.deepEqual(data.prefabs.map((p) => p.path), ['Event']);
  const sprites = new Map(data.sprites.map((s) => [s.key, s]));
  const star = byNameIn(data.prefabs[0], 'star');
  assert.deepEqual([sprites.get(star.sprite).path, sprites.get(star.sprite).slot], ['icon_star.png', 'comp_k-star']);
  assert.equal(star.offsetMax.x - star.offsetMin.x, ICON.width * 2, 'instance giữ kích thước của nó');
  const tag = byNameIn(data.prefabs[0], 'tag_hot');
  assert.equal(tag.kind, 'image');
  assert.deepEqual([sprites.get(tag.sprite).scope, sprites.get(tag.sprite).path], ['screen', 'Event/tag_hot.png']);
  assert.ok(result.warnings.some((w) => /override/.test(w.message)));

  // Chọn thẳng component -> chỉ sprite dùng chung, không có prefab
  const only = JSON.parse((await exportUnity([label], { fileName: 'x', fileId: 'F' })).json);
  assert.deepEqual([only.prefabs.length, only.sprites.map((s) => [s.path, s.scope, s.slot])], [0, [['tag.png', 'shared', 'comp_k-tag']]]);
});

test('kéo giãn instance (layer con đổi theo constraints) vẫn dùng chung sprite; cùng cỡ mà dời layer con -> ảnh riêng', async () => {
  const C = (horizontal, vertical) => ({ horizontal, vertical });
  const X = 12000;
  let exportSettings = null;
  const panel = node('COMPONENT', { name: 'panel_frame', key: 'k-panel', ax: X, ay: 0, width: 90, height: 50 }, [
    node('RECTANGLE', { name: 'bg', ax: X, ay: 0, width: 90, height: 50, fills: solid(1, 1, 1), constraints: C('STRETCH', 'STRETCH') }),
    node('RECTANGLE', { name: 'corner', ax: X, ay: 0, width: 10, height: 10, fills: imageFill('h-icon') }),
  ]);
  panel.exportAsync = async (settings) => {
    exportSettings = settings;
    return fakeExport(panel);
  };
  const screen = node('FRAME', { name: 'Popup', ax: 0, ay: 0, width: 700, height: 400 }, [
    instance(panel, { name: 'panel_big', ax: 10, ay: 10, width: 300, height: 200, overrides: [{ id: 'I9;1', overriddenFields: ['width', 'height'] }] }),
    instance(panel, { name: 'panel_small', ax: 10, ay: 250, width: 90, height: 50 }),
    instance(panel, { name: 'panel_moved', ax: 320, ay: 250, width: 90, height: 50, overrides: [{ id: 'I9;2', overriddenFields: ['x', 'y'] }] }),
    instance(panel, { name: 'panel_edit', ax: 320, ay: 10, width: 300, height: 200, overrides: [{ id: 'I9;2', overriddenFields: ['fills'] }] }),
  ]);
  const result = await exportUnity([screen], { fileName: 'x', fileId: 'F' });
  const prefab = JSON.parse(result.json).prefabs[0];
  const sprites = new Map(JSON.parse(result.json).sprites.map((s) => [s.key, s]));

  const big = byNameIn(prefab, 'panel_big');
  assert.equal(big.sprite, byNameIn(prefab, 'panel_small').sprite, 'kéo giãn vẫn dùng chung 1 sprite');
  assert.deepEqual([sprites.get(big.sprite).path, sprites.get(big.sprite).slot], ['panel_frame.png', 'comp_k-panel']);
  assert.equal(big.offsetMax.x - big.offsetMin.x, 300);
  assert.deepEqual(exportSettings, { format: 'PNG' }, 'export đủ vùng render (không cắt theo khung)');
  assert.ok(!result.warnings.some((w) => /panel_big/.test(w.node)), 'không cảnh báo override khi chỉ kéo giãn');
  assert.equal(sprites.get(byNameIn(prefab, 'panel_moved').sprite).path, 'Popup/panel_moved.png', 'cùng cỡ mà dời layer con: sửa tay');
  assert.equal(sprites.get(byNameIn(prefab, 'panel_edit').sprite).path, 'Popup/panel_edit.png');
});

test('kích thước theo ảnh export: component tràn ra ngoài khung, instance giữ kích thước của nó (đo bằng export)', async () => {
  const X = 20000;
  const exported = []; // layer không được export (đo bằng cách khác)
  const noExport = async function () {
    exported.push(this.name);
    throw new Error('không được export layer này');
  };
  // Popup khung 100×80: tiêu đề lòi lên 20, nút X lòi sang phải 20, bóng lệch trái 10 -> ảnh export 130×110.
  // Vùng render Figma báo hụt (120×100, cùng tâm): kích thước phải theo file PNG.
  const popup = node(
    'COMPONENT',
    { name: 'popup_failed', key: 'k-popup', ax: X, ay: 0, width: 100, height: 80, exportAsync: async () => solidPng(130, 110, [9, 9, 9, 255]) },
    [
      node('RECTANGLE', { name: 'bg', ax: X, ay: 0, width: 100, height: 80, fills: solid(1, 1, 0.8) }),
      node('RECTANGLE', { name: 'title', ax: X + 10, ay: -20, width: 80, height: 30, fills: imageFill('h-icon') }),
      node('RECTANGLE', { name: 'btn_close', ax: X + 90, ay: -10, width: 30, height: 30, fills: imageFill('h-ok') }),
    ],
  );
  popup.absoluteRenderBounds = { x: X - 5, y: -15, width: 120, height: 100 };
  // Cùng cỡ component: dùng luôn kích thước ảnh của component, không export lại
  const same = instance(popup, { name: 'popup', ax: 100, ay: 100, width: 100, height: 80, exportAsync: noExport });
  same.absoluteRenderBounds = { x: 95, y: 85, width: 120, height: 100 };
  // Kéo giãn (bóng không giãn theo): Figma export instance ra 230×190
  const big = instance(popup, { name: 'popup_big', ax: 300, ay: 100, width: 200, height: 160, exportAsync: async () => solidPng(230, 190, [9, 9, 9, 255]) });
  big.absoluteRenderBounds = { x: 285, y: 85, width: 230, height: 190 };
  // Xoay 90°: export ra khung bao đã xoay, không đo được -> khung instance nới theo phần tràn của component
  const turned = instance(popup, { name: 'popup_turned', width: 100, height: 80, exportAsync: noExport });
  turned.absoluteTransform = [
    [0, 1, 610],
    [-1, 0, 190],
  ];
  // Bóng riêng của instance (không có trong sprite dùng chung): không đo kèm bóng, có cảnh báo
  const shadow = { type: 'DROP_SHADOW', visible: true, color: { r: 0, g: 0, b: 0, a: 0.5 }, offset: { x: 0, y: 4 }, radius: 8 };
  const fx = instance(popup, { name: 'popup_fx', ax: 100, ay: 300, width: 100, height: 80, effects: [shadow], exportAsync: noExport });
  // Layer render thành ảnh (vector có bóng): ảnh export 70×70, vùng render báo 60×60 cùng tâm
  const glow = node('VECTOR', { name: 'glow', ax: 600, ay: 300, width: 50, height: 50, exportAsync: async () => solidPng(70, 70, [1, 1, 1, 255]) });
  glow.absoluteRenderBounds = { x: 595, y: 295, width: 60, height: 60 };
  // Ảnh thường cũng là ảnh export; ảnh ẩn không export được -> ảnh gốc
  const photo = node('RECTANGLE', { name: 'photo', ax: 400, ay: 400, width: ICON.width, height: ICON.height, fills: imageFill('h-icon') });
  const hidden = node('RECTANGLE', { name: 'photo_hidden', ax: 400, ay: 500, width: BG.width, height: BG.height, visible: false, fills: imageFill('h-bg'), exportAsync: noExport });
  const screen = node('FRAME', { name: 'Game', ax: 0, ay: 0, width: 800, height: 700 }, [same, big, turned, fx, glow, photo, hidden]);

  const result = await exportUnity([screen], { fileName: 'x', fileId: 'F' });
  const data = JSON.parse(result.json);
  const prefab = data.prefabs[0];
  const rect = (name) => {
    const n = byNameIn(prefab, name);
    return [n.offsetMin, n.offsetMax];
  };
  const popupSprite = spriteAt(data, 'popup_failed.png');
  for (const name of ['popup', 'popup_big', 'popup_turned', 'popup_fx']) assert.equal(byNameIn(prefab, name).sprite, popupSprite.key, name);
  // Neo trên-trái: offsetMin = (trái, -dưới), offsetMax = (phải, -trên)
  assert.deepEqual(rect('popup'), [{ x: 90, y: -190 }, { x: 220, y: -80 }], 'đúng ảnh export 130×110, lệch trái 10, trên 20');
  assert.deepEqual(rect('popup_big'), [{ x: 285, y: -275 }, { x: 515, y: -85 }], 'đúng ảnh export của instance 230×190');
  assert.deepEqual(rect('popup_turned'), [{ x: 580, y: -190 }, { x: 710, y: -80 }]);
  assert.equal(byNameIn(prefab, 'popup_turned').rotation, 90);
  assert.deepEqual(rect('popup_fx'), [{ x: 90, y: -390 }, { x: 220, y: -280 }]);
  assert.ok(result.warnings.some((w) => /popup_fx/.test(w.node) && /Effect \/ stroke riêng/.test(w.message)));
  assert.ok(!result.warnings.some((w) => /popup_big|popup_turned/.test(w.node)));
  assert.deepEqual(rect('glow'), [{ x: 590, y: -360 }, { x: 660, y: -290 }], 'ảnh render: khung = đúng file PNG 70×70');

  const photoSprite = data.sprites.find((s) => s.key === byNameIn(prefab, 'photo').sprite);
  assert.deepEqual([photoSprite.path, photoSprite.key.startsWith('ras_')], ['Game/photo.png', true]);
  const hiddenSprite = data.sprites.find((s) => s.key === byNameIn(prefab, 'photo_hidden').sprite);
  assert.deepEqual([hiddenSprite.path, hiddenSprite.key], ['Game/photo_hidden.png', 'img_h-bg']);
  assert.equal(byNameIn(prefab, 'photo_hidden').active, false);
  assert.deepEqual(exported, [], 'instance cùng cỡ dùng lại kích thước ảnh component; layer xoay / có bóng riêng / ẩn không export');
});
