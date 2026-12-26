import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measurementGroups,pairGroups} from '../src/scientificQuery.ts';
const samples=['a','b','c','d'].map(sample_id=>({sample_id,well_id:sample_id==='d'?'w2':'w1'}));
const obs=(sample_id,property_code,extra={})=>({sample_id,experiment_id:sample_id+property_code,series_id:'v',step_id:'0',step_index:0,replicate_index:0,property_code,unit_code:property_code==='porosity'?'1':'m2',method_code:property_code==='porosity'?'helium_expansion':'klinkenberg_extrapolation',origin:'measured',quality_flag:'unreviewed',value:0.2,source_locator:'fixture!A1',...extra});
function input(results,conditions=[],fluids=[]){return {samples,results,conditions,fluids,experiments:[...new Map(results.map(r=>[r.experiment_id,{experiment_id:r.experiment_id,sample_id:r.sample_id,analysis_type:'RCA'}])).values()]};}
test('sample pairing excludes repeats and missing, preserves provenance',()=>{
 const d=input([obs('a','porosity'),obs('a','absolute_permeability'),obs('b','porosity'),obs('b','porosity',{replicate_index:1}),obs('b','absolute_permeability'),obs('c','porosity'),obs('d','porosity'),obs('d','absolute_permeability')]);
 const g=measurementGroups(d).groups;
 const x=g.find(r=>r.property==='porosity'),y=g.find(r=>r.property==='absolute_permeability');
 const p=pairGroups(samples,x,y);assert.equal(p.scope,4);assert.equal(p.paired,2);assert.equal(p.ambiguous,1);assert.equal(p.missing,1);assert.equal(p.table.rows[0][2],'a');assert.ok(p.table.rows[0].includes('fixture!A1'));
 assert.equal(pairGroups(samples,x,y,'w2').paired,1);
 assert.throws(()=>pairGroups(samples,x,x),/different/);
});
test('S01 strict fixture with A ambiguous, B paired and C missing porosity',()=>{
 const inputRows=input([obs('a','porosity'),obs('a','porosity',{replicate_index:1}),obs('a','absolute_permeability'),obs('b','porosity'),obs('b','absolute_permeability'),obs('c','absolute_permeability')]);
 const groups=measurementGroups(inputRows).groups;
 const paired=pairGroups(samples.slice(0,3),groups.find(group=>group.property==='porosity'),groups.find(group=>group.property==='absolute_permeability'));
 assert.deepEqual([paired.paired,paired.ambiguous,paired.missing],[1,1,1]);
 assert.equal(paired.table.rows[0][2],'b');
});
test('method, phase, quality and actual recorded conditions split groups',()=>{
 const a=obs('a','porosity',{effective_condition_set_id:'c'});
 const b=obs('b','porosity',{effective_condition_set_id:'c'});
 const c=obs('c','porosity',{method_code:'liquid_saturation'});
 const d=obs('d','porosity',{quality_flag:'rejected'});
 const q=input([a,b,c,d],[{experiment_id:a.experiment_id,condition_set_id:'c',kind_code:'effective_stress',unit_code:'Pa',value:1},{experiment_id:b.experiment_id,condition_set_id:'c',kind_code:'effective_stress',unit_code:'Pa',value:2}]);
 const result=measurementGroups(q);assert.equal(result.groups.length,3);assert.equal(result.excludedQuality,1);
});
test('multi-step observations and capillary pressure are not scalar candidates',()=>{
 const a=obs('a','porosity'),b={...a,step_id:'1',step_index:1};
 const c=obs('c','capillary_pressure');
 const result=measurementGroups(input([a,b,c]));assert.equal(result.groups.length,0);assert.equal(result.excludedMultiStep,3);
});
