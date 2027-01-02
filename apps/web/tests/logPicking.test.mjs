import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkParents,checkTops,earlyTops,nestedHorizons,horizonAt,horizons,reversals,addTie,agreement,checkTies,coreRun,coreRuns,matchedDepth,moveTie,removeTie,sourceDepth,stretches,addBoundary,checkLayers,mergeBoundary,moveBoundary,removeBoundary,snapDepth,takeReading} from '../../../src/geolab/log_picking.ts';

const fixture=JSON.parse(readFileSync(new URL('../../../tests/fixtures/log_picking.json',import.meta.url),'utf8'));
const edits={add:addBoundary,move:moveBoundary,remove:removeBoundary,merge:mergeBoundary};

for(const {name,layers,do:[action,...values],result,error} of fixture.edits)test('beds: '+name,()=>{
  const before=structuredClone(layers);
  checkLayers(layers);
  if(error)assert.throws(()=>edits[action](layers,...values),{message:error});
  else{
    const after=edits[action](layers,...values);
    checkLayers(after);
    assert.deepEqual(after,result);
  }
  assert.deepEqual(layers,before);
});
for(const {name,layers,error} of fixture.checks)test('broken beds: '+name,()=>assert.throws(()=>checkLayers(layers),{message:error}));
for(const {name,depths,values,depth,reach,logarithmic,result} of fixture.snaps)test('snap: '+name,()=>
  assert.ok(Math.abs(snapDepth(Float64Array.from(depths),Float64Array.from(values,value=>value??NaN),depth,reach,logarithmic)-result)<1e-9));

for(const {name,depths,values,top,base,inset,method,result} of fixture.readings)test('reading: '+name,()=>{
  const {value,...found}=takeReading(Float64Array.from(depths),Float64Array.from(values,value=>value??NaN),top,base,inset,method),{value:wanted,...rest}=result;
  assert.deepEqual(found,rest);
  assert.ok(value===wanted||Math.abs(value-wanted)<=1e-12*Math.abs(wanted),`${value} and ${wanted}`);
});
test('a wrong reading is refused',()=>{
  for(const [top,base,inset,method] of [[2,1,0,'mean'],[1,2,-1,'mean'],[1,2,0,'mode']])assert.throws(()=>takeReading([1.5],[1],top,base,inset,method));
});

const near=(found,wanted)=>assert.ok(Math.abs(found-wanted)<1e-9,`${found} and ${wanted}`);
for(const {name,ties,source,matched} of fixture.matches)test('match: '+name,()=>{
  checkTies(ties);
  source.forEach((depth,index)=>{near(matchedDepth(ties,depth),matched[index]);near(sourceDepth(ties,matched[index]),depth);});
});
const tieEdits={add:addTie,move:moveTie,remove:removeTie};
for(const {name,ties,do:[action,...values],result,error} of fixture.tieEdits)test('ties: '+name,()=>{
  const before=structuredClone(ties),run=()=>tieEdits[action](ties,...values.map(value=>value??NaN));
  if(error)assert.throws(run,{message:error});else{const after=run();checkTies(after);assert.deepEqual(after,result);}
  assert.deepEqual(ties,before);
});
for(const {name,ties,error} of fixture.brokenTies)test('broken ties: '+name,()=>assert.throws(()=>checkTies(ties),{message:error}));
for(const {name,ties,result} of fixture.stretches)test('stretch: '+name,()=>{const found=stretches(ties);assert.equal(found.length,result.length);found.forEach((value,index)=>near(value,result[index]));});
for(const {name,depths,gap,starts} of fixture.runs)test('core: '+name,()=>assert.deepEqual(coreRuns(depths,gap),starts));
test('core interval of a sample',()=>{
  for(const [depth,number] of fixture.runPlaces.places)assert.equal(coreRun(fixture.runPlaces.starts,depth),number);
  assert.throws(()=>coreRuns([1,2],0));
});
for(const {name,depths,values,places,others,reach,result} of fixture.agreements)test('agreement: '+name,()=>{
  const numbers=items=>Float64Array.from(items,value=>value??NaN),found=agreement(numbers(depths),numbers(values),numbers(places),numbers(others),reach);
  assert.equal(found.count,result.count);
  if(result.r===null)assert.equal(found.r,null);else near(found.r,result.r);
});
for(const {name,units,tops,base,horizons:wanted,reversals:turned,places} of fixture.tops)test('tops: '+name,()=>{
  checkTops(tops,base);
  assert.deepEqual(horizons(tops,base).map(item=>[item.unit,item.top,item.base]),wanted);
  assert.deepEqual(reversals(units,tops),turned);
  for(const [depth,unit] of places)assert.equal(horizonAt(tops,depth,base),unit);
});
for(const {name,units,parents,tops,base,horizons:wanted,early,reversals:turned} of fixture.nested)test('nested units: '+name,()=>{
  const held=new Map(Object.entries(parents));
  checkParents(units,held);
  assert.deepEqual(nestedHorizons(tops,base,held).map(item=>[item.unit,item.top,item.base,item.implied]),wanted);
  assert.deepEqual(earlyTops(tops,held),early);
  assert.deepEqual(reversals(units,tops,held),turned);
});
for(const {name,units,parents,error} of fixture.brokenParents)test('broken parents: '+name,()=>assert.throws(()=>checkParents(units,new Map(Object.entries(parents))),{message:error}));
for(const {name,tops,base,error} of fixture.brokenTops)test('broken tops: '+name,()=>assert.throws(()=>checkTops(tops,base),{message:error}));
