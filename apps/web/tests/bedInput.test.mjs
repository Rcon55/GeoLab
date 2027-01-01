import test from 'node:test';
import assert from 'node:assert/strict';
import {bedAt,bedSource,bedSteps,bedTable,newReadings,readBeds,unread,withBeds} from '../src/models/bedInput.ts';
import {defaultShale,keepShale,prepareShale,shaleLog,shaleTable} from '../src/models/shaleModel.ts';
import {readShale,readShaleResult} from '../src/models/modelFile.ts';
import {defaultSaturation,prepareSaturation,prepareWater} from '../src/models/saturationModel.ts';
import {compareCore,corePorosities,defaultPorosity,keepPorosity,porosityTable,preparePorosity} from '../src/models/porosityModel.ts';
import {bedRow,readingTable} from '../src/picking/readingTable.ts';
import {memorySchema} from '../src/workspace/tableAdapter.ts';
import {fieldRef} from '../../../src/geolab/identity.ts';
import {sourceIdentity} from '../src/explorerData.ts';

const t=text=>text;
/** Eleven depths, one metre apart. Four beds: 100–103, 103–106, 106–108, 108–110 m. */
const curve=(position,name,unit,values)=>({position,name,unit,description:'',values:Float64Array.from(values),shape:[1],origin:'file'});
const file={id:'log-1',name:'Well',fileName:'well.las',checksum:'abc',quantities:{1:'gamma_ray_gapi',2:'bulk_density_kg_m3',3:'resistivity_ohm_m'},spectra:[],images:[],
  logs:{version:'2.0',well:'W',depthName:'DEPT',depthUnit:'m',depthsM:Float64Array.from({length:11},(_,i)=>100+i),
    curves:[curve(1,'GR','gAPI',[60,70,80,30,30,30,110,110,20,20,20]),curve(2,'RHOB','g/cc',[2.4,2.4,2.4,2.3,2.3,2.3,2.5,2.5,2.2,2.2,2.2]),curve(3,'RT','ohm.m',Array(11).fill(10))]}};
const bed=(id,more={})=>({id,name:'',note:'',rock:null,skip:false,...more});
const layering=(more={})=>({id:'layering-1',number:1,name:'',logId:'log-1',boundaries:[100,103,106,108,110].map((depth,i)=>({id:'b'+i,depth})),
  beds:[bed('a',{name:'Top sand',rock:'sandstone'}),bed('b'),bed('c',{skip:true}),bed('d')],
  readings:{inset:0,last:2,columns:[{id:1,method:'mean',name:'GR',unit:'gAPI',logId:'log-1',position:1},{id:2,method:'mean',name:'RHOB',unit:'g/cc',logId:'log-1',position:2}],manual:[{column:1,bed:'b',value:45,top:103,base:106}]},...more});
const beds=()=>bedSource(file,readBeds(layering(),file,undefined));
const settings={...defaultShale,curve:1,clean:'20',shale:'120',confirmed:true,beds:'layering-1'};
const result=values=>({version:'shale-volume-1',relation:'linear',shaleVolume:values,used:3,excludedCounts:{},belowClean:0,aboveShale:0,summary:{p10:0,median:.25,p90:.5}});

test('a model reads one value of a bed, the one set by hand included, and passes over beds that are not interpreted',()=>{
  const prepared=prepareShale(beds(),settings);
  assert.deepEqual(prepared.input.gammaRay,[70,45,20]);
  assert.deepEqual(prepared.range,{from:100,to:110});
  assert.deepEqual([beds().beds.skipped,beds().beds.curves[0].manual],[1,[1]]);
});

test('a bed that the interval cuts is left out',()=>{
  const part=prepareShale(beds(),{...settings,from:'101',to:'110'});
  assert.deepEqual([part.start,part.input.gammaRay],[1,[45,20]]);
  assert.match(prepareShale(beds(),{...settings,from:'101',to:'105'}).problem,/No bed lies whole/);
});

test('a curve without readings is named and can be read at once',()=>{
  const water=prepareSaturation(beds(),{...defaultSaturation,resistivity:3,porosity:'model:p',beds:'layering-1',confirmed:true},()=>({fingerprint:'p',values:Float64Array.from([.2,.2,.2])}));
  assert.match(water.problem,/no readings of a curve/);
  assert.deepEqual(unread(beds(),[3,1,0]),[3]);
  assert.deepEqual(newReadings(file,layering(),[3,1]),[{logId:'log-1',position:3,name:'RT',unit:'ohm.m',method:'geometric'}]);
  assert.deepEqual(unread(file,[3]),[]);
});

test('only what the model reads makes its result outdated',()=>{
  const print=division=>{const source=bedSource(file,readBeds(division,file,undefined));return withBeds(source,prepareShale(source,settings)).fingerprint;};
  const {readings}=layering(),first=print(layering());
  assert.equal(print(layering()),first);
  assert.equal(print(layering({readings:{...readings,columns:readings.columns.slice(0,1)}})),first);
  assert.notEqual(print(layering({readings:{...readings,manual:[]}})),first);
  assert.notEqual(print(layering({boundaries:layering().boundaries.map(item=>item.depth===108?{...item,depth:107.5}:item)})),first);
  assert.notEqual(prepareShale(file,settings).fingerprint,first);
});

test('the result stands in beds in the table and as steps on the tracks',()=>{
  const source=beds(),stored=keepShale({...prepareShale(source,settings),fingerprint:'f'},result([.5,.25,null]),'log-1',1);
  const {table,marks}=bedTable(shaleTable('chart-1','Model',source,stored,t),source,0,{depth:1,results:[2]},layering(),[{id:'sandstone',name:'',color:'#fff',pattern:'dots'}],t);
  assert.deepEqual(table.table.headers,['Bed','Lithology','Top [m]','Base [m]','Gamma ray [gAPI]','Shale volume Vsh','Why there is no value']);
  assert.deepEqual(table.table.rows,[['Top sand','Sandstone','100','103','70','0.5',''],['2','','103','106','45','0.25',''],['4','','108','110','20','','the equation gives no value']]);
  assert.deepEqual(marks.map(mark=>mark.column),[4,4]);
  // A chart finds the column by its number, wherever it stands.
  assert.equal(memorySchema(table).fields.findIndex(field=>field.ref===fieldRef(table.identity.source,2)),5);
  // The same row as in the table of readings, so a selection is common.
  assert.deepEqual(table.identity.rows,readingTable(layering(),'Beds',[],[file],[],t).table.identity.rows);
  assert.equal(table.identity.rows[1],bedRow('layering-1','b'));
  const steps=bedSteps(shaleLog('chart-1','Model',source,stored,t),source.beds,file);
  assert.deepEqual([...steps.logs.curves[0].values],[.5,.5,.5,.25,.25,.25,NaN,NaN,NaN,NaN,NaN]);
  assert.equal(steps.logs.depthsM,file.logs.depthsM);
  assert.equal(steps.beds,undefined);
});

test('depths that go up give the same steps',()=>{
  const up={...file,logs:{...file.logs,depthsM:file.logs.depthsM.slice().reverse()}},rows=beds(),stored=keepShale({...prepareShale(rows,settings),fingerprint:'f'},result([.5,.25,0]),'log-1',1);
  assert.deepEqual([...bedSteps(shaleLog('m','M',rows,stored,t),rows.beds,up).logs.curves[0].values],[NaN,0,0,NaN,NaN,.25,.25,.25,.5,.5,.5]);
});

test('porosity of a bed is compared with core inside it, shifted with the depth match',()=>{
  const source=beds(),own={...defaultPorosity('density'),curves:{density:2,slowness:0,neutron:0},shale:'none',beds:'layering-1',confirmed:true},values={...own.values,matrixDensity:'2.65',fluidDensity:'1'};
  const prepared=preparePorosity(source,{...own,values},()=>({problem:''}));
  assert.deepEqual(prepared.input.density.map(Math.round),[2400,2300,2200]);
  const stored=keepPorosity({...prepared,fingerprint:'f'},{version:'1',method:'density',shaleCorrected:false,total:[.15,.21,null],effective:[.15,.21,null],used:{total:2,effective:2},excludedCounts:{total:{},effective:{}},summary:{total:null,effective:null}},'log-1',{...own,values});
  const table={headers:['Depth','Porosity'],rows:[['101','0.16'],['103','0.2'],['105.5','0.2'],['107','0.2'],['109','0.2']]},core={id:'core',name:'Core',kind:'local',local:{id:'core',name:'Core',table,decimal:'.',units:{0:{quantity:'depth_m',unit:'m'},1:{quantity:'porosity_fraction',unit:'fraction'}},identity:sourceIdentity('core',table,null,{})}},choice={sourceId:'core',wellField:'',well:'',field:corePorosities(core)[0].ref};
  const compared=compareCore(core,choice,source,stored);
  assert.deepEqual(compared.pairs.map(pair=>[pair.depth,pair.row,pair.total]),[[101,0,.15],[105.5,1,.21]]);
  assert.deepEqual([compared.outside,compared.empty],[2,1]);
  assert.deepEqual(compareCore(core,choice,source,stored,()=>1).pairs.map(pair=>pair.row),[0,1]);
  const {table:made}=bedTable(porosityTable('m','M',source,stored,t),source,0,{depth:0,results:[5,6]},undefined,[],t);
  assert.deepEqual(made.table.headers.slice(0,5),['Bed','Lithology','Top [m]','Base [m]','Density [g/cm³]']);
  assert.equal(made.table.rows[0][0],'Top sand');
});

test('the hint for water reads whole beds',()=>{
  const {readings}=layering(),source=bedSource(file,readBeds(layering({readings:{...readings,columns:[...readings.columns,{id:3,method:'geometric',name:'RT',unit:'ohm.m',logId:'log-1',position:3}]}}),file,undefined));
  const water=prepareWater(source,{...defaultSaturation,resistivity:3,porosity:'model:p',beds:'layering-1',water:{from:'103',to:'110',shale:'0.2'}},()=>({fingerprint:'p',values:Float64Array.from([.1,.2,.3])}));
  assert.deepEqual(water.input.porosity,[.2,.3]);
});

test('a boundary belongs to no bed',()=>{
  const {beds:rows}=beds();
  assert.deepEqual([100,101,103,104,107,110].map(depth=>bedAt(rows,depth)),[-1,0,-1,1,-1,-1]);
});

test('a project keeps the division and the beds of the result',()=>{
  assert.deepEqual(readShale(JSON.parse(JSON.stringify(settings))),settings);
  assert.equal('beds' in readShale(JSON.parse(JSON.stringify({...settings,beds:undefined}))),false);
  const source=beds(),kept=keepShale({...prepareShale(source,settings),fingerprint:'f'},result([.5,.25,0]),'log-1',1),stored={...kept,input:{...kept.input,beds:source.beds}},copy=()=>JSON.parse(JSON.stringify(stored));
  assert.deepEqual(readShaleResult(copy(),file),copy());
  for(const spoil of [item=>{item.input.beds.rows[1].top=90;},item=>{item.input.beds.curves[0].values.pop();},item=>{item.input.beds.curves[0].manual=[9];},item=>{item.result.shaleVolume.push(0);}]){
    const broken=copy();spoil(broken);
    assert.throws(()=>readShaleResult(broken,file),/damaged/);
  }
});
