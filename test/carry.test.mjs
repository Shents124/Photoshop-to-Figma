import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layerKeys, carryConstraints } from '../src/code/carry.js';

const C = (horizontal = 'MIN', vertical = 'MIN') => ({ horizontal, vertical });
const n = (type, name, props = {}, children) => {
  const node = { type, name, ...props };
  if (type !== 'GROUP' && !('constraints' in props)) node.constraints = C();
  if (children) node.children = children;
  return node;
};

test('layerKeys: đường dẫn tên, trùng tên cùng cấp -> #2, không đi vào instance', () => {
  const root = n('FRAME', 'Shop_main', {}, [
    n('RECTANGLE', 'bg'),
    n('GROUP', 'panel', {}, [n('RECTANGLE', 'item'), n('RECTANGLE', 'item'), n('TEXT', 'txt_title')]),
    n('INSTANCE', 'btn_close', {}, [n('RECTANGLE', 'inner')]),
  ]);
  assert.deepEqual([...layerKeys(root).keys()], ['bg', 'panel', 'panel/item', 'panel/item#2', 'panel/txt_title', 'btn_close']);
});

test('carryConstraints: chép constraints theo đường dẫn tên, báo layer chỉ có ở frame cũ', () => {
  const old = n('FRAME', 'Shop_main', {}, [
    n('RECTANGLE', 'bg', { constraints: C('STRETCH', 'STRETCH') }),
    n('GROUP', 'panel', {}, [n('RECTANGLE', 'item'), n('RECTANGLE', 'item', { constraints: C('MAX', 'MIN') })]),
    n('INSTANCE', 'btn_close', { constraints: C('MAX', 'MIN') }),
    n('GROUP', 'old_group', {}, [n('RECTANGLE', 'x')]),
    n('RECTANGLE', 'added_in_figma', { constraints: C('CENTER', 'CENTER') }),
  ]);
  const fresh = n('FRAME', 'Shop_main', {}, [
    n('RECTANGLE', 'bg'),
    n('GROUP', 'panel', {}, [n('RECTANGLE', 'item'), n('RECTANGLE', 'item'), n('RECTANGLE', 'item')]),
    n('INSTANCE', 'btn_close'),
    n('TEXT', 'txt_new'),
  ]);
  const r = carryConstraints(old, fresh);
  assert.equal(r.carried, 3);
  assert.deepEqual(fresh.children[0].constraints, C('STRETCH', 'STRETCH'));
  assert.deepEqual(fresh.children[1].children.map((c) => c.constraints.horizontal), ['MIN', 'MAX', 'MIN']);
  assert.deepEqual(fresh.children[2].constraints, C('MAX', 'MIN'));
  assert.deepEqual(r.dropped, ['old_group', 'added_in_figma']); // con của group đã mất không liệt kê riêng
});
