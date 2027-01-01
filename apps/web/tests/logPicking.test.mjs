import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {addBoundary,checkLayers,mergeBoundary,moveBoundary,removeBoundary,snapDepth} from '../../../src/geolab/log_picking.ts';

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
