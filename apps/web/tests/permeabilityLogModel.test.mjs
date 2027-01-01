import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {coreOverlay,defaultPermeabilityLog,keepPermeabilityLog,permeabilityLog,permeabilityLogChartSettings,permeabilityLogCharts,permeabilityLogTable,preparePermeabilityLog,suggestPermeabilityLog} from '../src/models/permeabilityLogModel.ts';
import {readPermeabilityLog,readPermeabilityLogResult} from '../src/models/modelFile.ts';
import {sourceIdentity} from '../src/explorerData.ts';
import {dependentModels} from '../src/workspace/screens.ts';

const {cases}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/core_permeability_cases.json',import.meta.url),'utf8')),{input:curve,result}=cases.find(({input})=>input.task==='curve');
const t=text=>text,MD=9.869233e-16,count=curve.porosity.length;
const log=()=>({id:'log-1',name:'Well',fileName:'well.las',checksum:'abc',quantities:{1:'porosity_fraction'},spectra:[],images:[],
  logs:{version:'2.0',well:'W',depthName:'DEPT',depthUnit:'m',depthsM:Float64Array.from({length:count},(_,i)=>100+i),curves:[
    {position:1,name:'PHI',unit:'%',description:'',values:Float64Array.from(curve.porosity,value=>value===null?NaN:value*100),shape:[1],origin:'file'}]}});
const limits={from:.6e-6,to:2e-6},classes=[{from:null,to:.6e-6,mean:null,porosity:null},{...limits,mean:curve.mean,porosity:curve.classPorosity}];
const given=()=>({equation:'fzi',classes}),supply=(model,what)=>({fingerprint:model+what,values:new Float64Array(count).fill(what==='total'?.3:.2)});
const settings=patch=>({...defaultPermeabilityLog,core:'model:core',class:limits,porosity:'curve:1',confirmed:true,...patch});
const prepare=(patch,from=supply,core=given)=>preparePermeabilityLog(log(),settings(patch),from,core);
const stored=()=>keepPermeabilityLog(prepare({}),result,'log-1',settings({}));

test('only a single model is taken and the class is left to the person',()=>{
  assert.deepEqual(suggestPermeabilityLog(['a'],['b','c']),{...defaultPermeabilityLog,core:'model:a'});
});
test('the page names the first thing that is missing',()=>{
  const problem=(...given)=>prepare(...given).problem;
  assert.match(problem({core:''}),/Choose the permeability model/);
  assert.equal(problem({},supply,()=>({problem:'waits'})),'waits');
  assert.match(problem({class:null}),/Choose the class of/);
  // A moved limit makes another class, and an empty class has no line.
  assert.match(problem({class:{from:.6e-6,to:3e-6}}),/no such class/);
  assert.match(problem({class:{from:null,to:.6e-6}}),/no such class/);
  assert.match(problem({porosity:''}),/where porosity/);
  assert.match(problem({from:'109',to:'101'}),/shallower/);
  assert.match(problem({from:'103',to:'103.5'}),/no readings/);
  assert.match(problem({confirmed:false}),/Confirm/);
  assert.equal(problem({}),undefined);
});
test('Core gets porosity as a fraction and the line of the class',()=>{
  const {input,number}=prepare({});
  assert.equal(number,1);
  assert.deepEqual({...input,porosity:undefined},{equation:'fzi',mean:curve.mean,classPorosity:curve.classPorosity,porosity:undefined});
  input.porosity.forEach((value,index)=>curve.porosity[index]===null?assert.equal(value,null):assert.ok(Math.abs(value-curve.porosity[index])<1e-12));
  const print=(patch,...rest)=>prepare({porosity:'model:p',...patch},...rest).fingerprint;
  assert.equal(prepare({porosity:'model:p'}).input.porosity[0],.2);assert.equal(prepare({porosity:'model:p',pores:'total'}).input.porosity[0],.3);
  assert.notEqual(print({}),print({pores:'total'}));
  assert.notEqual(print({}),print({},supply,()=>({equation:'fzi',classes:classes.map(item=>({...item,mean:item.mean&&2*item.mean}))})));
  assert.notEqual(print({}),print({},(model,what)=>({...supply(model,what),fingerprint:'new'})));
});
test('depths outside the class are marked in the table and make a curve of their own',()=>{
  const own=stored(),table=permeabilityLogTable('m','K',log(),own,t),curves=permeabilityLog('m','K',log(),own,t).logs.curves,marks=table.table.rows.map(row=>row[3]);
  assert.equal(marks.filter(mark=>mark==='below').length,result.belowClass);assert.equal(marks.filter(mark=>mark==='above').length,result.aboveClass);
  assert.ok(result.belowClass&&result.aboveClass);
  assert.ok(Math.abs(Number(table.table.rows[0][2])*MD/result.permeability[0]-1)<1e-6);
  assert.equal(curves[1].values.filter(value=>!Number.isNaN(value)).length,result.belowClass+result.aboveClass);
  assert.deepEqual(curves.map(item=>item.origin),['derived','derived']);
});
test('the depth plot has a logarithmic scale shared with core',()=>{
  const table={headers:['Sample','MD','phi','k'],rows:[['A','101','20','100']]},core={id:'core',name:'core.csv',decimal:'.',table,identity:sourceIdentity('core',table,null,{})};
  core.units={1:{quantity:'depth_m',unit:'m'},2:{quantity:'porosity_fraction',unit:'%'},3:{quantity:'absolute_permeability_m2',unit:'mD'}};
  const source={id:'core',name:'core.csv',local:core},overlay=coreOverlay(source,{porosity:'',permeability:''}),link={sourceId:'core',wellField:'',well:''};
  assert.equal(coreOverlay({...source,local:{...core,units:{}}},{porosity:'',permeability:''}),undefined);
  const kept=permeabilityLogChartSettings('m',permeabilityLogCharts[0],log(),stored(),{link,overlay}),[pores,flow]=kept.get('tracks');
  assert.deepEqual(pores.curves[0].scale,{left:50,right:0,log:false});assert.ok(Math.abs(pores.core[0].scale.left-50)<1e-9);
  assert.ok(flow.curves[0].scale.log&&flow.core[0].scale.log);assert.ok(Math.abs(flow.core[0].scale.left/flow.curves[0].scale.left-1)<1e-9);
  assert.equal(kept.get('link'),link);
  assert.equal(permeabilityLogChartSettings('m',permeabilityLogCharts[0],log(),stored()).get('tracks')[1].core.length,0);
});
test('a project returns the calculation and refuses a damaged one',()=>{
  const copy=value=>JSON.parse(JSON.stringify(value)),own=settings({well:{sourceId:'core',wellField:'',well:''}}),value=stored();
  assert.deepEqual(readPermeabilityLog(copy(own)),own);assert.deepEqual(readPermeabilityLog(copy(defaultPermeabilityLog)),defaultPermeabilityLog);
  assert.deepEqual(readPermeabilityLogResult(copy(value),log()),copy(value));
  assert.equal(readPermeabilityLogResult(copy(value),{...log(),id:'other'}),undefined);
  for(const change of [item=>item.result.permeability.push(1),item=>item.result.permeability[0]='1',item=>item.input.classPorosity=[1],item=>item.input.porosity='curve:7',item=>item.input.class={from:null,to:null},item=>item.result.summary.p10=0,item=>item.result.equation='toString',item=>item.input.number=9]){
    const broken=copy(value);change(broken);assert.throws(()=>readPermeabilityLogResult(broken,log()),/damaged/);
  }
  for(const patch of [{class:{from:'1',to:null}},{pores:'dry'},{core:'x'}])assert.throws(()=>readPermeabilityLog({...copy(own),...patch}),/damaged/);
});
test('models that feed the curve are known before they are deleted',()=>{
  const items=[{id:'k',kind:'permeabilityLog',permeabilityLog:settings({porosity:'model:p'})}];
  assert.deepEqual(['core','p','x'].map(id=>dependentModels({items,last:{}},id).length),[1,1,0]);
});
