import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ImageParts,firstColors,imageLevel,imagePixels,imageRaster,partsFor,pixelState,readImage,slidingLimits,variantFor,windowPixels} from '../src/logs/imageModel.ts';

// 6000 rows of 12 points every 0.01 m from 2000 m. A stripe of 900 stands at point 3 once turned by +bearing.
const bytes=readFileSync(new URL('../../../tests/fixtures/borehole_image.geolab-image',import.meta.url));
const view=(parts,more={})=>({imageId:'i',logId:'l',turn:0,north:'',order:'',colors:firstColors(parts.manifest),...more});
/** Waits until everything a view asked for is read. */
async function load(parts,wanted){
  parts.want('test',wanted);
  while(wanted.some(({level,variant,index})=>!parts.get(level,variant,index)&&![...parts.problems.keys()].includes([level,variant,index].join('/'))))await new Promise(resolve=>setTimeout(resolve,1));
}
async function raster(parts,own,interval,pixels,margin=0){
  const level=imageLevel(parts,interval,pixels);
  await load(parts,partsFor(parts,level,variantFor(parts,level,own.turn),interval));
  return imageRaster(parts,own,interval,pixels,margin,level);
}

test('the level gives every pixel at least one row',async()=>{
  const parts=await ImageParts.open(new Blob([bytes]));
  assert.deepEqual([{from:2000,to:2060},{from:2000,to:2020},{from:2000,to:2001}].map(interval=>imageLevel(parts,interval,300)),[2,1,0]);
  assert.equal((await raster(parts,view(parts),{from:2000,to:2060},300)).averaged,20);
});

test('turning straightens the stripe at every level and leaves out rows without a bearing',async()=>{
  const parts=await ImageParts.open(new Blob([bytes]));
  for(const [from,to] of [[2005,2055],[2005,2015],[2005,2006]]){
    const straight=await raster(parts,view(parts,{turn:1}),{from,to},200),plain=await raster(parts,view(parts),{from,to},200);
    const column=({values,points},point)=>Array.from({length:200},(_,pixel)=>values[pixel*points+point]);
    assert.ok(column(straight,3).every(value=>value>600),from+'–'+to);
    assert.ok(!column(plain,3).every(value=>value>600));
  }
  const near=await raster(parts,view(parts,{turn:1}),{from:2000.55,to:2000.85},30);
  assert.deepEqual([near.states[0],near.states[10],near.states[29]],[pixelState.recorded,pixelState.missing,pixelState.recorded]);
});

test('missing, zero and unrecorded rows stay different',async()=>{
  const parts=await ImageParts.open(new Blob([bytes])),own=view(parts);
  const found=await raster(parts,own,{from:1999.895,to:2000.505},61);
  assert.equal(found.states[0],pixelState.outside);
  assert.equal(found.states[35],pixelState.missing);
  assert.ok(Number.isNaN(found.values[51*12-7]));
  assert.equal(readImage(parts,own,2000.41,5.5/12).value,0);
  assert.equal(readImage(parts,own,2000.4,5.5/12).state,'missing');
});

test('the cursor reads the recorded number after turning and at any scale',async()=>{
  const parts=await ImageParts.open(new Blob([bytes])),own=view(parts,{turn:1});
  assert.equal(readImage(parts,own,2045,3.5/12).state,'waiting');
  await load(parts,[readImage(parts,own,2045,3.5/12).part]);
  const {value,shown,recorded,depth}=readImage(parts,own,2045,3.5/12);
  assert.equal(value,900);
  assert.ok(Math.abs(depth-2045)<1e-9);
  // Row 4500 has a bearing of 180 degrees, six points of twelve.
  assert.deepEqual([shown,recorded],[90,270]);
  assert.equal(readImage(parts,own,2000.7,.5).state,'no-bearing');
});

test('a sliding window follows the values around a row',async()=>{
  const values=Float32Array.from({length:40},(_,index)=>index<20?index%2:100+index%2),item={points:2,pixels:20,margin:0,values,states:new Uint8Array(20),averaged:1,complete:true};
  const limits=slidingLimits(item,{min:0,max:1023},2);
  assert.deepEqual([...limits.slice(0,2)],[0,1]);
  assert.deepEqual([...limits.slice(-2)],[100,101]);
  assert.equal(windowPixels(2,{from:0,to:10},500),50);
});

test('colors do not change values and a damaged part is marked',async()=>{
  const broken=Buffer.from(bytes),name=Buffer.from('rows/0/recorded/1');
  broken[broken.indexOf(name)+name.length+40]^=255;
  const parts=await ImageParts.open(new Blob([broken])),own=view(parts),found=await raster(parts,own,{from:2010,to:2010.5},50),before=found.values.slice();
  const colors=imagePixels(found,parts.manifest,own.colors,0);
  assert.deepEqual(found.values,before);
  assert.deepEqual([found.states[0],found.states[49]],[pixelState.recorded,pixelState.damaged]);
  assert.deepEqual([...colors.slice(-4)],[0xc2,0x2f,0x4b,255]);
  assert.equal(readImage(parts,own,2010.4,.5).state,'damaged');
  // The same file chosen again clears the mark, another file does not fit.
  assert.equal(await parts.replace(new Blob([bytes])),true);
  assert.equal(parts.problems.size,0);
});
