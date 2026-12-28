import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import russian from '../src/ru.ts';
import vocabulary from '../../../src/geolab/dataset-types-v1.json' with {type:'json'};
import * as api from '../src/datasetProfile.ts';

// Written by geolab.dataset_profile from the synthetic public release.
const {profile,card}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/dataset_profile.json',import.meta.url),'utf8'));
const row={dataset_id:'synthetic-release',version:'1',profile,card};
const describe=value=>api.readDescriptions([value]).get(api.descriptionKey('synthetic-release','1'));
const edited=change=>{const copy=structuredClone(profile);change(copy);return copy;};

test('reads the description produced by Core',()=>{
  const {profile:read,card:text}=describe(row);
  assert.equal(read.groups.find(group=>group.property==='saturation').spread.max,1.05);
  assert.equal(api.cardText(text.summary,'ru'),card.summary.ru);
  assert.equal(api.cardText({en:'English only'},'ru'),'English only');
});

test('an unusable profile or card is dropped without affecting the other part',()=>{
  const broken=[null,{...profile,version:2},{...profile,release:{datasetId:'other',version:'1'}},{...profile,groups:null},
    edited(copy=>{copy.groups[0].type='toString';}),edited(copy=>{copy.groups[0].spread.min=5e9;}),
    edited(copy=>{copy.groups[0].counts.samples=-1;}),edited(copy=>{delete copy.context.missing;}),
    edited(copy=>{copy.groups[0].spread.p10=1;})];
  for(const value of broken){
    const read=describe({...row,profile:value});
    assert.equal(read.profile,null);
    assert.ok(read.card);
  }
  assert.equal(describe({...row,card:{...card,report:'javascript:alert(1)'}}).card,null);
  assert.ok(describe({...row,card:null}).profile);
  assert.throws(()=>api.readDescriptions({}));
});

test('a different number of records marks the description as out of date',()=>{
  const data=Object.fromEntries(api.profileSections.map(section=>[section,Array(profile.sections[section]).fill({})]));
  assert.equal(api.profileIsStale(profile,data),false);
  assert.equal(api.profileIsStale(profile,{...data,results:[...data.results,{}]}),true);
});

test('converts units for display and keeps unknown units unchanged',()=>{
  assert.deepEqual([api.profileUnit('porosity','1','metric').label,api.profileUnit('porosity','1','si').label],['%','']);
  assert.ok(Math.abs(api.profileUnit('porosity','1','metric').convert(.084)-8.4)<1e-12);
  assert.ok(Math.abs(api.profileUnit('absolute_permeability','m2','metric').convert(9.869233e-16)-1)<1e-12);
  assert.equal(api.profileUnit('relative_permeability','1','metric').label,'');
  assert.equal(api.profileUnit('capillary_pressure','Pa','us').label,'psi');
  assert.equal(api.profileUnit('grain_density','kg/m3','metric').label,'kg/m3');
  assert.equal(api.profileUnit('','m','us').label,'ft');
  assert.equal(api.formatNumber(.0004,'ru'),'0,0004');
});

test('the spread line is logarithmic for permeability and absent when it would hide values',()=>{
  const spread={min:1e-18,p10:1e-17,p25:1e-16,p50:1e-15,p75:1e-14,p90:1e-13,max:1e-12};
  const group={property:'absolute_permeability',spread};
  const line=api.spreadLine(group);
  assert.ok(line.log&&Math.abs(line.middle-50)<1e-9);
  assert.equal(api.spreadLine({...group,spread:{...spread,min:0}}),null);
  assert.equal(api.spreadLine({property:'porosity',spread:{min:.1,max:.2}}),null);
  assert.equal(api.spreadLine({property:'porosity',spread:null}),null);
});

test('every type and property has English and Russian names',()=>{
  assert.deepEqual(Object.keys(api.typeLabels),Object.keys(vocabulary.types));
  assert.deepEqual(Object.keys(api.propertyLabels).sort(),Object.values(vocabulary.types).flat().sort());
  const sql=readFileSync(new URL('../../../database/migrations/002_observations.sql',import.meta.url),'utf8');
  const codes=table=>[...sql.split('insert into geolab.'+table)[1].split(';')[0].matchAll(/\('(\w+)'/g)].map(match=>match[1]).sort();
  assert.deepEqual(Object.keys(api.methodLabels).sort(),codes('measurement_methods'));
  assert.deepEqual(Object.keys(api.conditionLabels).sort(),codes('condition_kinds'));
  for(const labels of [api.typeLabels,api.propertyLabels,api.methodLabels,api.qualifierLabels,api.conditionLabels,api.pressureReferenceLabels])
    for(const label of Object.values(labels))assert.ok(Object.hasOwn(russian,label),label);
});
