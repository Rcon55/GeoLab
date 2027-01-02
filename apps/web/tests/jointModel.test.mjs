import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaultJoint,jointChartSettings,jointCharts,jointCore,jointCoreTable,jointLacks,jointLog,jointMarks,jointTable,keepJoint,prepareJoint,suggestJoint} from '../src/models/jointModel.ts';
import {sourceIdentity} from '../src/explorerData.ts';
import {readJoint,readJointResult} from '../src/models/modelFile.ts';

const {cases}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/joint_log_model_cases.json',import.meta.url),'utf8')),[full,limited,pair]=cases,twoMinerals=cases.at(-1);
const t=text=>text,foot=1e-6/.3048,names=['gammaRay','density','neutron','slowness'];
/** The file keeps density in g/cm³, neutron porosity in percent and slowness in µs/ft. */
const units={gammaRay:['GR','GAPI',1,'gamma_ray_gapi'],density:['RHOB','G/CC',1000,'bulk_density_kg_m3'],neutron:['NPHI','%',.01,'neutron_porosity_fraction'],slowness:['DT','US/F',foot,'slowness_s_m']};
function log(given=full){
  const columns=names.filter(name=>given.input.logs[name]).map(name=>[...units[name],given.input.logs[name].values]),{resistivity}=given.input;
  if(resistivity)columns.push(['RT','OHMM',1,'resistivity_ohm_m',resistivity.values]);
  return {id:'log-1',name:'Well',fileName:'well.las',checksum:'abc',quantities:Object.fromEntries(columns.map(([,,,quantity],i)=>[i+1,quantity])),spectra:[],images:[],
    logs:{version:'2.0',well:'W',depthName:'DEPT',depthUnit:'m',depthsM:Float64Array.from({length:columns[0][4].length},(_,i)=>100+i),
      curves:columns.map(([name,unit,factor,,values],i)=>({position:i+1,name,unit,description:'',values:Float64Array.from(values,value=>value===null?NaN:value/factor),shape:[1],origin:'unknown'}))}};
}
const properties={mineral:defaultJoint.properties.mineral,rock:{gammaRay:'20',density:'2,65',neutron:'0',slowness:'55.5'},shale:{gammaRay:'140',density:'2.5',neutron:'0.35',slowness:'100'},fluid:{gammaRay:'0',density:'1',neutron:'1',slowness:'189'}};
const settings=(source,patch)=>({...suggestJoint(source),properties,water:{a:'1',m:'2',n:'2',waterResistivity:'0.1',shaleResistivity:'4'},confirmed:true,...patch});
const stored=(given=full,patch)=>{const source=log(given),own=settings(source,patch);return keepJoint(prepareJoint(source,own),given.result,source.id,own);};
const near=(own,wanted)=>own.forEach((value,i)=>wanted[i]===null?assert.equal(value,null):assert.ok(Math.abs(value-wanted[i])<=1e-9*Math.abs(wanted[i])+1e-15,i+': '+value+' '+wanted[i]));

test('single declared curves are taken and the numbers of the rock are left to the person',()=>{
  const own=suggestJoint(log());
  assert.deepEqual(own.curves,{gammaRay:1,density:2,neutron:3,slowness:4});
  assert.equal(own.resistivity,5);assert.equal(own.properties.rock.density,'');assert.equal(own.confirmed,false);
  const poor=log(pair);poor.quantities={1:'gamma_ray_gapi'};poor.logs.curves[1].unit='MV';
  assert.equal(jointLacks(log(pair)),0);assert.equal(jointLacks(poor),1);
});
test('a curve in an own unit gives the model the same numbers',()=>{
  const source=log(),own=log(),curve=own.logs.curves[1];
  // The factor of an own unit stands in its code.
  curve.unit='ρ₀ = 500 kg/m³';curve.values=curve.values.map(value=>value*2);
  const [usual,converted]=[source,own].map(file=>prepareJoint(file,settings(file)));
  assert.equal(converted.problem,undefined);assert.deepEqual(converted.input,usual.input);
});
test('depth plots follow the unit system of the workspace',()=>{
  const source=log(),result=stored(),core={choice:{sourceId:'core',wellField:'',well:'',field:'f'},factor:.01};
  for(const chart of jointCharts.filter(({kind})=>kind==='tracks'))for(const track of jointChartSettings('m',chart,source,result,{core}).get('tracks'))for(const view of [...track.curves,...track.core])assert.equal(view.unit,null);
});
test('the page names the first thing that is missing',()=>{
  const source=log(),problem=patch=>prepareJoint(source,settings(source,patch)).problem;
  assert.match(prepareJoint(undefined,defaultJoint).problem,/not loaded/);
  assert.match(problem({curves:{...defaultJoint.curves,gammaRay:1}}),/at least two logs/);
  assert.match(problem({curves:{...defaultJoint.curves,gammaRay:1,density:3}}),/Choose the curves/);
  assert.match(problem({errors:{...defaultJoint.errors,density:'0'}}),/Uncertainties/);
  assert.match(problem({properties:{...properties,shale:{...properties.shale,neutron:''}}}),/rock, shale and fluid/);
  assert.match(problem({properties:{...properties,shale:{...properties.shale,neutron:'35'}}}),/0\.3 and not 30/);
  assert.match(problem({largeMisfit:''}),/limit of misfit/);
  assert.match(problem({water:{...defaultJoint.water}}),/resistivity of water/);
  assert.match(problem({limit:true,resistivityError:''}),/Uncertainties/);
  assert.match(problem({confirmed:false}),/Confirm/);
  assert.equal(problem({}),undefined);
  // What is not used is not asked for.
  assert.equal(problem({resistivity:0,water:{...defaultJoint.water}}),undefined);
  assert.equal(problem({curves:{...settings(source).curves,slowness:0},properties:{...properties,shale:{...properties.shale,slowness:''}}}),undefined);
});
test('Core gets its own units',()=>{
  const source=log(limited),{input}=prepareJoint(source,settings(source,{limit:true}));
  for(const name of names){near(input.logs[name].values,limited.input.logs[name].values);near([input.logs[name].uncertainty],[limited.input.logs[name].uncertainty]);}
  for(const component of ['rock','shale','fluid'])near(names.map(name=>input.properties[component][name]),names.map(name=>limited.input.properties[component][name]));
  assert.deepEqual(input.resistivity,limited.input.resistivity);
});
test('the fingerprint follows what the calculation reads and nothing else',()=>{
  const source=log(),print=patch=>prepareJoint(source,settings(source,patch)).fingerprint,base=print({});
  for(const patch of [{limit:true},{resistivity:0},{largeMisfit:'5'},{from:'101'},{errors:{...defaultJoint.errors,density:'0.04'}},{curves:{...settings(source).curves,slowness:0}}])assert.notEqual(print(patch),base);
  assert.equal(print({resistivityError:'0.2'}),base);
});
test('the result is a table, curves in the units of the file and two depth plots',()=>{
  const source=log(),own=stored(),table=jointTable('chart-1','Joint',source,own,t),row=source.logs.depthsM.findIndex((_,i)=>full.result.misfit[i]!==null);
  assert.equal(table.table.headers.length,15);
  const cell=name=>Number(table.table.rows[row][table.table.headers.indexOf(name)]);
  assert.equal(cell('Density [g/cm³]'),Number((full.input.logs.density.values[row]/1000).toPrecision(7)));
  assert.ok(Math.abs(cell('Density, calculated [g/cm³]')-full.result.calculated.density[row]/1000)<1e-6);
  const made=jointLog('chart-1','Joint',source,own,t),at=name=>made.logs.curves.find(curve=>curve.name===name);
  assert.ok(Math.abs(at('NPHI_CALC').values[row]-full.result.calculated.neutron[row]*100)<1e-4);
  assert.equal(made.quantities[at('PHIE').position],'porosity_fraction');
  assert.ok(Number.isNaN(at('VSH').values[3]));
  const marks=jointMarks('chart-1',source,own);
  assert.deepEqual(marks.map(({position,value})=>[made.logs.curves[position-1].name,value]),[['Sw',1],['MISFIT',4]]);
  const tracks=chart=>jointChartSettings('chart-1',chart,source,own).get('tracks');
  assert.deepEqual(tracks(jointCharts[0]).map(({curves})=>curves.map(({position})=>made.logs.curves[position-1].name)),[['VSH','VROCK'],['PHIE'],['Sw'],['MISFIT']]);
  const check=tracks(jointCharts[1]);
  assert.equal(check.length,5);
  for(const {curves:[measured,calculated]} of check.slice(0,4)){assert.equal(measured.logId,'log-1');assert.equal(calculated.logId,'model:chart-1:log');assert.deepEqual(measured.scale,calculated.scale);}
  // Without a spare log there is no misfit, and without resistivity no saturation.
  const few=stored(pair),fewLog=log(pair);
  assert.deepEqual(jointChartSettings('chart-1',jointCharts[0],fewLog,few).get('tracks').length,2);
  assert.equal(jointMarks('chart-1',fewLog,few).length,0);
});
test('the second mineral and the check of every log reach Core and come back in the units of the file',()=>{
  const source=log(twoMinerals),feldspar={gammaRay:'220',density:'2.52',neutron:'0',slowness:'69'},patch={mineral:true,check:true,limit:true,properties:{...properties,mineral:feldspar}},own=stored(twoMinerals,patch);
  const problem=change=>prepareJoint(source,settings(source,{...patch,...change})).problem;
  assert.match(problem({properties:{...patch.properties,mineral:{...feldspar,slowness:''}}}),/second mineral/);
  assert.match(problem({curves:{...settings(source).curves,slowness:0,neutron:0}}),/at least three logs/);
  const {input,fingerprint}=prepareJoint(source,settings(source,patch));
  near(names.map(name=>input.properties.mineral[name]),names.map(name=>twoMinerals.input.properties.mineral[name]));
  assert.equal(input.check,true);assert.notEqual(fingerprint,prepareJoint(source,settings(source,{...patch,check:false})).fingerprint);
  // Three logs hold two minerals, and nothing is left for the check.
  assert.equal('check' in prepareJoint(source,settings(source,{...patch,curves:{...settings(source).curves,slowness:0}})).input,false);
  // What is off changes neither the input nor the fingerprint.
  const off=prepareJoint(source,settings(source,{limit:true,properties:patch.properties}));
  assert.equal('mineral' in off.input.properties,false);assert.equal(off.fingerprint,prepareJoint(source,settings(source,{limit:true})).fingerprint);
  const row=own.result.misfit.findIndex(value=>value!==null),{table}=jointTable('m','Joint',source,own,t),cell=name=>Number(table.rows[row][table.headers.indexOf(name)]);
  assert.ok(Math.abs(cell('Second mineral')-twoMinerals.result.mineral[row])<1e-6);
  assert.ok(Math.abs(cell('Density, predicted [g/cm³]')-twoMinerals.result.checks[1].predicted[row]/1000)<1e-6);
  const made=jointLog('m','Joint',source,own,t),chart=jointChartSettings('m',jointCharts[2],source,own).get('tracks');
  assert.deepEqual(chart.map(({curves})=>curves.map(({logId,position})=>(logId==='log-1'?source:made).logs.curves[position-1].name)),[['GR','GR_PRED'],['RHOB','RHOB_PRED'],['NPHI','NPHI_PRED'],['DT','DT_PRED'],['MISFIT']]);
  const copy=JSON.parse(JSON.stringify(own));assert.deepEqual(readJointResult(copy,source),own);
  for(const change of [item=>{delete item.result.mineral;},item=>item.result.mineral.pop(),item=>{item.result.checks[0].log='other';},item=>item.result.checks[0].predicted.pop(),item=>{delete item.input.properties.mineral;}]){
    const item=JSON.parse(JSON.stringify(own));change(item);assert.throws(()=>readJointResult(item,source),/damaged/);}
});
test('a curve keeps its place when another one is switched off',()=>{
  const place=(given,patch)=>jointLog('m','Joint',log(given),stored(given,patch),t).logs.curves.map(({name})=>name).filter((_,i)=>i<5);
  assert.deepEqual(place(pair),place(full));assert.deepEqual(place(twoMinerals,{mineral:true,properties:{...properties,mineral:{gammaRay:'220',density:'2.52',neutron:'0',slowness:'69'}}}),place(full));
});
test('results of the first version open without the second mineral',()=>{
  const source=log(),old=JSON.parse(JSON.stringify(stored()));delete old.result.mineral;
  assert.equal(readJointResult(old,source).result.mineral,null);
  const choices=JSON.parse(JSON.stringify(settings(source)));delete choices.mineral;delete choices.check;delete choices.properties.mineral;
  assert.deepEqual(readJoint(choices),{...settings(source),properties:{...properties,mineral:defaultJoint.properties.mineral}});
});
test('core is placed by the match and compared with effective porosity',()=>{
  const source=log(),own=stored(),row=full.result.porosity.findIndex(value=>value!==null),depth=100+row,value=full.result.porosity[row]*100;
  const table={headers:['Well','Depth','Porosity'],rows:[['W',String(depth+.4),String(value-2)],['W','5000','10']]},id='core-1';
  const core={id,name:'Core',kind:'local',local:{id,name:'Core',table,decimal:'.',units:{1:{quantity:'depth_m',unit:'m'},2:{quantity:'porosity_fraction',unit:'%'}},identity:sourceIdentity(id,table,null,{})}};
  const choice={sourceId:id,wellField:core.local.identity.fields[0],well:'W',field:core.local.identity.fields[2]},comparison=jointCore(core,choice,source,own,at=>at-.4);
  assert.deepEqual([comparison.pairs.length,comparison.outside],[1,1]);assert.ok(Math.abs(comparison.median-.02)<1e-6);
  assert.equal(comparison.pairs[0].logDepth,depth);assert.equal(comparison.pairs[0].depth,depth+.4);
  const made=jointCoreTable('m','Joint',comparison,t);
  assert.ok(Math.abs(Number(made.table.table.rows[0][4])-2)<1e-4);assert.equal(made.table.identity.rows[0],comparison.pairs[0].ref);
  // The plot of volumes takes core beside porosity, and the chain stands on the same tracks.
  const plot=jointChartSettings('m',jointCharts[0],source,own,{core:{choice,factor:.01}});
  assert.deepEqual(plot.get('tracks')[1].core.map(({field,scale})=>[field,scale.left]),[[choice.field,50]]);assert.equal(plot.get('link').well,'W');
  const beside=jointChartSettings('m',{title:'With the chain',kind:'tracks',part:'chain',chain:'c'},source,own,{chain:{porosity:'p',saturation:'s'}}).get('tracks');
  assert.deepEqual(beside.map(({curves})=>curves.map(({logId,position})=>logId+position)),[['model:m:log1'],['model:m:log2','model:p:log2'],['model:m:log4','model:s:log1'],['model:m:log5']]);
});
test('a project file gives the same model, and a damaged one is refused',()=>{
  const copy=value=>JSON.parse(JSON.stringify(value));
  for(const [given,patch] of [[full],[limited,{limit:true}],[pair]]){
    const source=log(given),own=stored(given,patch);
    assert.deepEqual(readJointResult(copy(own),source),own);
    assert.deepEqual(readJoint(copy(settings(source,patch))),settings(source,patch));
    assert.equal(readJointResult(copy(own),undefined),undefined);
  }
  const source=log(limited),broken=change=>{const item=copy(stored(limited,{limit:true}));change(item);return ()=>readJointResult(item,source);};
  for(const change of [item=>item.result.rock.pop(),item=>{item.input.curves.density=1;},item=>{delete item.input.curves.density;},item=>{item.input.start=20;},item=>{item.result.worst='other';},
    item=>{item.result.misfit=null;},item=>{delete item.result.saturation;},item=>{delete item.result.porosityWithoutLimit;},item=>{item.input.uncertainties.neutron=0;},item=>{item.result.calculated.neutron[0]='x';},item=>{item.input.properties.shale.density=null;},item=>{item.input.resistivity.parameters.n=0;}])
    assert.throws(broken(change),/damaged/);
  assert.throws(()=>readJoint({...settings(source),limit:'yes'}),/damaged/);
});
