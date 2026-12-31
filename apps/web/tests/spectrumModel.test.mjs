import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSpectrum} from '../../../src/geolab/log_spectra.ts';
import {readEdges} from '../src/logs/logSource.ts';
import {defaultTracks,spectrumTrack,timeScale} from '../src/logs/trackModel.ts';
import {amplitudeReader,defaultColorScale,monotoneSlopes,outsideColors,rowState,spectrumAxis,spectrumCurves,spectrumRows} from '../src/logs/spectrumModel.ts';
import {objectTree} from '../src/objects/nodes.ts';

const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,actual+' is not '+expected);
function well(count,values,edgesMs,depth=i=>1000+i*.1){
  const depthsM=Float64Array.from({length:count},(_,i)=>depth(i));
  const curves=values.map((value,bin)=>({position:bin+1,name:'B'+(bin+1),unit:'pu',description:'',shape:[1],origin:'unknown',values:Float64Array.from(depthsM,(_,i)=>value(i))}));
  const logs={well:'W',depthsM,curves};
  return {logs,spectrum:{id:'s',...buildSpectrum(logs,{name:'S',positions:curves.map(({position})=>position),kind:'separate',edgesMs,porosity:null})}};
}
const rows=({logs,spectrum},interval,pixels,density=false)=>spectrumRows(logs.depthsM,amplitudeReader(logs,spectrum,density),spectrum.positions.length,interval,pixels);

test('a bed of one sample keeps its value among 40,000 depths',()=>{
  const found=rows(well(40000,[()=>1,i=>i===23456?9:0],null),{from:1000,to:5000},600);
  assert.equal(found.decimated,true);
  assert.deepEqual([...found.values].filter((_,i)=>i%2).filter(value=>value===9).length,1);
  assert.equal(found.values[Math.floor((3345.6-1000)/4000*600)*2+1],9);
  assert.ok(found.states.every(state=>state===rowState.recorded));
});

test('crowded depths keep recorded spectra, the median of each interval',()=>{
  const item=well(40000,[i=>i%7,i=>i===23456?90:0],null),read=amplitudeReader(item.logs,item.spectrum,false);
  const found=spectrumCurves(item.logs.depthsM,read,2,{from:1000,to:5000},600,40);
  assert.equal(found.thinned,true);
  assert.ok(found.depths.length<=101&&found.depths.every((depth,i)=>!i||depth>found.depths[i-1]));
  // A spike of one sample is not typical, and the sums run from 0 to 6.
  assert.ok(found.values.slice(1,-1).every(([first,second])=>second===0&&first>=2&&first<=4));
  // Every curve is a recorded spectrum, not a mix of neighbours.
  found.depths.forEach((depth,i)=>assert.equal(found.values[i][0],Math.round((depth-1000)*10)%7));
  // A moved view keeps the curves it shares with the previous one.
  const moved=spectrumCurves(item.logs.depthsM,read,2,{from:1500,to:5500},600,40).depths.filter(depth=>depth<4900&&depth>1600);
  assert.deepEqual(moved,found.depths.filter(depth=>depth<4900&&depth>1600));
});

test('curves skip missing depths, include those rising from below and never overshoot',()=>{
  const item=well(101,[()=>1,i=>i===50?NaN:2],null),read=amplitudeReader(item.logs,item.spectrum,false);
  const found=spectrumCurves(item.logs.depthsM,read,2,{from:1004.8,to:1005.2},400,40);
  assert.equal(found.thinned,false);
  assert.ok(!found.depths.includes(item.logs.depthsM[50])&&found.depths.some(depth=>depth>1005.25));
  assert.deepEqual(monotoneSlopes([0,1,2,3],[0,5,5,0]),[0,0,0,0]);
});

test('missing, zero and unrecorded depths stay different',()=>{
  // 1000.0 is zero, 1000.1 misses one column, then nothing is recorded down to 1010.
  const found=rows(well(4,[()=>0,i=>i===1?NaN:0],null,i=>[1000,1000.1,1010,1010.1][i]),{from:1000,to:1010.1},101);
  assert.deepEqual([...found.states.slice(0,4)],[rowState.recorded,rowState.missing,rowState.outside,rowState.outside]);
  assert.equal(found.values[0],0);
});

test('a pixel between samples takes the closest depth, also in a file recorded upwards',()=>{
  const item=well(11,[i=>10-i,()=>0],null,i=>1001-i*.1),found=rows(item,{from:1000,to:1001},100);
  assert.equal(found.decimated,false);
  assert.equal(found.values[4*2],0);
  assert.equal(found.values[6*2],1);
  assert.equal(found.values[52*2],5);
});

test('the axis follows the boundaries and an open bin has no density',()=>{
  const item=well(2,[()=>1,()=>2,()=>3],[null,1,10,1000]),axis=spectrumAxis(item.spectrum);
  assert.deepEqual(axis.times,{left:.1,right:1000});
  [0,.25,.5,1].forEach((edge,index)=>near(axis.edges[index],edge));
  assert.deepEqual(axis.ticks.map(({label})=>label),[.1,1,10,100,1000]);
  const bins=new Float64Array(3);
  assert.equal(amplitudeReader(item.logs,item.spectrum,true)(0,bins),true);
  assert.deepEqual([...bins],[NaN,2,1.5]);
  assert.deepEqual(timeScale(item.spectrum),{left:.1,right:1000,log:true});
});

test('unknown times leave numbered bins and no time axis',()=>{
  const {spectrum}=well(2,[()=>1,()=>2,()=>3],null),axis=spectrumAxis(spectrum);
  assert.equal(axis.times,null);
  assert.deepEqual(axis.ticks.map(({label})=>label),[1,2,3]);
  assert.equal(timeScale(spectrum),null);
});

test('rare peaks do not set the colors and are counted',()=>{
  const {logs,spectrum}=well(1000,[()=>1,i=>i===5?100:i===6?-1:1],null),scale=defaultColorScale(logs,spectrum,false);
  assert.ok(scale.low===0&&scale.high>=1&&scale.high<2);
  assert.deepEqual(outsideColors(logs,spectrum,false,scale),{below:1,above:1});
  assert.deepEqual(defaultColorScale(...Object.values(well(3,[()=>0,()=>0],null)),false),{low:0,high:1});
});

test('boundaries are read with either decimal mark and may leave the first bin open',()=>{
  assert.deepEqual(readEdges('0,5 1; 2\n4',3),[.5,1,2,4]);
  assert.deepEqual(readEdges('0.5 1 2',3),[null,.5,1,2]);
  assert.equal(readEdges(' ',3),null);
});

test('a well shows its spectra as tracks and tree objects',()=>{
  const {logs,spectrum}=well(5,[()=>1,()=>2],null),source={id:'log:1',name:'W',fileName:'',checksum:'',logs,quantities:{},spectra:[spectrum],images:[]};
  assert.equal(defaultTracks(source).at(-1).spectrum.spectrumId,'s');
  assert.equal(spectrumTrack(source,spectrum).curves.length,0);
  const [node]=objectTree({datasets:[],publicDatasets:[],logs:[source]})[0].children;
  assert.deepEqual(node.children[0].action,{type:'spectrum',id:'s',logId:'log:1'});
});
