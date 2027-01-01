import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classRange,classSubsets,compareSubsets,keepPermeability,permeabilityChartSettings,permeabilityCharts,permeabilityTable,preparePermeability,readCore,readLimits,suggestFlow,suggestPermeability} from '../src/models/permeabilityModel.ts';
import {readPermeability,readPermeabilityResult} from '../src/models/modelFile.ts';
import {subsetMembers,subsetScope} from '../src/subsets.ts';
import {sourceIdentity} from '../src/explorerData.ts';
import {copyChart,createChart,noCharts} from '../src/workspace/screens.ts';

const MD=9.869233e-16,t=text=>text;
const {cases}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/core_permeability_cases.json',import.meta.url),'utf8')),[{input,result}]=cases,r35=cases.find(item=>item.input.equation==='r35');
const {rows}=input,show=value=>value===null?'':String(value);
/** The fixture as a table in percent and mD. */
function core(patch=row=>row){
  const table={headers:['Sample','Well','Condition','phi','k','Depth'],rows:rows.sample.map((_,i)=>patch([show(rows.sample[i]),rows.well[i],rows.condition[i],show(rows.porosity[i]===null?null:rows.porosity[i]*100),show(rows.permeability[i]===null?null:rows.permeability[i]/MD),String(1000+i)]))};
  const local={id:'core',name:'core.csv',decimal:'.',table,units:{3:{quantity:'porosity_fraction',unit:'%'},4:{quantity:'absolute_permeability_m2',unit:'mD'},5:{quantity:'depth_m',unit:'m'}},identity:sourceIdentity('core',table,null,{})};
  return {id:'core',name:'core.csv',kind:'local',local};
}
const settings=(source,patch={})=>({...suggestPermeability(source),condition:'800 psi',limits:'0,6; 2',confirmed:true,...patch});
const prepare=(source,patch,members)=>{const own=settings(source,patch);return preparePermeability(source,own,readCore(source,own,members));};
const stored=source=>keepPermeability(prepare(source),result);

test('columns are suggested by quantities and names, and Core gets SI units',()=>{
  const source=core(),own=suggestPermeability(source),fields=source.local.identity.fields;
  assert.deepEqual(own.roles,{sample:fields[0],well:fields[1],condition:fields[2],porosity:fields[3],permeability:fields[4],depth:fields[5]});
  const prepared=prepare(source);
  assert.equal(prepared.problem,undefined);
  assert.deepEqual(prepared.input.rows.sample,rows.sample);
  for(const key of ['porosity','permeability'])prepared.input.rows[key].forEach((value,index)=>rows[key][index]===null?assert.equal(value,null):assert.ok(Math.abs(value-rows[key][index])<=1e-12*rows[key][index]));
  assert.deepEqual(prepared.input.limits.map(value=>Number(value.toPrecision(3))),[6e-7,2e-6]);
  assert.equal(prepare(source,{},new Set(source.local.identity.rows.slice(0,3))).input.rows.sample.length,3);
});

test('the page names the first thing that is missing',()=>{
  const source=core(),problem=patch=>prepare(source,patch).problem;
  assert.match(preparePermeability(undefined,settings(source),readCore(source,settings(source))).problem,/not loaded/);
  assert.match(problem({roles:{...settings(source).roles,porosity:''}}),/Choose the columns/);
  assert.match(problem({condition:''}),/one test condition/);
  assert.match(problem({limits:'a'}),/numbers/);
  assert.match(problem({limits:' '}),/Enter the limits of/);
  assert.match(problem({limits:'1 2 3 4 5 6 7 8'}),/seven/);
  assert.match(problem({limits:'2; 1'}),/go up/);
  assert.match(problem({limits:'0; 1'}),/positive/);
  assert.match(problem({confirmed:false}),/Confirm/);
  // Rock types can be asked for before there are limits.
  assert.ok(prepare(source,{limits:'',confirmed:false}).data);
  assert.equal(prepare(source,{condition:''}).data,undefined);
  assert.deepEqual(readLimits('0,5; 1.2;3'),[.5,1.2,3]);
  assert.notEqual(prepare(source).fingerprint,prepare(source,{limits:'0.6; 3'}).fingerprint);
  assert.equal(prepare(source).fingerprint,prepare(source,{limits:'0.60 2.0'}).fingerprint);
});

test('tables and lines keep their fields and share rows with the source',()=>{
  const source=core(),own=stored(source),{table,lines,marks}=permeabilityTable('chart-1','Model',own,t);
  assert.equal(table.table.headers.length,10);
  const used=result.samples[0];
  assert.equal(table.identity.rows[0],source.local.identity.rows[used.row]);
  assert.deepEqual(table.table.rows[0].slice(0,2),[used.sample,'Class '+(used.class+1)]);
  assert.equal(Number(table.table.rows[0][9]),1000+used.row);
  assert.deepEqual(lines.map(line=>line.id),['class-0','class-1','class-2','straight','slope-0','slope-1','slope-2','equal']);
  assert.ok(Math.abs(lines[0].points[0][0]-result.classes[0].porosity[0]*100)<1e-9);
  assert.deepEqual(marks.map(mark=>[mark.column,Number(mark.value.toPrecision(3))]),[[6,.6],[6,2]]);
  // The same field has the same identity without a well and a depth.
  const bare=permeabilityTable('chart-1','Model',{...own,depths:own.depths.map(()=>null)},t).table;
  assert.deepEqual(bare.identity.fields,table.identity.fields.slice(0,9));
  const kept=permeabilityChartSettings('chart-1',permeabilityCharts.fzi[0]);
  assert.deepEqual(kept.get('axes'),{x:table.identity.fields[2],y:table.identity.fields[3],logX:false,logY:true});
  assert.equal(permeabilityChartSettings('chart-1',permeabilityCharts.fzi[2]).get('xScale'),'log');
  assert.deepEqual([{from:null,to:5e-7},{from:5e-7,to:2e-6},{from:2e-6,to:null}].map(item=>classRange(item,value=>value.toPrecision(2))),['<0.50','0.50–2.0','≥2.0']);
});

test('subsets hold the samples of one class and say when they no longer do',()=>{
  const source=core(),own=stored(source),make=(from=own)=>classSubsets(source,settings(source),from,number=>'FZI '+(number+1)).subsets,made=make();
  assert.deepEqual(made.map(item=>item.name),['FZI 1','FZI 2','FZI 3']);
  for(const {class:number,filters} of made){
    const ids=subsetMembers(subsetScope(source),filters).ids;
    own.refs.forEach((ref,index)=>assert.equal(ids.has(ref),result.samples[index].class===number));
    // Another test condition of the same samples stays out.
    assert.ok([...ids].every(ref=>rows.condition[source.local.identity.rows.indexOf(ref)]==='800 psi'));
  }
  const saved=made.map(({class:number,...item})=>({...item,id:'s'+number,sourceId:'core'})),ids=['s0','s1','s2'];
  assert.equal(compareSubsets([],saved,make()),'none');
  assert.equal(compareSubsets(ids,[],make()),'none');
  assert.equal(compareSubsets(ids,saved,make()),'same');
  assert.equal(compareSubsets(ids,saved.slice(1),make()),'different');
  const moved={...own,result:{...result,samples:result.samples.map((item,index)=>index?item:{...item,class:(item.class+1)%3})}};
  assert.equal(compareSubsets(ids,saved,make(moved)),'different');
});

test('one name in two wells is refused when conditions would mix the classes',()=>{
  const places=new Map(result.samples.slice(0,4).map(({row},index)=>[row,index])),source=core();
  // A1 and B2 are one class, A2 is another one.
  const names=[['1','A'],['2','B'],['2','A']];
  source.local.table.rows.forEach((row,index)=>{const at=places.get(index);if(names[at])[row[0],row[1]]=names[at];});
  const own=keepPermeability(prepare(source),{...result,samples:result.samples.slice(0,3).map((item,index)=>({...item,class:index===2?1:0}))});
  const {subsets,problem}=classSubsets(source,settings(source),own,String);
  assert.deepEqual(subsets,[]);assert.match(problem,/several wells/);
});

test('a published sample with two different values gives both of them to Core',()=>{
  const sample=(id,label)=>({dataset_id:'d',version:'1',sample_id:id,original_sample_label:label,well_id:'W',depth_m:10});
  const row=(id,property,value,experiment='e-'+id)=>({...sample(id,'A'),measurement_id:id+property+value,series_id:property,replicate_index:0,experiment_id:experiment,property_code:property,unit_code:property==='porosity'?'1':'m2',value,method_code:'core',quality_flag:'accepted',step_id:'1',cycle_index:null,branch:null,effective_condition_set_id:null});
  const scientific={experiments:['a','b','a2'].map(id=>({...sample(id[0]),experiment_id:'e-'+id,branch:null})),conditions:[],fluids:[],samples:[sample('a','A'),sample('b','A'),sample('c','C')],results:[row('a','porosity',.2),row('a','absolute_permeability',1e-14),row('a','absolute_permeability',2e-14,'e-a2'),row('b','porosity',.1),row('b','absolute_permeability',3e-14)]};
  const source={id:'p',name:'P',kind:'public',scientific},own=suggestPermeability(source);
  assert.ok(own.roles.porosity&&own.roles.permeability);
  const read=readCore(source,own);
  assert.deepEqual(read.rows.sample,['A','A','A · 2','C']);
  assert.deepEqual(read.rows.permeability,[1e-14,2e-14,3e-14,null]);
  assert.deepEqual(read.rows.porosity,[.2,.2,.1,null]);
  assert.equal(preparePermeability(source,{...own,limits:'1',confirmed:true},read).problem,undefined);
});

test('a file with damaged settings or results is refused, and a copy makes its own subsets',()=>{
  const source=core(),own=stored(source),saved=settings(source,{subsets:['s1','']}),copy=value=>JSON.parse(JSON.stringify(value));
  assert.deepEqual(readPermeability(copy(saved)),saved);
  assert.deepEqual(readPermeabilityResult(copy(own),'fzi'),copy(own));
  for(const patch of [{equation:'x'},{limits:5},{subsets:Array(9).fill('')},{confirmed:'yes'}])assert.throws(()=>readPermeability({...copy(saved),...patch}));
  const broken=change=>{const value=copy(own);change(value);assert.throws(()=>readPermeabilityResult(value,'fzi'));};
  broken(value=>value.refs.pop());
  broken(value=>{value.depths[0]='1';});
  broken(value=>{value.result.samples[0].class=9;});
  broken(value=>{value.result.samples[0].rqi=null;});
  broken(value=>{value.result.classes[1].from=null;});
  broken(value=>{value.result.classes[0].line=[[1]];});
  broken(value=>{value.result.straight={};});
  const charts=createChart(noCharts,{id:'chart-1',kind:'permeability',sourceId:'core',permeability:saved});
  assert.deepEqual(copyChart(charts,'chart-1',{id:'chart-2',name:''}).items[1].permeability.subsets,[]);
});

test('R35 asks for the kind of permeability and draws its own fields',()=>{
  const source=core(),own={...suggestPermeability(source,'r35'),condition:'800 psi',limits:'0.1; 0.5; 2; 10',confirmed:true},read=readCore(source,own);
  assert.equal(own.flow,'');
  assert.match(preparePermeability(source,own,read).problem,/kind of permeability/);
  const prepared=preparePermeability(source,{...own,flow:'air'},read);
  assert.deepEqual([prepared.input.equation,prepared.input.permeabilityKind],['r35','air']);
  assert.notEqual(prepared.fingerprint,preparePermeability(source,{...own,flow:'klinkenberg'},read).fingerprint);
  for(const [name,flow] of [['k Klinkenberg, mD','klinkenberg'],['Permeability gas (mD)','air'],['Кпр газ','air'],['Gasoline',''],['k','']]){
    source.local.table.headers[4]=name;
    assert.equal(suggestFlow(source,own.roles.permeability),flow,name);
  }
  const stored=keepPermeability(prepared,r35.result),{table,lines,marks}=permeabilityTable('chart-1','Model',stored,t),fields=table.identity.fields;
  // The axis of a saved chart is found by its identity, and lines and limits by the place in the table.
  const settings=permeabilityChartSettings('chart-1',permeabilityCharts.r35[1]);
  assert.equal(settings.get('column').field,fields[marks[0].column]);
  assert.match(table.table.headers[marks[0].column],/^R35/);
  assert.equal(marks.length,4);
  assert.ok(!table.table.headers.some(name=>/FZI|RQI/.test(name)));
  const equal=lines.find(line=>line.id==='equal');
  assert.equal(fields[equal.y],permeabilityChartSettings('chart-1',permeabilityCharts.r35[2]).get('axes').y);
  assert.ok(!lines.some(line=>line.id.startsWith('slope')));
  const copy=value=>JSON.parse(JSON.stringify(value));
  assert.deepEqual(readPermeabilityResult(copy(stored),'r35'),copy(stored));
  assert.throws(()=>readPermeabilityResult(copy(stored),'fzi'));
});

test('a file of the first release, without an equation in the result, opens',()=>{
  const source=core(),own=JSON.parse(JSON.stringify(stored(source))),{flow:_,...saved}=settings(source);
  delete own.result.equation;delete own.result.permeabilityKind;
  assert.equal(readPermeabilityResult(own,'fzi').refs.length,own.refs.length);
  assert.equal(readPermeability(saved).flow,'');
  assert.equal(prepare(source).fingerprint,prepare(source,{flow:'air'}).fingerprint);
});
