import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BoreholeImage,shift} from '../../../src/geolab/borehole_image.ts';

const fixtures=new URL('../../../tests/fixtures/',import.meta.url);
const bytes=readFileSync(new URL('borehole_image.geolab-image',fixtures)),expected=JSON.parse(readFileSync(new URL('borehole_image.json',fixtures),'utf8'));

test('parts of an image file read the same as in Python',async()=>{
  const image=await BoreholeImage.open(new Blob([bytes])),{points,partRows}=image.manifest;
  for(const {level,start,stop,variant,values} of expected.rows){
    const rows=[];
    for(let row=start;row<stop;row++){
      const part=await image.part(level,variant,Math.floor(row/partRows)),at=row%partRows*points;
      rows.push([...part.subarray(at,at+points)]);
    }
    assert.deepEqual(rows,values);
  }
  for(const [level,depths] of expected.firstDepths.entries())
    [...(await image.depthsM(level)).subarray(0,2)].forEach((depth,index)=>assert.ok(Math.abs(depth-depths[index])<1e-9));
  const bearing=await image.bearingDeg();
  assert.deepEqual([bearing[59],Number.isNaN(bearing[60])],[59,true]);
});

test('rows are turned by the same whole points as in Python',()=>{
  assert.deepEqual(expected.bearings.map(bearing=>shift(bearing,12,1)),expected.plus);
  assert.deepEqual(expected.bearings.map(bearing=>shift(bearing,12,-1)),expected.minus);
});

test('a damaged part is refused while others stay readable',async()=>{
  const broken=Buffer.from(bytes),name=Buffer.from('rows/0/recorded/1');
  broken[broken.indexOf(name)+name.length+40]^=255;
  const image=await BoreholeImage.open(new Blob([broken]));
  assert.equal((await image.part(0,'recorded',0)).length,1024*12);
  await assert.rejects(image.part(0,'recorded',1),{code:'damaged'});
});

test('other files, versions and vanished files have their own messages',async()=>{
  await assert.rejects(BoreholeImage.open(new Blob(['not an archive'])),{code:'format'});
  await assert.rejects(BoreholeImage.open(new Blob([bytes.subarray(0,2000)])),{code:'format'});
  const gone={size:100,slice:()=>({arrayBuffer:()=>Promise.reject(new Error('NotReadableError'))})};
  await assert.rejects(BoreholeImage.open(gone),{code:'gone'});
  // The manifest is stored without compression, so its version can be changed together with the checksum of nothing else.
  const text='"version": 1',other=Buffer.from(bytes);
  other[other.indexOf(text)+text.length-1]='2'.charCodeAt(0);
  await assert.rejects(BoreholeImage.open(new Blob([other])),{code:'damaged'});
});
