import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as js from '../src/common/naming.js';

// Bản ExtendScript trong photoshop/export-for-figma.jsx (đoạn // <naming> ... // </naming>).
const jsxSource = readFileSync('photoshop/export-for-figma.jsx', 'utf8');
const block = jsxSource.slice(jsxSource.indexOf('// <naming>'), jsxSource.indexOf('// </naming>'));
const jsx = new Function(`${block}; return { snakeCase, snakePath, isDefaultName, isAutoTextName };`)();

const CASES = {
  'Btn Close': 'btn_close',
  btnClose: 'btn_close',
  BtnClose: 'btn_close',
  bgPopupReward: 'bg_popup_reward',
  HPBar: 'hp_bar',
  'PLAY NOW': 'play_now',
  'icon-gear 01': 'icon_gear_01',
  'Icon__Gear--01': 'icon_gear_01',
  'icon_gear copy 2': 'icon_gear',
  'btn copy copy': 'btn',
  'Nút đóng': 'nut_dong',
  'NútĐóng': 'nut_dong',
  'Phần thưởng mỗi ngày': 'phan_thuong_moi_ngay',
  'ĐIỂM DANH': 'diem_danh',
  'Avatars / Avatar_0': 'avatars/avatar_0',
  '  _bg_  ': 'bg',
  btn_close: 'btn_close',
  '★': '',
  'Layer 12 copy': 'layer_12',
};

test('snake_case: đổi tên layer', () => {
  for (const [input, expected] of Object.entries(CASES)) assert.equal(js.snakePath(input), expected, input);
  assert.equal(js.isSnakeCase('btn_close'), true);
  assert.equal(js.isSnakeCase('icons/btn_close_2'), true);
  assert.equal(js.isSnakeCase('Btn_close'), false);
  assert.equal(js.isSnakeCase('btn__close'), false);
});

test('tên mặc định của Photoshop -> cần đặt lại', () => {
  for (const n of ['Layer 1', 'Layer 0', 'Group 12', 'Shape 3 copy 2', 'Rectangle 1', 'Rounded Rectangle 4', 'Ellipse 2',
    'Vector Smart Object', 'Vector Smart Object copy', 'Color Fill 1', 'Lớp 3', 'Nhóm 2']) {
    assert.equal(js.isDefaultName(n), true, n);
  }
  for (const n of ['layer_bg', 'group_reward', 'Shape', 'btn_close', 'line_separator', 'Background']) {
    assert.equal(js.isDefaultName(n), false, n);
  }
});

test('layer demo_* (không xuất Unity)', () => {
  for (const n of ['demo', 'demo_avatar', 'Demo Avatar', 'DEMO_list', 'demoList', 'group/demo_item']) assert.equal(js.isDemoName(n), true, n);
  for (const n of ['demon_icon', 'btn_demo', 'demonstration', 'demo/item', '']) assert.equal(js.isDemoName(n), false, n);
});

test('frame Common / text txt_*', () => {
  for (const n of ['Common', 'common', 'COMMON', ' Common ']) assert.equal(js.isCommonName(n), true, n);
  for (const n of ['Commons', 'common_btn', 'Uncommon', '']) assert.equal(js.isCommonName(n), false, n);
  for (const n of ['txt_score', 'txt', 'Txt Score', 'TXT_GOLD', 'txtGold', 'group/txt_name']) assert.equal(js.isTxtName(n), true, n);
  for (const n of ['text_score', 'score', 'txtx', 'my_txt', '']) assert.equal(js.isTxtName(n), false, n);
});

test('text layer lấy nội dung chữ làm tên', () => {
  assert.equal(js.isAutoTextName('PLAY', 'PLAY'), true);
  assert.equal(js.isAutoTextName('Gold: 100', 'Gold:\r100'.replace('\r', ' ')), true);
  assert.equal(js.isAutoTextName('txt_play', 'PLAY'), false);
  const long = 'Nhận thưởng đăng nhập mỗi ngày để nhận quà';
  assert.equal(js.isAutoTextName(long.slice(0, 32), long), true); // Photoshop cắt tên dài
});

test('bản ExtendScript (JSX) cho cùng kết quả với bản JS', () => {
  const names = [...Object.keys(CASES), 'Layer 1', 'Group 2 copy', 'Lớp 3', 'Vector Smart Object', 'Ầ Ẫ ỹ Ỹ đ Đ', 'aBC', 'ABCdef'];
  for (const n of names) {
    assert.equal(jsx.snakePath(n), js.snakePath(n), `snakePath(${n})`);
    assert.equal(jsx.snakeCase(n), js.snakeCase(n), `snakeCase(${n})`);
    assert.equal(jsx.isDefaultName(n), js.isDefaultName(n), `isDefaultName(${n})`);
  }
  for (const [n, t] of [['PLAY', 'PLAY'], ['a', 'b'], ['Gold: 100', 'Gold:\n100']]) {
    assert.equal(jsx.isAutoTextName(n, t), js.isAutoTextName(n, t));
  }
});

test('tên file PSD {dự án}_{tính năng}_{phần}: tách ở 2 dấu _ đầu, tự bỏ đuôi _export', () => {
  assert.deepEqual(js.parsePsdName('Warrior_Leaderboard_tab_1_export'), {
    project: 'Warrior',
    feature: 'Leaderboard',
    part: 'tab_1',
    base: 'Warrior_Leaderboard_tab_1',
    screen: 'Leaderboard_tab_1',
  });
  assert.equal(js.parsePsdName('Warrior_Shop_main').screen, 'Shop_main');
  assert.equal(js.parsePsdName('Warrior_Shop_main_EXPORT').part, 'main');
  for (const n of ['Leaderboard_tab', 'Shop_export', 'Warrior__tab', '_Shop_main', 'Warrior_Shop_', 'Shop', '']) {
    assert.equal(js.parsePsdName(n), null, n);
  }
  assert.equal(js.stripExportSuffix('Shop_main_export'), 'Shop_main');
  assert.equal(js.stripExportSuffix('Shop_main'), 'Shop_main');
  assert.equal(js.stripExportSuffix('Exporter'), 'Exporter');
});
