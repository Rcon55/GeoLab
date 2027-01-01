import test from 'node:test';
import assert from 'node:assert/strict';
import {bedHorizon,dropTop,emptyStrata,initialUnits,keepsUnits,putTop,setBase,setSure,shownUnits,topPlace,unitLabel,unitsOfBed,withKnownUnits} from '../src/picking/stratigraphy.ts';

const same=text=>text,empty=emptyStrata('s1','log'),two=putTop(putTop(empty,'upper-triassic',100),'lower-triassic',300);
const layers={boundaries:[50,90,140,310,320].map((depth,index)=>({id:'b'+index,depth})),beds:[0,1,2,3].map(index=>({id:'bed'+index,name:'',rock:null,note:'',skip:false}))};

test('a top is put, moved, marked and removed without touching the former state',()=>{
  const moved=putTop(two,'upper-triassic',120);
  assert.deepEqual(moved.tops.map(({unit,depth})=>[unit,depth]),[['upper-triassic',120],['lower-triassic',300]]);
  assert.equal(two.tops[0].depth,100);
  assert.equal(putTop(moved,'upper-triassic',120),moved);
  assert.throws(()=>putTop(two,'upper-triassic',300));
  assert.equal(putTop(setSure(two,'upper-triassic',false),'upper-triassic',90).tops[0].sure,false);
  const closed=setBase(two,400);
  assert.throws(()=>putTop(closed,'lower-triassic',400));
  assert.equal(dropTop(dropTop(closed,'upper-triassic'),'lower-triassic').base,null);
});
test('a top takes a bed boundary within a metre, then the curve, and never a taken depth',()=>{
  const snap=depth=>Math.round(depth/10)*10;
  assert.equal(topPlace(layers,empty,'silurian',139.2,snap),140);
  assert.equal(topPlace(layers,empty,'silurian',137,snap),140);
  assert.equal(topPlace(layers,empty,'silurian',133,snap),130);
  assert.equal(topPlace({boundaries:[],beds:[]},two,'silurian',101,snap),101);
  assert.equal(topPlace({boundaries:[],beds:[]},two,'silurian',100,snap),null);
  assert.equal(topPlace({boundaries:[],beds:[]},setBase(two,400),'silurian',401,snap),null);
});
test('a bed names every unit that it reaches',()=>{
  assert.deepEqual(unitsOfBed(layers,0,two),[null]);
  assert.deepEqual(unitsOfBed(layers,1,two),[null,'upper-triassic']);
  assert.deepEqual(unitsOfBed(layers,2,two),['upper-triassic','lower-triassic']);
  assert.deepEqual(unitsOfBed(layers,3,setBase(two,315)),['lower-triassic',null]);
  const text=(index)=>bedHorizon(layers,index,two,initialUnits,same);
  assert.deepEqual([0,1,2,3].map(text),['','— / T₃ Upper Triassic','T₃ Upper Triassic / T₁ Lower Triassic','T₁ Lower Triassic']);
});
test('the table shows what lies between the marked units, and a lost unit takes its top',()=>{
  assert.deepEqual(shownUnits(initialUnits,two,'').map(({index})=>index),['T₃','T₂','T₁']);
  assert.deepEqual(shownUnits(initialUnits,empty,''),[]);
  assert.deepEqual(withKnownUnits(two,initialUnits.filter(({id})=>id!=='upper-triassic')).tops.map(({unit})=>unit),['lower-triassic']);
  assert.equal(withKnownUnits(two,initialUnits),two);
  assert.equal(keepsUnits(initialUnits,[empty]),false);
  assert.equal(keepsUnits(initialUnits,[two]),true);
  assert.equal(unitLabel({...initialUnits[0],index:'',name:'Local'},same),'Local');
});
