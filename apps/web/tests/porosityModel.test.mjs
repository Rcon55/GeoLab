import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareCore,corePorosities,coreTable,defaultPorosity,keepPorosity,porosityChartSettings,porosityCharts,porosityLog,porosityTable,preparePorosity,suggestPorosity} from '../src/models/porosityModel.ts';
import {readPorosity,readPorosityResult} from '../src/models/modelFile.ts';
import {chartName,dependentModels} from '../src/workspace/screens.ts';
import {sourceIdentity} from '../src/explorerData.ts';

const {cases}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/log_porosity_cases.json',import.meta.url),'utf8'));
const t=text=>text,near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9*Math.max(1,Math.abs(b)),`${a} ${b}`);
const curve=(position,name,unit,values)=>({position,name,unit,description:'',values:Float64Array.from(values),shape:[1],origin:'file'});
/** Depths rise by one metre from 100 m. */
const log=(quantities={1:'bulk_density_kg_m3',2:'neutron_porosity_fraction',3:'slowness_s_m',4:'shale_volume_fraction'})=>({id:'log-1',name:'Well',fileName:'well.las',checksum:'abc',quantities,spectra:[],images:[],
  logs:{version:'2.0',well:'W',depthName:'DEPT',depthUnit:'m',depthsM:Float64Array.from({length:6},(_,i)=>100+i),curves:[
    curve(1,'RHOB','g/cc',[NaN,2.32,2.4,NaN,2.5,2.7]),curve(2,'NPHI','%',[20,24,25,26,27,NaN]),curve(3,'DT','us/ft',[80,85,90,95,100,NaN]),curve(4,'VSH','%',[10,20,NaN,20,20,20])]}});
const settings=(patch={})=>{const base=defaultPorosity('density');return {...base,curves:{density:1,neutron:2,slowness:3},shale:'none',confirmed:true,...patch,values:{...base.values,matrixDensity:'2.65',fluidDensity:'1,0',shaleDensity:'2.45',matrixSlowness:'55.5',fluidSlowness:'189',shaleSlowness:'100',shaleNeutron:'0.35',...patch.values}};};
const supply=()=>({problem:'waits'}),prepare=(patch,source=log(),from=supply)=>preparePorosity(source,settings(patch),from);
const result=(total,effective=total)=>({version:'log-porosity-1',method:'density',shaleCorrected:false,total,effective,used:{total:1,effective:1},excludedCounts:{total:{},effective:{}},summary:{total:{p10:.1,median:.2,p90:.3},effective:null}});

test('only clear curves and a single shale volume model are taken',()=>{
  const both=suggestPorosity('density_neutron',log(),['chart-9']);
  assert.deepEqual([both.curves,both.shale,both.confirmed],[{density:1,neutron:2,slowness:0},'model:chart-9',false]);
  // A percent can be anything, so a neutron curve needs its quantity. Density is known by its unit, but is not chosen.
  const bare=suggestPorosity('density_neutron',log({}),['a','b']);
  assert.deepEqual([bare.curves,bare.shale],[{density:0,neutron:0,slowness:0},'']);
  assert.match(prepare({method:'density_neutron'},log({})).problem,/neutron curve with a declared/);
  assert.equal(prepare({method:'density'},log({})).problem,undefined);
});

test('the page names the first thing that is missing',()=>{
  const problem=patch=>prepare(patch).problem;
  assert.match(preparePorosity(undefined,settings(),supply).problem,/not loaded/);
  assert.match(problem({curves:{density:2,neutron:2,slowness:3}}),/Choose the curves/);
  assert.match(problem({shale:''}),/where shale volume/);
  assert.match(problem({shale:'curve:3'}),/where shale volume/);
  assert.equal(problem({shale:'model:chart-9'}),'waits');
  assert.match(problem({values:{matrixDensity:''}}),/properties of the rock/);
  assert.match(problem({values:{matrixDensity:'0.9'}}),/Matrix density must be above/);
  assert.match(problem({method:'sonic',values:{fluidSlowness:'50'}}),/Fluid slowness must be above/);
  assert.match(problem({method:'sonic',values:{compaction:'0.9'}}),/1 or more/);
  assert.match(problem({shale:'curve:4',values:{shaleDensity:''}}),/properties of the rock/);
  assert.match(problem({method:'density_neutron',shale:'curve:4',values:{shaleNeutron:'35'}}),/from 0 to 1/);
  assert.match(problem({shale:'curve:4',from:'101.5',to:'102.5'}),/no values in this interval/);
  assert.match(problem({confirmed:false}),/Confirm/);
  assert.equal(problem({values:{shaleDensity:''}}),undefined);
});

test('readings and typed values reach Core in SI units',()=>{
  const {input,start,range}=prepare({method:'density_neutron',shale:'curve:4'});
  // Both curves are recorded from 101 to 104 m.
  assert.deepEqual([start,range,input.density.length],[1,{from:101,to:104},4]);
  near(input.density[0],2320);assert.equal(input.density[2],null);near(input.neutron[0],.24);near(input.shaleVolume[0],.2);assert.equal(input.shaleVolume[1],null);
  assert.deepEqual(input.parameters,{matrixDensity:2650,fluidDensity:1000,shaleDensity:2450,shaleNeutron:.35});
  const sonic=prepare({method:'sonic'}).input,{parameters}=cases.find(item=>item.input.method==='sonic').input;
  near(sonic.parameters.matrixSlowness,parameters.matrixSlowness);near(sonic.parameters.fluidSlowness,parameters.fluidSlowness);
  assert.equal(sonic.shaleVolume,undefined);assert.equal(sonic.parameters.shaleSlowness,undefined);
});

test('the input follows the shale volume model and not what the method does not read',()=>{
  const from=(fingerprint,value)=>()=>({fingerprint,values:new Float64Array(6).fill(value)}),print=(patch,model=from('a',.1))=>prepare({shale:'model:chart-9',...patch},log(),model).fingerprint;
  assert.equal(prepare({shale:'model:chart-9'},log(),from('a',.1)).input.shaleVolume[0],.1);
  assert.notEqual(print({}),print({},from('b',.2)));
  assert.equal(print({}),print({values:{matrixDensity:'2,650',matrixSlowness:'1'}}));
  assert.equal(print({}),print({core:{sourceId:'x',wellField:'',well:'',field:'y'}}));
  assert.notEqual(print({}),print({to:'103'}));
});

const stored=(patch={},values=[.2,.15,null,.09,-1])=>{const source=log(),own=settings(patch),prepared=preparePorosity(source,own,supply);return keepPorosity(prepared,result(values.map(value=>value===-1?null:value)),source.id,own);};

test('tables and curves stand on the depths of the file and keep the numbers of their columns',()=>{
  const source=log(),{table}=porosityTable('chart-1','Porosity',source,stored(),t);
  assert.deepEqual(table.table.headers,['Depth [m]','Density [g/cm³]','Total porosity φt','Effective porosity φe']);
  assert.deepEqual(table.table.rows[0],['101','2.32','0.2','0.2']);
  assert.deepEqual(table.table.rows[2],['103','','','']);
  const made=porosityLog('chart-1','Porosity',source,stored(),t);
  assert.deepEqual(made.logs.curves.map(({name})=>name),['PHIT','PHIE']);
  assert.deepEqual([...made.logs.curves[0].values].map(value=>Number.isNaN(value)?null:value),[null,.2,.15,null,.09,null]);
  const both=porosityTable('chart-1','Porosity',source,stored({method:'density_neutron',shale:'curve:4'},[.2,.15,null,.09]),t);
  assert.deepEqual(both.table.identity.fields.map(ref=>Number(JSON.parse(ref).at(-1))),[0,1,3,4,5,6]);
  assert.deepEqual(both.lines[0].points,[[0,2.65],[1,1]]);
  assert.deepEqual([both.lines[0].x,both.lines[0].y],[2,1]);
});

const core=()=>{
  const table={headers:['Well','Depth','Porosity','Other'],rows:[['W','101.4','19','1'],['W','102','16','1'],['W','103','18','1'],['W','120','20','1'],['W','104','','1'],['V','101','30','1']]};
  return {id:'core-1',name:'Core',kind:'local',local:{id:'core-1',name:'Core',table,decimal:'.',units:{1:{quantity:'depth_m',unit:'m'},2:{quantity:'porosity_fraction',unit:'%'}},identity:sourceIdentity('core-1',table,null,{})}};
};
test('core is compared with the nearest depth, and every other point is counted',()=>{
  const source=core(),[field]=corePorosities(source);
  assert.deepEqual([field.name,field.factor,corePorosities(source).length],['Porosity',.01,1]);
  const choice={sourceId:'core-1',wellField:source.local.identity.fields[0],well:'W',field:field.ref},comparison=compareCore(source,choice,log(),stored());
  assert.deepEqual(comparison.pairs.map(({depth,logDepth})=>[depth,logDepth]),[[101.4,101],[102,102]]);
  assert.deepEqual([comparison.outside,comparison.empty,comparison.unread],[1,1,1]);
  near(comparison.median,0);near(comparison.mae,.01);
  const {table}=coreTable('chart-1','Porosity',comparison,t);
  assert.deepEqual(table.table.rows[0],['101.4','101','19','20','20','1']);
  // Rows are those of the core, so a selection is shared with it.
  assert.equal(table.identity.rows[0],source.local.identity.rows[0]);
  const settings=porosityChartSettings('chart-1',porosityCharts('density')[0],log(),stored(),{choice,factor:.01}),tracks=settings.get('tracks');
  assert.deepEqual(tracks.map(track=>track.curves.map(({logId})=>logId)),[['log-1'],['model:chart-1:log','model:chart-1:log']]);
  assert.deepEqual([tracks[1].core[0].scale,settings.get('link')],[{left:50,right:0,log:false},{sourceId:'core-1',wellField:choice.wellField,well:'W'}]);
});

test('the depth plot shows where shale volume came from',()=>{
  const tracks=patch=>porosityChartSettings('chart-1',{title:'',kind:'tracks',part:'log'},log(),{...stored(),input:{...stored().input,...patch}}).get('tracks');
  assert.deepEqual(tracks({shale:'model:chart-9'})[1].curves.map(({logId,position})=>[logId,position]),[['model:chart-9:log',1]]);
  assert.deepEqual(tracks({shale:'curve:4'})[1].curves.map(({logId,position})=>[logId,position]),[['log-1',4]]);
});

test('a project keeps the settings, and a damaged result does not open',()=>{
  const own=settings({shale:'model:chart-9',core:{sourceId:'core-1',wellField:'',well:'',field:'f'}}),again=value=>JSON.parse(JSON.stringify(value));
  assert.deepEqual(readPorosity(again(own)),own);
  for(const patch of [{method:'toString'},{shale:'other'},{curves:{density:-1}},{values:{}},{confirmed:1}])assert.throws(()=>readPorosity({...again(own),...patch}));
  const kept=again(stored({shale:'curve:4'},[.2,.15,null,.09,null])),read=(value,source=log())=>readPorosityResult(value,source,'density');
  assert.deepEqual(read(kept),kept);
  assert.equal(read({...kept,input:{...kept.input,source:'log-2'}}),undefined);
  for(const patch of [{start:3},{curves:{density:2}},{curves:{}},{shale:'none'},{shale:''},{shaleVolume:[1]}])assert.throws(()=>read({...kept,input:{...kept.input,...patch}}));
  for(const patch of [{method:'sonic'},{total:['a']},{effective:[1]},{summary:{total:{},effective:null}}])assert.throws(()=>read({...kept,result:{...kept.result,...patch}}));
});

test('the name follows the method, and dependent models are found',()=>{
  const chart={id:'chart-2',kind:'porosity',number:2,name:'',sourceId:'log-1',settings:new Map(),porosity:settings({method:'sonic',shale:'model:chart-1'})};
  assert.equal(chartName(chart,t),'Sonic porosity 2');
  assert.deepEqual(dependentModels({items:[chart],last:{}},'chart-1').map(({id})=>id),['chart-2']);
  assert.deepEqual(dependentModels({items:[chart],last:{}},'chart-2'),[]);
});
