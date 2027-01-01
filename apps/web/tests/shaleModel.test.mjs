import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaultShale,gammaRayCurves,keepShale,lineHint,prepareShale,shaleChartSettings,shaleCharts,shaleLog,shaleMarks,shaleTable,suggestShale} from '../src/models/shaleModel.ts';
import {readShale,readShaleResult} from '../src/models/modelFile.ts';

const {cases}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/shale_volume_cases.json',import.meta.url),'utf8'));
const t=text=>text;
/** Depths rise by one metre from 100 m. The first reading is missing. */
const log=(gamma=[NaN,30,75,NaN,120,140],unit='gAPI',quantities={1:'gamma_ray_gapi'})=>({id:'log-1',name:'Well',fileName:'well.las',checksum:'abc',quantities,spectra:[],images:[],
  logs:{version:'2.0',well:'W',depthName:'DEPT',depthUnit:'m',depthsM:Float64Array.from(gamma,(_,i)=>100+i),
    curves:[{position:1,name:'GR',unit,description:'',values:Float64Array.from(gamma),shape:[1],origin:'file'},{position:2,name:'RHOB',unit:'g/cc',description:'',values:new Float64Array(gamma.length),shape:[1],origin:'file'}]}});
const settings={...defaultShale,curve:1,clean:'30',shale:'120',confirmed:true};
const result=values=>({version:'shale-volume-1',relation:'linear',shaleVolume:values,used:4,excludedCounts:{missing_gamma_ray:1},belowClean:0,aboveShale:1,summary:{p10:0,median:.75,p90:1}});

test('only curves in gAPI are offered and one declared curve is taken',()=>{
  assert.deepEqual(gammaRayCurves(log()).map(option=>[option.name,option.declared]),[['GR',true]]);
  assert.equal(suggestShale(log()).curve,1);
  assert.equal(suggestShale(log(undefined,'gAPI',{})).curve,0);
  assert.equal(gammaRayCurves(log(undefined,'gAPI',{}))[0].declared,false);
  assert.equal(gammaRayCurves(log(undefined,'cps',{})).length,0);
});

test('the page names the first thing that is missing',()=>{
  const problem=(patch,source=log())=>prepareShale(source,{...settings,...patch}).problem;
  assert.match(prepareShale(undefined,settings).problem,/not loaded/);
  assert.match(problem({curve:2}),/Choose the gamma ray curve/);
  assert.match(problem({from:'104',to:'101'}),/shallower/);
  assert.match(problem({from:'x'}),/shallower/);
  assert.match(problem({from:'102.5',to:'103.5'}),/no gamma ray readings/);
  assert.match(problem({clean:''}),/Enter the clean line/);
  assert.match(problem({clean:'120'}),/must be above/);
  assert.match(problem({confirmed:false}),/Confirm/);
  assert.equal(problem({}),undefined);
});

test('the interval is inclusive and starts at the first reading of the curve',()=>{
  const all=prepareShale(log(),settings);
  assert.deepEqual([all.start,all.readings,all.range],[1,[30,75,null,120,140],{from:101,to:105}]);
  const part=prepareShale(log(),{...settings,from:'102',to:'104,0'});
  assert.deepEqual([part.start,part.readings],[2,[75,null,120]]);
  assert.notEqual(part.fingerprint,all.fingerprint);
  // Typing the same number in another way is not a change.
  assert.equal(prepareShale(log(),{...settings,clean:'30.0'}).fingerprint,all.fingerprint);
  // A file may go from the bottom up.
  const up=log([140,120,75,30]);up.logs.depthsM=Float64Array.from([103,102,101,100]);
  assert.deepEqual(prepareShale(up,{...settings,from:'101',to:'102'}).readings,[120,75]);
});

test('the hint needs twenty readings',()=>{
  assert.equal(lineHint([1,2,3]),undefined);
  assert.deepEqual(lineHint([...Array.from({length:101},(_,i)=>i),null]),{clean:5,shale:95});
  assert.equal(lineHint(Array(30).fill(50)),undefined);
});

test('tables, curves and lines stand on the depths of the file',()=>{
  const source=log(),prepared=prepareShale(source,settings),stored=keepShale(prepared,result([0,.5,null,1,1]),source.id,1);
  const {table,marks}=shaleTable('chart-1','Shale volume 1',source,stored,t);
  assert.deepEqual(table.table.rows,[['30','101','0'],['75','102','0.5'],['','103',''],['120','104','1'],['140','105','1']]);
  assert.deepEqual(marks.map(({column,value})=>[column,value]),[[0,30],[0,120]]);
  const curve=shaleLog('chart-1','Shale volume 1',source,stored,t);
  assert.deepEqual([...curve.logs.curves[0].values],[NaN,0,.5,NaN,1,1]);
  assert.deepEqual(shaleMarks(source,stored).map(({value,interval})=>[value,interval]),[[30,{from:101,to:105}],[120,{from:101,to:105}]]);
  assert.equal(shaleChartSettings('chart-1',shaleCharts[0],source,stored).get('tracks').length,2);
});

test('a project file gives back the settings and only a result that fits its log',()=>{
  const source=log(),stored=keepShale(prepareShale(source,settings),result([0,.5,null,1,1]),source.id,1),copy=()=>JSON.parse(JSON.stringify(stored));
  assert.deepEqual(readShale(JSON.parse(JSON.stringify(settings))),settings);
  assert.throws(()=>readShale({...settings,relation:'other'}),/damaged/);
  assert.throws(()=>readShale({...settings,curve:-1}),/damaged/);
  assert.deepEqual(readShaleResult(copy(),source),stored);
  assert.equal(readShaleResult(copy(),{...source,id:'log-2'}),undefined);
  for(const spoil of [value=>{value.input.start=3;},value=>{value.input.curve=2;},value=>{value.result.shaleVolume[0]='0';},value=>{value.result.summary.median=null;},value=>{delete value.input.interval;}]){
    const value=copy();spoil(value);assert.throws(()=>readShaleResult(value,source),/damaged/);
  }
});

test('the fixture of Core has every relation',()=>assert.equal(new Set(cases.map(item=>item.input.relation)).size,5));
