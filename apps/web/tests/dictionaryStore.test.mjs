import test from 'node:test';
import assert from 'node:assert/strict';
import {DictionaryStore} from '../src/dictionary/store.ts';
import {addMnemonic} from '../src/dictionary/set.ts';

const set=(id='a',name='Company')=>({id,name,quantities:[],mnemonics:[],units:[],display:{dimensions:{},quantities:{}}});
const named=name=>value=>addMnemonic(value,{name,quantity:'gamma_ray_gapi'});
const names=store=>store.active?.mnemonics.map(item=>item.name);
function disk(){
  const files=new Map();
  return {files,async read(){return [...files.values()];},
    async write(id,expected,next){if((files.get(id)?.revision??0)!==expected)return false;if(next)files.set(id,structuredClone(next));else files.delete(id);return true;}};
}
async function open(storage,choice={value:null}){
  const store=new DictionaryStore(storage,{get:()=>choice.value,set:id=>{choice.value=id;}});
  await store.load();
  return store;
}

test('a set is there after a reload, with the mark of changes outside the file',async()=>{
  const storage=disk(),choice={value:null},store=await open(storage,choice);
  store.create(set());store.change('a',named('G1'));store.filed('a',store.active);
  await store.settled();
  const again=await open(storage,choice);
  assert.deepEqual([names(again),again.current().sets[0].unfiled,again.current().kept],[['G1'],false,true]);
  again.change('a',named('G2'));
  assert.equal(again.current().sets[0].unfiled,true);
});

test('edits and a deletion can be taken back',async()=>{
  const storage=disk(),store=await open(storage);
  store.create(set());store.create(set('b','Other'));store.choose('a');
  store.change('a',named('G1'));store.change('a',named('G2'));
  store.undo();
  assert.deepEqual([names(store),store.current().undo],[['G1'],'edit']);
  store.choose('b');
  assert.equal(store.current().undo,undefined);
  store.remove('a');
  assert.equal(store.current().undo,'deletion');
  await store.settled();assert.equal(storage.files.has('a'),false);
  store.undo();
  assert.deepEqual([names(store),store.current().active],[['G1'],'a']);
  store.undo();
  assert.deepEqual(names(store),[]);
  await store.settled();assert.deepEqual(storage.files.get('a').set.mnemonics,[]);
});

test('an edit of another tab is not overwritten',async()=>{
  const storage=disk(),choice={value:null},first=await open(storage,choice);
  first.create(set());await first.settled();
  const second=await open(storage,choice);
  first.change('a',named('G1'));await first.settled();
  second.change('a',named('G2'));await second.settled();
  assert.equal(second.current().conflict,'a');
  assert.equal(second.change('a',named('G3')),false);
  assert.deepEqual(storage.files.get('a').set.mnemonics.map(item=>item.name),['G1']);
  await second.resolve(mine=>({...mine,id:'c',name:'Mine'}));await second.settled();
  assert.deepEqual([second.current().conflict,names(second)],[undefined,['G2']]);
  second.choose('a');
  assert.deepEqual(names(second),['G1']);
  second.change('a',named('G4'));await second.settled();
  assert.deepEqual(storage.files.get('a').set.mnemonics.map(item=>item.name),['G1','G4']);
  // Deleting a set that another tab has changed asks too.
  first.remove('a');await first.settled();
  assert.equal(first.current().conflict,'a');
  await first.resolve();
  assert.equal(first.current().sets.some(item=>item.set.id==='a'),true);
});

test('without storage a set lives in the tab',async()=>{
  for(const storage of [undefined,{read:async()=>{throw new Error('denied');}},{read:async()=>[],write:async()=>{throw new Error('full');}}]){
    const store=await open(storage);
    store.create(set());store.change('a',named('G1'));await store.settled();
    assert.deepEqual([store.current().kept,names(store)],[false,['G1']]);
  }
});
