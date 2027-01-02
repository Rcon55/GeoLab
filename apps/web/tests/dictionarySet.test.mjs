import test from 'node:test';
import assert from 'node:assert/strict';
import {ownQuantityId} from '../../../src/geolab/units/dictionary.ts';
import {addMnemonic,compareSets,curveUnit,entryState,groupOf,maxEntries,readDisplay,readSet,readSetText,remember,removeQuantity,removeUnit,restoreEntry,saveQuantity,saveUnit,showIn,suggestColumn,suggestCurve,writeSet} from '../src/dictionary/set.ts';
import {applyMnemonics,mnemonicsCsv,reviewMnemonics} from '../src/dictionary/csv.ts';
import {headerUnits} from '../src/import/draft.ts';
import {curveOptions} from '../src/models/logInput.ts';
import ru from '../src/ru.ts';

const own=ownQuantityId('fraction','porosity_fraction','a1'),apparent=ownQuantityId('resistivity','','a2');
const empty={id:'set-1',name:'Company',quantities:[],mnemonics:[],units:[],display:{dimensions:{},quantities:{}},rocks:null,horizons:null};
const set={...empty,quantities:[{id:own,name:'Пористость по методике',group:'rock'},{id:apparent,name:'Rwa',group:'Water'}],
  mnemonics:[{name:'PERM_MW',quantity:'absolute_permeability_m2'},{name:'KP_M',quantity:own},{name:'RWA',quantity:apparent},{name:'X1',quantity:apparent},{name:'x1',quantity:'resistivity_ohm_m'}]};
const text=value=>new TextEncoder().encode(value),clone=value=>JSON.parse(JSON.stringify(value));

test('a set suggests before the built-in dictionary, and only with a unit that fits',()=>{
  assert.deepEqual(suggestCurve(set,'perm_mw','MD'),{quantity:'absolute_permeability_m2',unit:'MD',from:'set'});
  assert.equal(suggestCurve(set,'PERM_MW','ohmm'),undefined);
  assert.equal(suggestCurve(set,'PERM_MW',''),undefined);
  assert.equal(suggestCurve(undefined,'PERM','md').from,'dictionary');
  assert.deepEqual(suggestCurve(set,'X1','ohmm').several,[apparent,'resistivity_ohm_m']);
  assert.equal(suggestCurve(addMnemonic(set,{name:'X1',quantity:'resistivity_ohm_m',unit:'Ω·m'}),'X1','OHMM').quantity,'resistivity_ohm_m');
});

test('columns take a name of the set with or without a unit, never with a foreign one',()=>{
  const units=headerUnits({headers:['KP_M (%)','kp-m','KP_M, mD','X1','RHOB (g/cc)'],rows:[]},set);
  assert.deepEqual(units[0],{quantity:own,unit:'%',origin:'set'});
  assert.deepEqual(units[1],{quantity:own,unit:'',origin:'set'});
  assert.equal(units[2],undefined);
  assert.equal(units[3],undefined);
  assert.equal(units[4].origin,'header');
  assert.equal(suggestColumn(set,'X1').several.length,2);
  assert.equal(suggestColumn(addMnemonic(empty,{name:'PC_X',quantity:'capillary_pressure_pa'}),'PC_X (mPa)').unit,'');
});

test('restoring a built-in quantity leaves the other entries',()=>{
  assert.deepEqual([own,'absolute_permeability_m2','porosity_fraction'].map(id=>entryState(set,id)),['own','changed','built-in']);
  const restored=restoreEntry(set,'absolute_permeability_m2');
  assert.equal(entryState(restored,'absolute_permeability_m2'),'built-in');
  assert.equal(restored.mnemonics.length,4);
  assert.equal(suggestCurve(restored,'PERM','md').quantity,'absolute_permeability_m2');
  // A set keeps no copy of built-in names, so one that comes later is found next to the own ones.
  assert.equal(suggestCurve(set,'PERM','md').from,'dictionary');
  const without=removeQuantity(set,own);
  assert.ok(!without.mnemonics.some(item=>item.quantity===own)&&without.quantities.length===1);
});

test('a file gives back the same set',()=>{
  assert.deepEqual(readSetText(JSON.stringify(writeSet(set))),set);
  assert.deepEqual(compareSets(set,set),{added:0,changed:0,same:7,absent:0});
  const next=saveQuantity(removeQuantity(set,apparent),{id:own,name:'Porosity',group:'rock'});
  assert.deepEqual(compareSets(set,next),{added:0,changed:1,same:3,absent:3});
});

test('a damaged file is refused whole',()=>{
  const file=writeSet(set),broken=(change,message)=>{const value=clone(file);change(value);assert.throws(()=>readSet(value),error=>{assert.match(error.message,message);assert.ok(ru[error.message],error.message);return true;});};
  broken(value=>{value.format='x';},/not a dictionary/);
  broken(value=>{value.version=4;},/version/);
  broken(value=>{value.version=1;},/does not know/);
  broken(value=>{value.extra=[];},/does not know/);
  broken(value=>{value.mnemonics[0].factor=0;},/does not know/);
  broken(value=>{delete value.mnemonics;},/damaged/);
  broken(value=>{value.quantities[1].id=value.quantities[0].id;},/repeated/);
  broken(value=>{value.quantities[1].name=value.quantities[0].name.toUpperCase();},/repeated/);
  broken(value=>{value.quantities[0].id='own:mass::a1';},/unknown dimension/);
  broken(value=>{value.mnemonics[1].name='perm_mw';value.mnemonics[1].quantity='absolute_permeability_m2';},/repeated/);
  broken(value=>{value.mnemonics[0].quantity='unknown';},/does not exist/);
  broken(value=>{value.mnemonics[0].unit='Pa';},/does not fit/);
  broken(value=>{value.mnemonics[0].name='—';},/letter or a digit/);
  broken(value=>{value.mnemonics=Array.from({length:maxEntries},(_,index)=>({name:'M'+index,quantity:own}));},/more than/);
  assert.throws(()=>readSetText('{'),/damaged/);
  assert.throws(()=>readSetText('"'+'x'.repeat(5_000_000)+'"'),/larger/);
});

test('a remembered choice is the next suggestion',()=>{
  const next=remember(empty,[{name:'RWA',quantity:'water_resistivity_ohm_m',unit:'Ω·m'},{name:'Kp, %',quantity:own.replace('a1','zz'),unit:'%',table:true}].slice(0,1));
  assert.equal(suggestCurve(next,'rwa','OHMM').quantity,'water_resistivity_ohm_m');
  // The former meaning gives way, a meaning in another dimension stays.
  const both=addMnemonic(next,{name:'RWA',quantity:'porosity_fraction'}),changed=remember(both,[{name:'RWA',quantity:'resistivity_ohm_m',unit:'Ω·m'}]);
  assert.equal(suggestCurve(changed,'RWA','ohmm').quantity,'resistivity_ohm_m');
  assert.equal(suggestCurve(changed,'RWA','%').quantity,'porosity_fraction');
  const column=remember(set,[{name:'Кп общ, %',quantity:own,unit:'%',table:true}]);
  assert.deepEqual([column.mnemonics.at(-1).name,suggestColumn(column,'КП ОБЩ (%)').quantity],['Кп общ',own]);
});

test('a model accepts a kind of its quantity and no other quantity of the dimension',()=>{
  const source={quantities:{1:own,2:apparent},logs:{curves:[{position:1,name:'KP',unit:'%'},{position:2,name:'RWA',unit:'ohmm'}]}};
  assert.deepEqual(curveOptions(source,'porosity_fraction').map(item=>item.name),['KP']);
  assert.deepEqual(curveOptions(source,'resistivity_ohm_m'),[]);
});

test('CSV names every row that cannot be loaded',()=>{
  const t=label=>ru[label]??label,review=reviewMnemonics(set,text('Мнемоника;Величина;Единица;Примечание\nK1;Абсолютная проницаемость;мД;x\nK2;Нет такой;;\nK3;porosity;ohmm;\nPERM_MW;absolute_permeability_m2;;\nPERM_MW;porosity;;\nRWA;Resistivity;;\nK4;пористость по методике;;\nk1;absolute_permeability_m2;mD;\nGR;gamma_ray_gapi;;\n'),[t]);
  assert.deepEqual(review.rows.map(row=>row.status),['new','error','error','same','error','changed','new','error','same']);
  assert.deepEqual(review.ignored,['Примечание']);
  for(const row of review.rows)if(row.status==='error')assert.ok(ru[row.message],row.message);
  assert.deepEqual(review.rows[0].mnemonic,{name:'K1',quantity:'absolute_permeability_m2',unit:'mD'});
  const next=applyMnemonics(set,review);
  assert.equal(next.mnemonics.length,set.mnemonics.length+2);
  assert.equal(suggestCurve(next,'RWA','ohmm').quantity,'resistivity_ohm_m');
  const again=reviewMnemonics(next,text(mnemonicsCsv(next,id=>id)),[t]);
  assert.deepEqual([again.rows.every(row=>row.status==='same'||row.name==='x1'),again.ignored],[true,[]]);
  assert.throws(()=>reviewMnemonics(set,text('a;b\n1;2\n'),[t]),/needs the columns/);
});

test('a built-in group is recognized by its name in both languages',()=>{
  assert.deepEqual(['Electrical logging','электрический каротаж',' Мои '].map(name=>groupOf(name,label=>ru[label]??label)),['electrical',ru['Electrical logging'].toLowerCase()==='электрический каротаж'?'electrical':'электрический каротаж','Мои']);
});

const force={code:'kgf/cm² = 98066.5 Pa',spellings:['кгс/см2','KGF']},heavy={code:'lbg = 119.826427 kg/m³',spellings:[]};
const equipped=showIn(showIn(saveUnit(saveUnit(set,force),heavy),'dimensions','pressure',force.code),'quantities','porosity_fraction','fraction');

test('a set of the first version is read, and units with a display system are kept in a file',()=>{
  const {units,display,rocks,horizons,...old}=writeSet(set);
  assert.deepEqual(readSet({...old,version:1}),set);
  assert.deepEqual(readSetText(JSON.stringify(writeSet(equipped))),equipped);
  assert.deepEqual(compareSets(set,equipped),{added:4,changed:0,same:7,absent:0});
  assert.equal(entryState(equipped,'porosity_fraction'),'changed');
  assert.deepEqual(restoreEntry(equipped,'porosity_fraction').display.quantities,{});
});

test('a unit that is taken, empty or repeated is refused with a translated reason',()=>{
  const refused=(action,message)=>assert.throws(action,error=>{assert.match(error.message,message);assert.ok(ru[error.message],error.message);return true;});
  for(const [code,message] of [['bar = 2 Pa',/already means/],['BAR = 2 Pa',/already means/],['mPa = 2 Pa',/already means/],['x = 0 Pa',/positive factor/],['barg = 100000 Pa + 101325',/positive factor/],['KGF/cm2 = 5 Pa',/repeated/]])refused(()=>saveUnit(equipped,{code,spellings:[]}),message);
  refused(()=>saveUnit(equipped,{code:'ata = 98066.5 Pa',spellings:['кгс/см²']}),/repeated/);
  refused(()=>showIn(set,'dimensions','pressure','m'),/does not fit/);
  refused(()=>showIn(set,'quantities','pressure_pa',force.code),/does not fit/);
});

test('files are understood through the spellings of an own unit, and the curve keeps its text with the factor',()=>{
  const named=addMnemonic(equipped,{name:'PRES',quantity:'pressure_pa'});
  assert.deepEqual(suggestCurve(named,'PRES','KGF/CM2').quantity,'pressure_pa');
  assert.equal(suggestCurve(set,'PRES','KGF/CM2'),undefined);
  assert.equal(curveUnit(named,'pressure_pa','kgf'),'kgf = 98066.5 Pa');
  assert.equal(curveUnit(named,'pressure_pa','psi'),'psi');
  assert.equal(curveUnit(named,'porosity_fraction','kgf'),undefined);
  assert.deepEqual(suggestColumn(named,'PRES, кгс/см²'),{quantity:'pressure_pa',unit:force.code,from:'set'});
  // A built-in name takes an own unit too.
  assert.deepEqual(suggestCurve(equipped,'RHOB','LBG').quantity,'bulk_density_kg_m3');
  assert.equal(suggestColumn(equipped,'RHOB [lbg]')?.unit,heavy.code);
});

test('a corrected factor makes another unit everywhere in the set, and a deleted one leaves no traces',()=>{
  const next=addMnemonic(equipped,{name:'P1',quantity:'pressure_pa',unit:force.code}),code='kgf/cm² = 98000 Pa',changed=saveUnit(next,{...force,code},force.code);
  assert.deepEqual([changed.display.dimensions.pressure,changed.mnemonics.at(-1).unit,changed.units.length],[code,code,2]);
  const without=removeUnit(next,force.code);
  assert.deepEqual([without.display.dimensions,without.units,without.mnemonics.length],[{},[heavy],next.mnemonics.length-1]);
  assert.deepEqual(readSet(writeSet(without)),without);
});

test('a project reads a display system without its set and refuses one that does not fit',()=>{
  assert.deepEqual(readDisplay(equipped.display),equipped.display);
  for(const wrong of [null,[],{dimensions:{}},{dimensions:{pressure:'m'},quantities:{}},{dimensions:{},quantities:{unknown:'m'}},{dimensions:{pressure:3},quantities:{}}])assert.equal(readDisplay(wrong),undefined,JSON.stringify(wrong));
});
