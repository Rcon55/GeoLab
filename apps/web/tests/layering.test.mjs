import test from 'node:test';
import assert from 'node:assert/strict';
import russian from '../src/ru.ts';
import {addStep,bedRange,createLayering,dragPlace,initialRocks,layeringName,newPlace,noInterpretation,noSteps,patterns,rockName,rockStyle,stepBack,stepForward,withKnownRocks} from '../src/picking/layering.ts';
import {noReadings} from '../src/picking/readings.ts';

const bed=(id,rock=null)=>({id,name:'',rock,note:'',skip:false});
const layers={boundaries:[{id:'1',depth:100},{id:'2',depth:110},{id:'3',depth:115}],beds:[bed('a','coal'),bed('b')]};
const stay=depth=>depth;

test('a dragged boundary follows the pointer and snaps when it is clear of the neighbours',()=>{
  assert.deepEqual(dragPlace(layers,'2',107.123456,stay,.3,.1),{depth:107.1235});
  assert.deepEqual(dragPlace(layers,'2',107,()=>108.5,.3,.1),{depth:108.5});
  // The curve is steepest right at the neighbour.
  assert.deepEqual(dragPlace(layers,'2',114,()=>114.95,.3,.1),{depth:114});
  assert.deepEqual(dragPlace(layers,'2',114,()=>116,.3,.1),{depth:114});
});
test('a boundary brought to a neighbour merges and never passes it',()=>{
  assert.deepEqual(dragPlace(layers,'2',114.8,stay,.3,.1),{depth:115,target:'3'});
  assert.deepEqual(dragPlace(layers,'2',140,stay,.3,.1),{depth:115,target:'3'});
  assert.deepEqual(dragPlace(layers,'2',90,stay,.3,.1),{depth:100,target:'1'});
  assert.deepEqual(dragPlace(layers,'1',90,stay,.3,.1),{depth:90});
  // In a far view both neighbours are within reach, and the nearer one is taken.
  assert.equal(dragPlace(layers,'2',112,stay,20,.1).target,'3');
});
test('a new boundary keeps a depth step from the others',()=>{
  assert.equal(newPlace(layers,105,()=>106,.1),106);
  assert.equal(newPlace(layers,109,()=>110.05,.1),109);
  assert.equal(newPlace(layers,110.05,stay,.1),null);
});
test('undo and redo return every state and a new action ends redo',()=>{
  const states=[0,1,2].map(depth=>({boundaries:[{id:'x',depth}],beds:[],readings:noReadings}));
  let steps=addStep(addStep(noSteps,states[0]),states[1]);
  const back=stepBack(steps,states[2]);
  assert.deepEqual(back.layers,states[1]);
  assert.deepEqual(stepForward(back.steps,back.layers).layers,states[2]);
  steps=addStep(back.steps,back.layers);
  assert.equal(stepForward(steps,states[2]),undefined);
  for(let index=0;index<150;index++)steps=addStep(steps,states[0]);
  assert.equal(steps.past.length,100);
  assert.equal(stepBack(noSteps,states[0]),undefined);
});
test('several beds are chosen in both directions',()=>{
  assert.deepEqual(bedRange(layers,'b','a'),['a','b']);
  assert.deepEqual(bedRange(layers,'gone','b'),['b']);
});
test('numbers of default names are not given again',()=>{
  const first=createLayering(noInterpretation,{id:'l1',logId:'log'}),second=createLayering({...first,layerings:[]},{id:'l2',logId:'log'});
  assert.equal(layeringName(second.layerings[0],key=>key),'Beds 2');
});
test('undo does not bring back a rock that left the list',()=>{
  assert.deepEqual(withKnownRocks(layers,initialRocks.filter(rock=>rock.id!=='coal')).beds.map(item=>item.rock),[null,null]);
  assert.equal(withKnownRocks(layers,initialRocks),layers);
});
test('rocks differ in marks, and every name has a translation',()=>{
  const styles=initialRocks.map(rock=>rockStyle({...rock,color:'#ffffff'}).backgroundImage);
  assert.equal(new Set(styles).size,initialRocks.length);
  for(const name of [...initialRocks.map(rock=>rockName(rock,key=>key)),...Object.values(patterns)])assert.ok(Object.hasOwn(russian,name),name);
});
