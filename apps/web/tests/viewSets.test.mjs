import test from 'node:test';
import assert from 'node:assert/strict';
import {addedSeries,attach,checkSubset,setOwn,detach,dropCategory,dropOwn,dropSource,dropSubset,isDetached,nextColor,noViews,panelSeries,restoreOwn,seriesColors,toggleCategory,toggleSubset,viewOf} from '../src/workspace/viewSets.ts';

const screen={screen:'wells'},chart={screen:'wells',panel:'1'},other={screen:'wells',panel:'2'};
const subsets=[{id:'a',sourceId:'wells'},{id:'b',sourceId:'wells'},{id:'c',sourceId:'core'}];
const names=(views,target)=>panelSeries(views,target,'wells',subsets).map(item=>item.id);

test('every tab follows the checkboxes of the screen',()=>{
  assert.deepEqual(names(noViews,chart),['all']);
  const views=toggleSubset(toggleSubset(noViews,chart,'b'),screen,'a');
  // The order comes from the tree, not from the order of the clicks.
  assert.deepEqual(names(views,chart),['a','b']);
  assert.deepEqual(names(views,other),['a','b']);
  assert.deepEqual(names(toggleSubset(views,screen,'a'),chart),['b']);
  assert.equal(checkSubset(views,screen,'a'),views);
  // Checked subsets of another dataset do not limit these rows.
  assert.deepEqual(names(toggleSubset(noViews,screen,'c'),chart),['all']);
});

test('a detached tab starts with a copy and changes alone',()=>{
  const shared=toggleSubset(noViews,screen,'a');
  let views=detach(shared,chart);
  assert.deepEqual(viewOf(views,chart).subsets,['a']);
  views=toggleSubset(toggleSubset(views,chart,'a'),chart,'b');
  assert.deepEqual([names(views,chart),names(views,other)],[['b'],['a']]);
  views=toggleSubset(views,other,'a');
  assert.deepEqual([names(views,chart),names(views,other)],[['b'],['all']]);
  const back=attach(views,chart);
  assert.equal(isDetached(back,chart),false);
  assert.deepEqual(names(back,chart),['all']);
  // The own set is remembered until the tab is closed.
  assert.deepEqual(names(restoreOwn(back,chart),chart),['b']);
  assert.deepEqual(names(restoreOwn(setOwn(back,chart,undefined),chart),chart),['all']);
});

test('rows of another dataset belong to one chart',()=>{
  const views=detach(noViews,chart,[{id:'x',sourceId:'core',subsetId:'c',x:'phi'},{id:'y',sourceId:'wells',subsetId:''}]);
  // All rows of the own dataset are not repeated.
  assert.deepEqual(names(views,chart),['all','x']);
  assert.deepEqual(names(toggleSubset(views,chart,'a'),chart),['a','x','y']);
  assert.deepEqual(names(views,other),['all']);
  assert.deepEqual(addedSeries(attach(views,chart),chart),[]);
  assert.deepEqual(names(dropSubset(views,'c'),chart),['all']);
  assert.deepEqual(names(dropSource(views,'core',['c']),chart),['all']);
  assert.deepEqual(viewOf(dropSource(toggleSubset(views,screen,'a'),'wells',['a','b']),screen).subsets,[]);
  assert.deepEqual(dropOwn(views,['1']),noViews);
});

test('a new category is shown and a removed one leaves nothing behind',()=>{
  const views=toggleCategory(noViews,screen,'reservoir');
  assert.deepEqual(viewOf(views,chart).off,['reservoir']);
  assert.ok(!viewOf(views,chart).off.includes('new'));
  assert.deepEqual(viewOf(dropCategory(detach(views,chart),'reservoir'),chart).off,[]);
  assert.deepEqual(viewOf(toggleCategory(views,screen,'reservoir'),chart).off,[]);
});

test('colors do not repeat while any is free',()=>{
  const used=[];
  for(let index=0;index<seriesColors.length;index++)used.push(nextColor(used));
  assert.equal(new Set(used).size,24);
  assert.equal(nextColor(used),seriesColors[0]);
  assert.equal(nextColor([seriesColors[1]]),seriesColors[0]);
});
