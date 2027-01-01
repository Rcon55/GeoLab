import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {auditCurves,segmentKey,RULES_VERSION} from '../../../src/geolab/petrophysics/capillary_quality.ts';
import {mapLocalCurves} from '../src/workspace/relations.ts';
import {qualityChecks} from '../src/capillaryQuality.ts';

const fixture=JSON.parse(readFileSync(new URL('../../../tests/fixtures/s05_curves.json',import.meta.url),'utf8'));

function curveRows(definition){
  const curve={...fixture.defaults,...definition};
  return curve.points.flatMap(([index,pressure,saturation],offset)=>[
    ['capillary_pressure',pressure,'Pa','P','pressureCondition'],['saturation',saturation,'1','S','saturationCondition'],
  ].filter(([,value])=>value!==null).map(([name,value,unit,column,condition])=>({
    dataset_id:'s05',version:'1',sample_id:curve.sample,experiment_id:curve.experiment,branch:curve.branch,
    cycle_index:curve.cycle,replicate_index:curve.replicate,step_id:String(index),step_index:index,series_id:name,
    property_code:name,method_code:curve.method,value,unit_code:unit,quality_flag:'unreviewed',
    pressure_convention:curve.convention,effective_condition_set_id:curve[condition],
    source_locator:column+(curve.firstRow+offset),
  })));
}

test('the audit matches the hand-written report shared with Core',()=>{
  const rows=fixture.curves.flatMap(curveRows),original=structuredClone(rows);
  const {issues,rules,...counts}=auditCurves(rows);
  assert.deepEqual(rows,original);
  const names=new Map(fixture.curves.map(curve=>[segmentKey(curveRows(curve)[0]),curve.name]));
  const {issues:expected,...expectedCounts}=fixture.expected;
  assert.equal(rules,RULES_VERSION);
  assert.deepEqual(counts,expectedCounts);
  assert.deepEqual(issues.map(issue=>({code:issue.code,severity:issue.severity,curve:names.get(issue.segment),
    step:issue.step,cells:issue.sourceLocators,related:names.get(issue.related)??null,matched:issue.matched})),expected);
  assert.ok(issues.every(issue=>qualityChecks[issue.code]));
});

test('issues reference the same measurement identity as Core',()=>{
  const rows=curveRows({sample:'a',experiment:'a',firstRow:1,points:[[0,100,1.2]]});
  assert.deepEqual(auditCurves(rows).issues[0].measurements,
    ['["geolab-identity-v1","measurement","[\\"geolab-identity-v1\\",\\"release\\",\\"s05\\",\\"1\\"]","a","saturation","0","0"]']);
  assert.deepEqual(auditCurves([{...rows[1],dataset_id:null}]).issues[0].measurements,[]);
});

test('local pressure declared in psi, atm or at keeps its source value',()=>{
  const map=unit=>mapLocalCurves({id:'t',name:'t',decimal:'.',
    table:{headers:['sample','run','step','index','pc','s'],rows:[['K1','e','a','0','2','50']]},
    identity:{source:'src',rows:['row'],fields:['f0','f1','f2','f3','f4','f5'],ordinals:['1'],checksum:null,parsing:{}}},
  [0],{experiment:1,step:2,index:3,pressure:4,saturation:5,branch:-1,cycle:-1,replicate:-1,conditions:-1,
    pressureUnit:unit,saturationUnit:'%',method:'porous_plate',phase:'water',basis:'total',
    pressurePhaseA:'gas',pressurePhaseB:'water',convention:'nonwetting_minus_wetting',origin:'measured'}).data.results[0];
  for(const [unit,pascal] of [['psi',13789.514],['atm',202650],['at',196133]]){
    const row=map(unit);
    assert.equal(row.value,pascal);
    assert.deepEqual([row.original_value,row.original_unit],['2',unit]);
  }
  for(const unit of ['mpa','psig'])assert.throws(()=>map(unit),/Choose valid curve roles/);
});
