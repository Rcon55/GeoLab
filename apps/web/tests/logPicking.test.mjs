import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {addBoundary,checkLayers,mergeBoundary,moveBoundary,removeBoundary,snapDepth,takeReading} from '../../../src/geolab/log_picking.ts';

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
