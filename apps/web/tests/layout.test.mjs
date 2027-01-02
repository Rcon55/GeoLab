import test from 'node:test';
import assert from 'node:assert/strict';
import {activateTab,addBeside,addTab,areasOf,emptyLayout,flatten,joinTab,keepTabs,neighbour,removeTab,restoreTab,sameAreas,splitTab,tabsOf} from '../src/workspace/layout.ts';

const build=(...tabs)=>tabs.reduce((layout,tab)=>addTab(layout,tab),emptyLayout);
const areas=layout=>areasOf(layout.tree).map(area=>area.tabs.join(''));

test('a tab joins the active area and comes forward',()=>{
  const two=splitTab(build('a','b','c'),'c','right');
  assert.deepEqual(areas(two),['ab','c']);
  assert.deepEqual(areas(addTab(two,'d')),['ab','cd']);
  const beside=addTab(two,'d','a');
  assert.deepEqual([areas(beside),beside.active],[['abd','c'],'d']);
  assert.equal(activateTab(two,'c'),two);
  assert.equal(addTab(two,'a').active,'a');
});

test('a tab stands on the right of another one',()=>{
  const two=addBeside(build('a','b'),'c','a');
  assert.deepEqual([areas(two),two.active],[['ab','c'],'c']);
  assert.deepEqual(areas(addBeside(two,'d','b')),['ab','cd']);
  // The page that the chart was made from stays in front.
  assert.deepEqual([areasOf(two.tree)[0].active,two.active],['a','c']);
});

test('the layout holds four areas at most and no empty ones',()=>{
  let layout=splitTab(build('a','b','c','d','e'),'b','right');
  layout=splitTab(layout,'c','below');layout=splitTab(layout,'d','right');
  assert.deepEqual(areas(layout),['ae','d','c','b']);
  assert.equal(splitTab(layout,'e','right'),layout);
  // A tab that has an area of its own has nothing to split.
  assert.equal(splitTab(layout,'b','below'),layout);
  assert.deepEqual(areas(removeTab(layout,'d')),['ae','c','b']);
  assert.deepEqual(removeTab(build('a'),'a'),{tree:{tabs:[]},active:undefined});
  assert.deepEqual(tabsOf(keepTabs(layout,tab=>tab==='b')),['b']);
});

test('nested rows are joined and shares add up to one',()=>{
  const layout=splitTab(splitTab(build('a','b','c'),'b','right'),'c','right');
  assert.equal(layout.tree.direction,'row');
  assert.deepEqual(layout.tree.parts.map(part=>part.size),[.25,.25,.5]);
  assert.deepEqual(removeTab(layout,'c').tree.parts.map(part=>part.size),[.333,.667]);
});

test('a neighbour is found across nested areas',()=>{
  const layout=splitTab(splitTab(build('a','b','c'),'c','right'),'b','below');
  assert.deepEqual(areas(layout),['a','b','c']);
  assert.deepEqual(neighbour(layout,'b','right').tabs,['c']);
  assert.deepEqual(neighbour(layout,'a','below').tabs,['b']);
  assert.equal(neighbour(layout,'c','right'),undefined);
  assert.deepEqual(areas(joinTab(layout,'b','c')),['a','cb']);
});

test('closing the tab in front shows its neighbour',()=>{
  const layout=activateTab(build('a','b','c'),'b');
  assert.equal(removeTab(layout,'b').active,'c');
  assert.equal(removeTab(layout,'a').active,'b');
});

test('undo returns the exact place, or the former area when tabs have moved',()=>{
  const before=splitTab(splitTab(build('a','b','c'),'c','right'),'b','below'),now=removeTab(before,'b');
  assert.equal(restoreTab(now,before,'b'),before);
  const moved=addTab(now,'d');
  assert.equal(tabsOf(restoreTab(moved,before,'b')).length,4);
  assert.equal(sameAreas(before,activateTab(before,'a')),true);
  const behind=activateTab(before,'a');
  assert.equal(restoreTab(removeTab(behind,'b'),behind,'b').active,'a');
});

test('a narrow window shows every tab in one area',()=>{
  const layout=splitTab(build('a','b'),'b','right');
  assert.deepEqual(flatten(layout),{tree:{tabs:['a','b'],active:'b'},active:'b'});
});
