import test from 'node:test';
import assert from 'node:assert/strict';
import {initialUnits} from '../src/picking/stratigraphy.ts';
import {addColumns,allReadings,bedReading,dropManual,findColumn,firstMethod,keepManual,linePlace,noReadings,problemText,putManual,removeColumn,seriesOf,valueAt} from '../src/picking/readings.ts';
import {bedRow,readingChartSettings,readingOrigins,readingTable} from '../src/picking/readingTable.ts';
import {initialRocks} from '../src/picking/layering.ts';

const depthsM=Float64Array.from({length:31},(_,index)=>Number((1000+index/10).toFixed(1)));
const curve=(position,name,unit,at)=>({position,name,unit,description:'',shape:[1],origin:'unknown',values:Float64Array.from(depthsM,at)});
const log={id:'log:1',name:'Well',fileName:'well.las',checksum:'c',quantities:{2:'resistivity_ohm_m'},spectra:[],images:[],logs:{depthsM,curves:[curve(1,'GR','gAPI',depth=>depth<1001?90:40),curve(2,'RT','ohm.m',depth=>depth<1001?10:depth<1002?1000:0)]}};
const bed=(id,skip=false)=>({id,name:'',rock:null,note:'',skip});
const gr={logId:'log:1',position:1,name:'GR',unit:'gAPI',method:'mean'},rt={logId:'log:1',position:2,name:'RT',unit:'ohm.m',method:'geometric'};
const layering={id:'layering-1',number:1,name:'',logId:'log:1',boundaries:[1000,1001,1002,1002.4,1003].map((depth,index)=>({id:'b'+index,depth})),beds:[bed('bed-00000000-0000-4000-8000-000000000001'),bed('two'),bed('thin'),bed('last')],readings:addColumns(noReadings,[gr,rt])};
const [one,two,thin,last]=layering.beds.map(item=>item.id),t=key=>key;
const all=division=>allReadings(division,new Map(division.readings.columns.map(column=>[column.id,seriesOf(column,[log],[])])));

test('columns keep their numbers and are not added twice',()=>{
  const {readings}=layering;
  assert.deepEqual(readings.columns.map(column=>column.id),[1,2]);
  assert.equal(addColumns(readings,[gr]),readings);
  assert.equal(findColumn(readings,rt).id,2);
  const again=addColumns(removeColumn(readings,2),[rt]);
  assert.deepEqual(again.columns.map(column=>column.id),[1,3]);
  assert.deepEqual(['resistivity_ohm_m','absolute_permeability_m2','gamma_ray_gapi',undefined].map(firstMethod),['geometric','geometric','mean','mean']);
});
test('every bed gives a value or a reason',()=>{
  const found=all(layering),[a,b]=[found.get(1),found.get(2)];
  assert.deepEqual([a.get(one).value,a.get(two).value,a.get(thin).value],[90,40,null]);
  assert.equal(problemText(a.get(thin),t),'The bed is thinner than two insets.');
  assert.ok(Math.abs(b.get(two).value-1000)<1e-9);
  assert.match(problemText(b.get(last),t),/not positive: 1\./);
  assert.equal(problemText(bedReading(layering,0,layering.readings.columns[0],undefined),t),'The curve is not in the session any more.');
});
test('a value chosen by hand stays when the bed or the curve changes',()=>{
  const manual={column:1,bed:two,value:30,top:1001,base:1002},chosen={...layering,readings:putManual(layering.readings,manual)};
  const before=all(chosen).get(1);
  assert.deepEqual([before.get(two).value,before.get(two).taken.value,before.get(two).stale],[30,40,false]);
  assert.equal(before.get(one).value,90);
  const moved={...chosen,boundaries:chosen.boundaries.map(item=>item.id==='b1'?{...item,depth:1001.2}:item)};
  assert.deepEqual([all(moved).get(1).get(two).value,all(moved).get(1).get(two).stale],[30,true]);
  assert.equal(bedReading(chosen,1,chosen.readings.columns[0],undefined).value,30);
  assert.equal(putManual(chosen.readings,{...manual,value:31}).manual.length,1);
  assert.equal(dropManual(chosen.readings,1,two).manual.length,0);
  assert.equal(keepManual(chosen),chosen);
  assert.equal(keepManual({...chosen,beds:chosen.beds.filter(item=>item.id!==two)}).readings.manual.length,0);
});
test('a place across the track gives a value of its scale',()=>{
  const linear={left:0,right:150,log:false},log={left:1,right:100,log:true};
  assert.equal(valueAt(linear,.2,300),30);
  assert.equal(valueAt(log,.5,200),10);
  // No finer than a pixel, and the edges are exact.
  assert.equal(valueAt(linear,.3351,300),50.3);
  assert.deepEqual([valueAt(linear,-.2,300),valueAt(linear,1.4,300)],[0,150]);
  assert.equal(valueAt({left:.45,right:-.15,log:false},.5,200),.15);
  assert.deepEqual(linePlace(linear,75),{place:.5,outside:false});
  assert.deepEqual(linePlace(linear,200),{place:1,outside:true});
  assert.deepEqual(linePlace(log,0),{place:0,outside:true});
  assert.deepEqual(linePlace({left:100,right:1,log:true},-1),{place:1,outside:true});
});
test('the table names the way, the samples and the inset, and leaves out skipped beds',()=>{
  const chosen={...layering,beds:layering.beds.map(item=>item.id===one?{...item,rock:'clay',name:'A'}:item.id===last?{...item,skip:true}:item),readings:putManual(layering.readings,{column:1,bed:two,value:30,top:1001,base:1002})};
  const made=readingTable(chosen,'Beds 1',initialRocks,[log],[],t),{headers,rows}=made.table.table;
  assert.deepEqual(headers.slice(0,9),['Bed','Lithology','Top [m]','Base [m]','Thickness [m]','GR [gAPI]','GR: way','GR: depth samples','GR: mean [gAPI]']);
  assert.deepEqual(rows[0].slice(0,9),['A','Clay','1000','1001','1','90','Mean','5','90']);
  assert.deepEqual(rows[1].slice(0,9),['2','','1001','1002','1','30','By hand','5','40']);
  assert.deepEqual(rows[2].slice(5,9),['','','0','']);
  assert.equal(rows.length,3);
  assert.equal(rows[0].at(-1),'0.3');
  // Horizons add a column and leave the numbers of the others alone.
  const dated=readingTable(chosen,'',initialRocks,[log],[],t,undefined,{units:initialUnits,strata:{id:'s',logId:'log',base:null,tops:[{unit:'upper-triassic',depth:1001.5,sure:true}]}}).table,at=dated.table.headers.indexOf('Horizon');
  assert.deepEqual(dated.table.rows.map(row=>row[at]),['','— / T₃ Upper Triassic','T₃ Upper Triassic']);
  assert.deepEqual(dated.identity.fields.filter((_,index)=>index!==at),made.table.identity.fields);
  assert.deepEqual(readingOrigins(chosen,made,1,t).map(({source,locator,field,value,context})=>[source,locator,field,value,context])[0],['well.las','1001.3–1001.7 m','GR',30,'By hand · Mean: 40 · depth samples: 5']);
  assert.equal(readingOrigins(chosen,made,9,t).length,0);
});
test('a bed keeps its row when another one appears above it, and charts keep their fields',()=>{
  const row=division=>readingTable(division,'',initialRocks,[log],[],t).table.identity,before=row(layering);
  const after=row({...layering,boundaries:[{id:'n',depth:999},...layering.boundaries],beds:[bed('new'),...layering.beds],readings:removeColumn(layering.readings,1)});
  assert.equal(after.rows[2],before.rows[1]);
  assert.equal(new Set(before.rows).size,4);
  assert.equal(before.rows[1],bedRow('layering-1','two'));
  assert.equal(after.fields[5],before.fields[9]);
  const axes=readingChartSettings(layering,'crossplot',()=>undefined).get('axes');
  assert.deepEqual(axes,{x:before.fields[5],y:before.fields[9],logX:false,logY:true});
  assert.equal(readingChartSettings({...layering,readings:noReadings},'crossplot',()=>undefined).size,0);
});
