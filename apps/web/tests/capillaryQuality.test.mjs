import {test} from 'node:test';
import assert from 'node:assert/strict';
import {auditCapillaryData,capillaryInput} from '../src/capillaryQuality.ts';

const point=(i,property,value,overrides={})=>({
  dataset_id:'fixture',version:'1',sample_id:'sample',experiment_id:'run',branch:'drainage',
  cycle_index:1,replicate_index:0,step_id:String(i),step_index:i,method_code:'micp',
  effective_condition_set_id:'fixture-conditions',quality_flag:'unreviewed',property_code:property,value,
  series_id:property,unit_code:property==='saturation'?'1':'Pa',source_locator:'A'+i,
  ...overrides,
});
const pair=(i,pc,sat,properties={})=>[
  point(i,'capillary_pressure',pc,properties),point(i,'saturation',sat,{phase:'mercury',...properties}),
];

test('audit reports missing and ambiguous pairs, original locators and out-of-range saturation',()=>{
  const results=[
    ...pair(0,0,.1),point(1,'saturation',.2),
    ...pair(2,100,.4),point(2,'capillary_pressure',200),
    ...pair(3,200,1.1),
    ...pair(4,300,.7,{effective_condition_set_id:'a'}).map((row,i)=>i?{...row,effective_condition_set_id:'b'}:row),
  ];
  const original=structuredClone(results);
  const report=auditCapillaryData({results});
  assert.deepEqual(results,original);
  assert.equal(report.checkedSteps,5);
  assert.equal(report.usablePairs,1);
  assert.deepEqual(report.issues.map(i=>i.check),
    ['missingPair','ambiguousPair','saturationRange','conditionMismatch','insufficientPairs']);
  assert.deepEqual(report.issues[2].sourceLocators,['A3']);
});

test('monotonicity is restricted to explicit mercury drainage, adjacent steps and matched conditions',()=>{
  const results=[
    ...pair(0,-1,.3),...pair(1,100,.2),
    ...pair(3,300,.1),...pair(4,400,.09,{phase:'unknown'}),
    ...pair(5,500,.08,{phase:'unknown'}),
    ...pair(0,100,.6,{branch:'imbibition'}),...pair(1,200,.5,{branch:'imbibition'}),
  ];
  const report=auditCapillaryData({results});
  assert.equal(report.segments,2);
  assert.equal(report.monotonicComparisons,1);
  assert.equal(report.errors,0);
  assert.deepEqual(report.issues.map(i=>i.check),['reversedSaturation']);
});

test('capillary intake retains incomplete experiments and omits unrelated observations',()=>{
  const results=[
    point(0,'saturation',.1),
    point(0,'saturation',.2,{experiment_id:'other',method_code:'porous_plate'}),
    point(0,'porosity',.2),
  ];
  const input=capillaryInput({results,samples:[],experiments:[],conditions:[],fluids:[]});
  assert.deepEqual(input.results,[results[0]]);
  assert.ok(auditCapillaryData(input).issues.some(issue=>issue.check==='missingPair'));
});

test('unknown condition identity permits curve pairs but prevents a direction comparison',()=>{
  const unknown={effective_condition_set_id:null};
  const report=auditCapillaryData({results:[...pair(0,100,.5,unknown),...pair(1,200,.4,unknown)]});
  assert.equal(report.usablePairs,2);
  assert.equal(report.monotonicComparisons,0);
  assert.equal(report.warnings,0);
});
