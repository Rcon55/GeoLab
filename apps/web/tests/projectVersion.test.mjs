import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectV2,readSessionSource,sessionVersion} from '../../../src/geolab/project_io/session.ts';

const {sources}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/local_project_v2.json',import.meta.url),'utf8'));
const former=JSON.parse(readFileSync(new URL('../../../tests/fixtures/former_dictionaries.json',import.meta.url),'utf8'));
const changed=change=>{const copy=structuredClone(sources);change(copy);return copy.map(readSessionSource);};
const column=(quantity,unit)=>changed(items=>Object.assign(items[0].columns[1],{quantity,unit}));
const curve=(quantity,unit)=>changed(items=>Object.assign(items[3].curves[2],{quantity,unit}));

test('a file stays at version 2 while its readers know every quantity and unit',()=>{
  assert.equal(sessionVersion(sources.map(readSessionSource)),2);
  assert.deepEqual(projectV2.curveUnits,Object.fromEntries(Object.entries(former.logs).map(([key,{units}])=>[key,Object.keys(units)])));
  for(const [quantity,units] of Object.entries(former.projects))for(const unit of Object.keys(units))assert.equal(sessionVersion(column(quantity,unit)),2);
  for(const [quantity,{units}] of Object.entries(former.logs))for(const unit of Object.keys(units))assert.equal(sessionVersion(curve(quantity,unit.toUpperCase())),2);
});

test('a new quantity or unit needs version 3',()=>{
  assert.equal(sessionVersion(column('bulk_density_kg_m3','g/cm³')),3);
  assert.equal(sessionVersion(curve('absolute_permeability_m2','MD')),3);
  assert.equal(sessionVersion(curve('slowness_s_m','s/m')),3);
  assert.equal(sessionVersion(column('own:fraction:porosity_fraction:0c1f','%')),3);
});

test('a unit of another dimension is an error of the file',()=>{
  assert.throws(()=>column('bulk_density_kg_m3','mD'),/Unknown analytical field unit/);
  assert.throws(()=>curve('absolute_permeability_m2','OHMM'),/Unknown unit of a curve/);
  assert.throws(()=>curve('not_a_quantity','MD'),/Unknown unit of a curve/);
});

test('a nested horizon needs version 3, and a list without nesting does not',()=>{
  const plain=sources.map(readSessionSource),list=parent=>[{kind:'horizons',body:JSON.stringify({items:[{id:'a'},{id:'b',...parent&&{parent}}]})}];
  assert.equal(sessionVersion(plain,'{"units":"source"}',list('a')),3);
  assert.equal(sessionVersion(plain,'{"units":"source"}',list()),2);
});

test('an own unit and an own display system need version 3',()=>{
  const code='kgf/cm² = 98066.5 Pa',plain=sources.map(readSessionSource),body=value=>[{body:JSON.stringify(value)}];
  assert.equal(sessionVersion(column('pressure_pa',code)),3);
  assert.equal(sessionVersion(curve('pressure_pa',code)),3);
  assert.equal(sessionVersion(plain,'{"units":"us"}',body({name:'k = 2 D',settings:{unit:''}})),2);
  assert.equal(sessionVersion(plain,'{"units":{"dimensions":{},"quantities":{}}}'),3);
  assert.equal(sessionVersion(plain,'{"units":"source"}',body({settings:{tracks:[{curves:[{unit:code}]}]}})),3);
});
