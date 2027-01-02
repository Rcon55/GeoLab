import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseLas} from '../../../src/geolab/well_logs.ts';
import {quantitiesFor,suggestedQuantities,summarizeCurve,uniqueName} from '../src/logs/logSource.ts';
import {curveLine,curveView,defaultScale,defaultTracks,displayRule,drawnCore,drawnCurve,fullInterval,hiddenSamples,keptCoreScale,keptScale,limitInterval,nearestSample,trackPosition,zoomInterval} from '../src/logs/trackModel.ts';
import {coreFields,corePoints,coreScale,firstCoreFields,wellValues} from '../src/logs/coreOverlay.ts';
import {sourceIdentity} from '../src/explorerData.ts';

const same=value=>value;
const range=(count,make)=>Float64Array.from({length:count},(_,index)=>make(index));
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,actual+' is not '+expected);
function source(curves,rows,id='a'){
  const logs=parseLas('~V\nVERS. 2.0 :\nWRAP. NO :\n~W\nNULL. -999.25 :\nWELL. W-1 :\n~C\nDEPT.M :\n'+curves.join('\n')+'\n~A\n'+rows.join('\n'));
  return {id,name:id,fileName:'a.las',checksum:'',logs,quantities:suggestedQuantities(logs),spectra:[],images:[]};
}

test('a peak of one sample survives at full scale',()=>{
  const depths=range(100000,i=>i*.1),values=range(100000,i=>i===54321?9:1);
  const {line,decimated}=curveLine(depths,values,same,{from:0,to:10000},500);
  assert.equal(decimated,true);
  assert.ok(line.length<1100);
  assert.deepEqual(line.filter(([x])=>x===9),[[9,depths[54321]]]);
});

test('visible samples are drawn as recorded when they fit',()=>{
  const depths=range(1000,i=>i),values=range(1000,i=>i*2);
  const {line,decimated}=curveLine(depths,values,same,{from:100,to:103},500);
  assert.equal(decimated,false);
  // One sample beyond each edge.
  assert.deepEqual(line,[[198,99],[200,100],[202,101],[204,102],[206,103],[208,104],[null,null]].slice(0,line.length-1).concat([[null,null]]));
  assert.ok(line.some(([,depth])=>depth===99)&&line.some(([,depth])=>depth===103));
});

test('gaps break the line at every scale and a lone sample stays visible',()=>{
  const depths=range(8,i=>i),values=Float64Array.from([1,2,NaN,NaN,5,NaN,7,8]);
  const {line}=curveLine(depths,values,same,{from:0,to:7},700);
  assert.deepEqual(line.map(([x])=>x),[1,2,null,5,5,null,7,8,null]);
  assert.ok(line[3][1]<4&&line[4][1]>4);
  const long=range(100000,i=>i),holes=range(100000,i=>i>40000&&i<60000?NaN:1);
  const wide=curveLine(long,holes,same,{from:0,to:99999},500).line;
  assert.equal(wide.filter(([x])=>x===null).length,2);
  assert.ok(!wide.some(([,depth])=>depth>40000&&depth<60000));
});

test('a file recorded upwards draws the same interval',()=>{
  const up=range(1000,i=>999-i),values=range(1000,i=>999-i);
  const depths=curveLine(up,values,same,{from:100,to:110},500).line.flatMap(([,depth])=>depth===null?[]:[depth]);
  assert.ok(Math.max(...depths)>=110&&Math.max(...depths)<=111&&Math.min(...depths)>=99&&Math.min(...depths)<=100);
  assert.equal(up[nearestSample(up,250.4)],250);
});

test('the cursor reads the closest recorded sample',()=>{
  const depths=Float64Array.from([10,10.1,10.2]);
  assert.deepEqual([0,10.04,10.06,99].map(depth=>nearestSample(depths,depth)),[0,0,1,2]);
});

test('scales place reversed and logarithmic values and count what they cannot show',()=>{
  near(trackPosition({left:.45,right:-.15,log:false})(.15),.5);
  near(trackPosition({left:.2,right:2000,log:true})(20),.5);
  assert.ok(Number.isNaN(trackPosition({left:1,right:10,log:true})(0)));
  assert.deepEqual(hiddenSamples(Float64Array.from([0,-1,NaN,.1,5,50]),{factor:1,offset:0},{left:1,right:10,log:true}),{outside:2,nonpositive:2});
  assert.deepEqual(hiddenSamples(Float64Array.from([.45,-.15,.5]),{factor:1,offset:0},{left:.45,right:-.15,log:false}),{outside:1,nonpositive:0});
});

test('customary scales follow the unit of the file and of the display',()=>{
  const logs=source(['RHOB.g/cc : density','NPHI.PU : neutron','XYZ. : unknown'],['1 2.5 20 5','2 2.6 21 7']);
  assert.deepEqual(defaultScale(logs,1),{left:1.95,right:2.95,log:false});
  assert.deepEqual(defaultScale(logs,1,'kg/m³'),{left:1950,right:2950,log:false});
  assert.deepEqual(defaultScale(logs,2),{left:45,right:-15,log:false});
  assert.deepEqual(defaultScale(logs,3),{left:4.96,right:7.04,log:false});
  near(displayRule(logs,1,'kg/m³').factor,1000);
  assert.deepEqual(displayRule(logs,3,'kg/m³'),{factor:1,offset:0});
});

test('a curve follows the unit system until a unit is chosen for it, and a scale is kept in the unit of the file',()=>{
  const logs=source(['RHOB.K/M3 : density','TEMP.DEGC : temperature','XYZ. : unknown'],['1 2500 20 5','2 2600 21 7']),system={dimensions:{density:'g/cm³',temperature:'°F'},quantities:{}};
  const density=curveView(logs,1,'#000'),shown=drawnCurve(logs,density,system);
  assert.deepEqual([shown.unit,shown.scale],['g/cm³',{left:1.95,right:2.95,log:false}]);
  assert.deepEqual(density.scale,{left:1950,right:2950,log:false});
  assert.deepEqual(drawnCurve(logs,density,'source'),{...density,unit:''});
  const typed=keptScale(logs,density,shown,{left:2,right:2.7,log:false});
  assert.deepEqual([typed.unit,drawnCurve(logs,typed,system).scale],[null,{left:2,right:2.7,log:false}]);
  near(drawnCurve(logs,typed,'source').scale.right,2700);
  // A chosen unit and the curves of earlier projects stay as they are.
  for(const unit of ['','kg/m³'])assert.deepEqual(drawnCurve(logs,{...density,unit},system),{...density,unit});
  const heat=drawnCurve(logs,curveView(logs,2,'#000'),system),rule=displayRule(logs,2,'°F');
  assert.deepEqual([heat.unit,heat.scale],['°F',{left:32,right:302,log:false}]);
  near(20*rule.factor+rule.offset,68);
  assert.deepEqual(keptScale(logs,curveView(logs,2,'#000'),heat,{left:33.8,right:212,log:false}).scale,{left:1,right:100,log:false});
  assert.equal(drawnCurve(logs,{...curveView(logs,2,'#000'),scale:{left:-40,right:0,log:false}},{dimensions:{temperature:'K'},quantities:{}}).scale.right,273.15);
  assert.deepEqual(hiddenSamples(Float64Array.from([-1,0,150,151]),rule,heat.scale),{outside:2,nonpositive:0});
  assert.equal(drawnCurve(logs,curveView(logs,3,'#000'),system).unit,'');
});

test('core on a track follows the system, and core of an earlier project does not',()=>{
  const system={dimensions:{fraction:'fraction'},quantities:{}},field={ref:'f',name:'Porosity',quantity:'porosity_fraction',unit:'%'},view={id:'c',field:'f',color:'#000',scale:{left:30,right:0,log:false}};
  const shown=drawnCore(field,{...view,unit:null},system);
  assert.deepEqual([shown.shown.unit,shown.scale],['fraction',{left:.3,right:0,log:false}]);
  assert.deepEqual(keptCoreScale({...view,unit:null},shown,{left:.25,right:0,log:false}).scale,{left:25,right:0,log:false});
  assert.deepEqual([drawnCore(field,view,system).shown.unit,drawnCore(field,view,system).scale],['%',view.scale]);
  assert.equal(drawnCore({ref:'f',name:'x'},{...view,unit:null},system).shown.unit,'');
});

test('default tracks use declared quantities, otherwise the first filled curves',()=>{
  const known=source(['GR.GAPI :','CALI.in :','RDEEP.OHMM :','DT.us/ft :'],['1 50 8 3 90','2 51 8 4 91']);
  assert.deepEqual(defaultTracks(known).map(track=>track.curves.map(curve=>curve.position)),[[1,2],[3],[4]]);
  const unknown=source(['A. :','B. :'],['1 -999.25 3','2 -999.25 4']);
  assert.deepEqual(defaultTracks(unknown).map(track=>track.curves.map(curve=>curve.position)),[[2]]);
  assert.equal(curveView(known,1,'#000').unit,null);
});

test('a gamma ray scale widens for shales and a constant diameter gives way to a caliper',()=>{
  const rows=Array.from({length:20},(_,i)=>`${i+1} ${i<2?200:50} 8.5 ${8+i/10}`);
  const logs=source(['GR.GAPI :','BS.in : Bit size','CALI.in :'],rows);
  assert.equal(defaultScale(logs,1).right,300);
  assert.equal(defaultScale(source(['GR.GAPI :'],rows.map((row,i)=>`${i+1} ${i<1?200:50}`)),1).right,150);
  assert.deepEqual(defaultTracks({...logs,quantities:{1:'gamma_ray_gapi',2:'hole_diameter_m',3:'hole_diameter_m'}})[0].curves.map(curve=>curve.position),[1,3]);
});

test('review facts describe only present samples',()=>{
  const logs=source(['A.weird :','GR.API :'],['1 -999.25 3','2 4 -999.25']).logs;
  const {count,from,to,min,max}=summarizeCurve(logs.curves[0],logs.depthsM);
  assert.deepEqual([count,from,to,min,max],[1,2,2,4,4]);
  assert.deepEqual(quantitiesFor('weird'),[]);
  assert.ok(quantitiesFor('mm').includes('hole_diameter_m'));
  assert.equal(uniqueName('W',['W','W (2)']),'W (3)');
});

test('intervals stay inside the well',()=>{
  const full=fullInterval([source(['A. :'],['100 1','200 1'])]);
  assert.deepEqual(full,{from:100,to:200});
  assert.deepEqual(limitInterval({from:190,to:210},full),{from:180,to:200});
  assert.deepEqual(zoomInterval({from:100,to:200},.5,120,full),{from:110,to:160});
  assert.deepEqual(zoomInterval({from:110,to:160},10,120,full),full);
});

test('core points keep source depths, well choice and row identity',()=>{
  const table={headers:['Well','Depth','Porosity','k'],rows:[['A','100','12','1'],['B','100','30','9'],['A','','13','2'],['A','110','','0']]};
  const local={id:'c',name:'c',decimal:'.',table,units:{1:{quantity:'depth_m',unit:'ft'},2:{quantity:'porosity_fraction',unit:'%'},3:{quantity:'absolute_permeability_m2',unit:'mD'}}};
  local.identity=sourceIdentity('c',table);
  const core={id:'c',name:'c',kind:'local',local};
  const found=coreFields(core);
  assert.equal(found.guess,found.wellFields[0].ref);
  assert.deepEqual(wellValues(core,found.guess),['A','B']);
  const [porosity,permeability]=firstCoreFields(found.values);
  assert.deepEqual([porosity.name,permeability.name],['Porosity','k']);
  const link={sourceId:'c',wellField:found.guess,well:'A'};
  const result=corePoints(core,link,porosity.ref);
  assert.deepEqual([result.points.length,result.missing],[1,2]);
  near(result.points[0].depth,30.48);
  assert.deepEqual([result.points[0].value,result.points[0].ref],[12,local.identity.rows[0]]);
  assert.equal(corePoints(core,{...link,wellField:''},porosity.ref).points.length,2);
  assert.equal(corePoints(core,link,porosity.ref,new Set()).points.length,0);
  assert.equal(coreFields({...core,local:{...local,units:{}}}),undefined);
  assert.deepEqual(coreScale([{value:.05},{value:300},{value:0}],true),{left:.01,right:1000,log:true});
});
