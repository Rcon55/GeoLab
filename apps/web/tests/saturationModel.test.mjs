import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSaturation,keepSaturation,prepareSaturation,prepareWater,saturationChartSettings,saturationCharts,saturationLog,saturationMarks,saturationTable,suggestSaturation} from '../src/models/saturationModel.ts';
import {readSaturation,readSaturationResult} from '../src/models/modelFile.ts';
import {selectedDepths} from '../src/logs/trackModel.ts';
import {dependentModels} from '../src/workspace/screens.ts';

const t=text=>text,near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9*Math.max(1,Math.abs(b)),`${a} ${b}`);
const curve=(position,name,unit,values)=>({position,name,unit,description:'',values:Float64Array.from(values),shape:[1],origin:'file'});
/** Depths rise by one metre from 100 m. */
const log=(quantities={1:'resistivity_ohm_m',2:'porosity_fraction',3:'shale_volume_fraction'})=>({id:'log-1',name:'Well',fileName:'well.las',checksum:'abc',quantities,spectra:[],images:[],
  logs:{version:'2.0',well:'W',depthName:'DEPT',depthUnit:'m',depthsM:Float64Array.from({length:5},(_,i)=>100+i),curves:[
    curve(1,'RT','ohmm',[10,5,NaN,20,40]),curve(2,'PHIT','%',[20,25,20,NaN,10]),curve(3,'VSH','%',[20,10,0,50,NaN])]}});
const settings=(patch={})=>({...defaultSaturation,resistivity:1,porosity:'curve:2',shale:'curve:3',confirmed:true,...patch,values:{...defaultSaturation.values,waterResistivity:'0,1',shaleResistivity:'4',...patch.values}});
const supply=(model,what)=>({fingerprint:model+what,values:new Float64Array(5).fill(what==='total'?.3:what==='effective'?.25:.1)});
const prepare=(patch,from=supply,source=log())=>prepareSaturation(source,settings(patch),from);
const result=(saturation,equation='archie')=>({version:'water-saturation-1',equation,saturation,used:3,aboveOne:1,excludedCounts:{missing_porosity:1},summary:{p10:.3,median:.5,p90:1.2}});
const stored=(patch={},values=[.5,.4,null,null,1.5])=>{const source=log(),own=settings(patch);return keepSaturation(prepareSaturation(source,own,supply),result(values,own.equation),source.id,own);};

test('only clear inputs are taken',()=>{
  const own=suggestSaturation(log(),['chart-2'],['chart-1','chart-3']);
  assert.deepEqual([own.resistivity,own.porosity,own.shale,own.equation,own.confirmed],[1,'model:chart-2','','archie',false]);
  assert.equal(suggestSaturation(log({}),[],[]).resistivity,0);
});

test('the page names the first thing that is missing',()=>{
  const problem=(patch,from)=>prepare(patch,from).problem;
  assert.match(prepareSaturation(undefined,settings(),supply).problem,/not loaded/);
  assert.match(problem({resistivity:2}),/Choose the resistivity/);
  assert.match(problem({porosity:''}),/where porosity/);
  assert.equal(problem({porosity:'model:chart-2'},()=>({problem:'waits'})),'waits');
  assert.match(problem({equation:'simandoux',shale:''}),/where shale volume/);
  assert.equal(problem({shale:''}),undefined);
  assert.match(problem({values:{waterResistivity:''}}),/resistivity of water/);
  assert.match(problem({values:{m:''}}),/a, m and n/);
  assert.match(problem({values:{n:'0'}}),/positive/);
  assert.match(problem({equation:'simandoux',values:{shaleResistivity:''}}),/resistivity of shale/);
  assert.equal(problem({values:{shaleResistivity:''}}),undefined);
  assert.match(problem({from:'101.5',to:'103.5'}),/both resistivity and porosity/);
  assert.match(problem({confirmed:false}),/Confirm/);
});

test('Archie takes total porosity and Simandoux the effective one with shale',()=>{
  const clean=prepare({porosity:'model:p',shale:'model:s'}).input,shaly=prepare({porosity:'model:p',shale:'model:s',equation:'simandoux'}).input;
  assert.deepEqual([clean.porosity[0],clean.shaleVolume,clean.parameters.shaleResistivity],[.3,undefined,undefined]);
  assert.deepEqual([shaly.porosity[0],shaly.shaleVolume[0],shaly.parameters],[.25,.1,{a:1,m:2,n:2,waterResistivity:.1,shaleResistivity:4}]);
  const file=prepare({equation:'simandoux'});
  // Shale volume ends at 103 m.
  assert.deepEqual([file.range,file.input.resistivity],[{from:100,to:103},[10,5,null,20]]);
  near(file.input.porosity[0],.2);near(file.input.shaleVolume[1],.1);
  const print=(patch,from)=>prepare({porosity:'model:p',...patch},from).fingerprint;
  assert.equal(print({}),print({shale:'model:other',values:{shaleResistivity:'9',n:'2.0'}}));
  assert.notEqual(print({}),print({equation:'simandoux'}));
  assert.notEqual(print({}),print({},(model,what)=>({...supply(model,what),fingerprint:'new'})));
});

test('the hint takes total porosity of a named interval and leaves shale out',()=>{
  const water={from:'100',to:'101',shale:'0.15'},hint=(patch,shale)=>prepareWater(log(),settings({porosity:'model:p',water,...patch}),supply,shale);
  assert.deepEqual(hint({},'curve:3').input,{resistivity:[10,5],porosity:[.3,.3],shaleVolume:[.2,.1],shaleLimit:.15,parameters:{a:1,m:2}});
  assert.equal(hint({}).input.shaleVolume,undefined);
  assert.equal(hint({equation:'simandoux',shale:'model:s'}).input.porosity[0],.3);
  assert.match(hint({water:{...water,to:''}}).problem,/both depths/);
  assert.match(hint({water:{...water,shale:'2'}},'curve:3').problem,/from 0 to 1/);
  assert.match(hint({water:{...water,from:'200',to:'300'}}).problem,/no readings/);
});

test('the table marks values above one and its rows lead to the depths of the file',()=>{
  const source=log(),{table,lines}=saturationTable('chart-1','Sw 1',source,stored(),t);
  assert.deepEqual(table.table.headers,['Depth [m]','Resistivity [Ω·m]','Total porosity φt','Water saturation Sw','Above one']);
  assert.deepEqual([table.table.rows[0],table.table.rows[4]],[['100','10','0.2','0.5',''],['104','40','0.1','1.5','yes']]);
  assert.deepEqual(selectedDepths([table.identity.rows[0],table.identity.rows[4],'other'],source),[100,104]);
  assert.deepEqual(selectedDepths(table.identity.rows,{...source,id:'log-2'}),[]);
  // Sw = 1 at a porosity of 0.20 and Rw = 0.1 is a resistivity of 2.5.
  near(lines[0].points.find(([,porosity])=>porosity===.2)[0],2.5);near(lines[1].points.find(([,porosity])=>porosity===.2)[0],10);
  const made=saturationLog('chart-1','Sw 1',source,stored(),t).logs.curves[0];
  assert.deepEqual([...made.values].map(value=>Number.isNaN(value)?null:value),[.5,.4,null,null,1.5]);
  assert.deepEqual(saturationMarks('chart-1',stored()).map(({logId,value})=>[logId,value]),[['model:chart-1:log',1]]);
});

test('the depth plot shows the whole chain',()=>{
  const tracks=(own,chain)=>saturationChartSettings('chart-3',saturationCharts[0],log(),own,chain).get('tracks').map(track=>track.curves.map(({logId,position})=>logId+' '+position));
  assert.deepEqual(tracks(stored(),{}),[['log-1 1'],['log-1 2'],['model:chart-3:log 1']]);
  const porosity={id:'chart-2',stored:{input:{curves:{density:2},shale:'model:chart-1'}}},shale={id:'chart-1',stored:{input:{curve:3}}};
  assert.deepEqual(tracks(stored({porosity:'model:chart-2'}),{porosity,shale}),[['log-1 3'],['log-1 1'],['log-1 2'],['model:chart-1:log 1'],['model:chart-2:log 1','model:chart-2:log 2'],['model:chart-3:log 1']]);
  const {logX,logY}=saturationChartSettings('chart-3',saturationCharts[1],log(),stored(),{}).get('axes');
  assert.deepEqual([logX,logY],[true,true]);
});

test('a project keeps the settings, and a damaged result does not open',()=>{
  const own=settings({porosity:'model:chart-2',equation:'simandoux'}),again=value=>JSON.parse(JSON.stringify(value));
  assert.deepEqual(readSaturation(again(own)),own);
  for(const patch of [{equation:'toString'},{porosity:'x'},{resistivity:-1},{values:{}},{water:null},{confirmed:1}])assert.throws(()=>readSaturation({...again(own),...patch}));
  const clean=again(stored()),shaly=again(stored({equation:'simandoux'},[.5,.4,null,null])),read=value=>readSaturationResult(value,log());
  assert.deepEqual(read(clean),clean);assert.deepEqual(read(shaly),shaly);
  assert.equal(read({...clean,input:{...clean.input,source:'log-2'}}),undefined);
  for(const patch of [{start:1},{resistivity:2},{porosity:''},{shale:'curve:3'},{porosityValues:[1]},{shaleVolume:[1,1,1,1,1]},{parameters:{}}])assert.throws(()=>read({...clean,input:{...clean.input,...patch}}));
  for(const patch of [{equation:'simandoux'},{saturation:['a']},{summary:{}},{aboveOne:null}])assert.throws(()=>read({...clean,result:{...clean.result,...patch}}));
});

test('only inputs that the equation reads make a model dependent',()=>{
  const charts=equation=>({items:[{id:'chart-3',kind:'saturation',saturation:settings({porosity:'model:p',shale:'model:s',equation})}],last:{}});
  assert.deepEqual(['archie','simandoux'].map(equation=>['p','s'].map(id=>dependentModels(charts(equation),id).length)),[[1,0],[1,1]]);
});
