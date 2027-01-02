import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {suggestQuantity} from '../../../src/geolab/table_import.ts';
import {baseQuantity,dictionary,displayUnits,isOwnQuantity,logUnit,logUnitFactor,ownQuantityId,quantityGroups,quantityOf,systemUnit,unitEntries,unitFactor,usualQuantity} from '../../../src/geolab/units/dictionary.ts';
import {suggestLogQuantity} from '../../../src/geolab/well_logs.ts';
import ru from '../src/ru.ts';

const read=name=>JSON.parse(readFileSync(new URL('../../../tests/fixtures/'+name,import.meta.url),'utf8'));
const fixture=read('dictionary.json'),former=read('former_dictionaries.json');

test('codes, LAS units and table headers match Python',()=>{
  for(const [quantity,unit,factor] of fixture.codes)assert.equal(unitFactor(quantity,unit)??null,factor,quantity+' '+unit);
  for(const [name,written,quantity,unit] of fixture.las){
    assert.equal(suggestLogQuantity(name,written),quantity,name+' '+written);
    if(quantity)assert.equal(logUnit(quantity,written),unit);
  }
  for(const [header,quantity,unit] of fixture.headers)assert.deepEqual(suggestQuantity(header),quantity?{quantity,unit}:null,header);
  assert.equal(unitFactor('unknown','m'),undefined);
  assert.equal(logUnitFactor('unknown','m'),undefined);
});

test('former units, order of choices and display systems are kept',()=>{
  for(const [quantity,units] of Object.entries(former.projects))assert.deepEqual(unitEntries(quantity),Object.entries(units));
  for(const [quantity,{units,display}] of Object.entries(former.logs)){
    for(const [unit,factor] of Object.entries(units))assert.equal(logUnitFactor(quantity,unit),factor);
    assert.deepEqual(displayUnits(quantity),Object.keys(display));
  }
  assert.deepEqual(['porosity_fraction','relative_permeability_fraction','absolute_permeability_m2','pressure_pa','depth_m','bulk_density_kg_m3'].map(quantity=>
    ['si','metric','us'].map(system=>systemUnit(quantity,system))),
  [['fraction','%','%'],['fraction','fraction','fraction'],['m²','mD','mD'],['Pa','bar','psi'],['m','m','ft'],['kg/m³','g/cm³','g/cm³']]);
});

test('a second quantity of a dimension does not take undeclared curves of the first one',()=>{
  assert.deepEqual(['OHMM','G/C3','v/v','MD',''].map(usualQuantity),['resistivity_ohm_m','bulk_density_kg_m3',undefined,undefined,undefined]);
});

test('every quantity and group is translated',()=>{
  for(const label of [...Object.values(dictionary).map(({label})=>label),...Object.values(quantityGroups)])assert.ok(ru[label],label);
});

test('the id of an own quantity says its units, as in Python',()=>{
  for(const [id,base,unit,factor,written,meant] of fixture.own){
    assert.equal(isOwnQuantity(id),base!==null,id);
    assert.equal(baseQuantity(id),base??id);
    assert.equal(unitFactor(id,unit)??null,factor,id);
    assert.equal(logUnit(id,written)??null,meant,id);
    assert.equal(quantityOf(id)!==undefined,base!==null);
  }
  const porosity=ownQuantityId('fraction','porosity_fraction','k-1');
  assert.deepEqual([displayUnits(porosity),systemUnit(porosity,'metric'),quantityOf(porosity).group],[displayUnits('porosity_fraction'),'%','rock']);
  assert.throws(()=>ownQuantityId('fraction','depth_m','k-1'),RangeError);
  assert.equal(baseQuantity(undefined),undefined);
});
