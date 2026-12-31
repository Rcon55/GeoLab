import {BoreholeImage,ImageError,shift} from '../../../../src/geolab/borehole_image.ts';
import type {ImageManifest,ImageProblem,ImageValues,ImageVariant} from '../../../../src/geolab/borehole_image.ts';
import type {Interval} from './trackModel.ts';

export type ImageColors={mode:'whole'|'window'|'manual';/** Height of the sliding window, m. */window:number;low:number;high:number};
export type ImageView={imageId:string;logId:string;
  /** Sign of the bearing that turns the rows. Zero keeps the recorded order. */
  turn:0|1|-1;
  /** North the bearing is counted from. Only the person can state it. */
  north:''|'true'|'magnetic'|'grid';
  /** Order of the points seen from above. Directions cannot be named without it. */
  order:''|'clockwise'|'counterclockwise';colors:ImageColors};
export const imageWindows=[.5,1,2,5,10];
export const memoryLimit=128*2**20;

type PartKey=string;
type Part={level:number;variant:ImageVariant;index:number};
const keyOf=({level,variant,index}:Part):PartKey=>level+'/'+variant+'/'+index;

/** Reads parts on demand and keeps the recent ones. A request that is no longer needed never starts. */
export class ImageParts{
  readonly manifest:ImageManifest;
  readonly depths:readonly Float64Array[];
  readonly bearing:Float64Array|null;
  readonly problems=new Map<PartKey,ImageProblem>();
  /** Absent when the project was opened and the file is not chosen again. */
  private image:BoreholeImage|undefined;
  private kept=new Map<PartKey,ImageValues>();
  private bytes=0;
  private wanted=new Map<unknown,Part[]>();
  private running=new Set<PartKey>();
  private listeners=new Set<()=>void>();
  /** Grows with every part, so a view knows when to draw again. */
  version=0;
  private constructor(manifest:ImageManifest,image:BoreholeImage|undefined,depths:readonly Float64Array[],bearing:Float64Array|null){
    this.image=image;this.manifest=manifest;this.depths=depths;this.bearing=bearing;
  }
  static async open(file:Blob){
    const image=await BoreholeImage.open(file);
    const depths=await Promise.all(image.manifest.levels.map((_,level)=>image.depthsM(level)));
    const parts=new ImageParts(image.manifest,image,depths,await image.bearingDeg());
    // The coarsest level is always there to show while finer parts are read.
    const level=image.manifest.levels.length-1;
    await Promise.all(image.manifest.levels[level].variants.flatMap(variant=>
      Array.from({length:Math.ceil(depths[level].length/image.manifest.partRows)},(_,index)=>parts.read({level,variant,index}))));
    return parts;
  }
  /** An image described by a project. Its file stayed on the disk and has to be chosen again. */
  static restore(manifest:ImageManifest,depths:readonly Float64Array[],bearing:Float64Array|null){
    return new ImageParts(manifest,undefined,depths,bearing);
  }
  get absent(){return !this.image;}
  /** The same file, chosen again after it was moved. */
  async replace(file:Blob){
    const image=await BoreholeImage.open(file);
    if(JSON.stringify(image.manifest)!==JSON.stringify(this.manifest))return false;
    this.image=image;this.problems.clear();
    const level=this.manifest.levels.length-1;
    await Promise.all(this.manifest.levels[level].variants.flatMap(variant=>
      Array.from({length:Math.ceil(this.depths[level].length/this.manifest.partRows)},(_,index)=>this.kept.has(keyOf({level,variant,index}))?undefined:this.read({level,variant,index}))));
    this.changed();this.start();
    return true;
  }
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return ()=>{this.listeners.delete(listener);};};
  private changed(){this.version++;for(const listener of this.listeners)listener();}

  get(level:number,variant:ImageVariant,index:number){
    const key=keyOf({level,variant,index}),values=this.kept.get(key);
    // Reading a part makes it the most recent one.
    if(values){this.kept.delete(key);this.kept.set(key,values);}
    return values;
  }
  /** Replaces what one view asks for. */
  want(view:unknown,parts:Part[]|null){
    if(parts)this.wanted.set(view,parts);else this.wanted.delete(view);
    this.start();
  }
  get waiting(){return this.running.size>0;}
  private start(){
    for(const part of [...this.wanted.values()].flat()){
      if(this.running.size>=4)return;
      const key=keyOf(part);
      if(this.kept.has(key)||this.running.has(key)||this.problems.has(key))continue;
      void this.read(part).then(()=>{this.changed();this.start();});
    }
  }
  private async read(part:Part){
    const key=keyOf(part);
    this.running.add(key);
    try{
      if(!this.image)throw new ImageError('gone');
      const values=await this.image.part(part.level,part.variant,part.index);
      this.kept.set(key,values);this.bytes+=values.byteLength;
      const needed=new Set([...this.wanted.values()].flat().map(keyOf)),last=String(this.manifest.levels.length-1);
      for(const [old,data] of this.kept){
        if(this.bytes<=memoryLimit)break;
        if(needed.has(old)||old.startsWith(last+'/'))continue;
        this.kept.delete(old);this.bytes-=data.byteLength;
      }
    }catch(error){this.problems.set(key,error instanceof ImageError?error.code:'damaged');}
    finally{this.running.delete(key);}
  }
}

/** The coarsest level that still has a row for every pixel. */
export function imageLevel(parts:ImageParts,{from,to}:Interval,pixels:number){
  let level=parts.depths.length-1;
  while(level>0&&rowRange(parts.depths[level],{from,to}).count<pixels)level--;
  return level;
}
function firstAtLeast(depths:Float64Array,depth:number){
  let low=0,high=depths.length;
  while(low<high){const middle=(low+high)>>1;if(depths[middle]<depth)low=middle+1;else high=middle;}
  return low;
}
export function rowRange(depths:Float64Array,{from,to}:Interval){
  const start=firstAtLeast(depths,from),stop=firstAtLeast(depths,to);
  return {start,stop,count:stop-start};
}
export function partsFor(parts:ImageParts,level:number,variant:ImageVariant,interval:Interval):Part[]{
  const {partRows}=parts.manifest,depths=parts.depths[level],{start,stop}=rowRange(depths,interval);
  const first=Math.floor(Math.max(0,start-1)/partRows),last=Math.floor(Math.min(depths.length-1,stop)/partRows);
  return Array.from({length:last-first+1},(_,index)=>({level,variant,index:first+index}));
}
/** A turned average exists only for the levels where turning afterwards would be too late. */
export const variantFor=(parts:ImageParts,level:number,turn:ImageView['turn']):ImageVariant=>{
  const wanted=turn>0?'plus':turn<0?'minus':'recorded';
  return parts.manifest.levels[level].variants.includes(wanted)?wanted:'recorded';
};

export const pixelState={outside:0,missing:1,recorded:2,waiting:3,damaged:4} as const;
export type ImageRaster={points:number;pixels:number;/** Pixels drawn above the view, for the sliding window. */margin:number;
  values:Float32Array;states:Uint8Array;/** Recorded rows behind one pixel. */averaged:number;complete:boolean};

/**
 * One row of points for each pixel: the average of the rows inside it, or the closest row.
 * `margin` rows of pixels are added above and below for colors that depend on neighbours.
 */
export function imageRaster(parts:ImageParts,view:ImageView,interval:Interval,pixels:number,margin:number,level:number):ImageRaster{
  const {points,partRows,levels}=parts.manifest,{step,missing}=levels[level],depths=parts.depths[level],variant=variantFor(parts,level,view.turn);
  const height=pixels+2*margin,size=(interval.to-interval.from)/pixels,top=interval.from-margin*size;
  const values=new Float32Array(height*points).fill(NaN),states=new Uint8Array(height),counts=new Uint16Array(points),sums=new Float64Array(points);
  const turning=view.turn!==0&&variant==='recorded'?view.turn:0;
  let complete=true,next=firstAtLeast(depths,top);
  /** Adds one stored row to the sums. */
  const add=(row:number):number=>{
    const index=Math.floor(row/partRows),part=parts.get(level,variant,index);
    if(!part){
      if(parts.problems.has(keyOf({level,variant,index})))return pixelState.damaged;
      complete=false;return pixelState.waiting;
    }
    let moved=0;
    if(turning){
      const bearing=parts.bearing![Math.min(parts.bearing!.length-1,row*step+(step>>1))];
      if(Number.isNaN(bearing))return pixelState.missing;
      moved=shift(bearing,points,turning);
    }
    const offset=row%partRows*points;
    let some=false;
    for(let point=0;point<points;point++){
      const value=part[offset+point];
      if(value===missing||value!==value)continue;
      const target=point+moved<points?point+moved:point+moved-points;
      sums[target]+=value;counts[target]++;some=true;
    }
    return some?pixelState.recorded:pixelState.missing;
  };
  const reach=(row:number)=>Math.min(row?depths[row]-depths[row-1]:Infinity,row+1<depths.length?depths[row+1]-depths[row]:Infinity,1)*.55;
  for(let pixel=0;pixel<height;pixel++){
    const end=top+(pixel+1)*size,center=end-size/2;
    let state:number=pixelState.outside;
    sums.fill(0);counts.fill(0);
    const put=(row:number)=>{const own=add(row);if(own===pixelState.recorded||state!==pixelState.recorded&&own>state)state=own;};
    if(next<depths.length&&depths[next]<end)while(next<depths.length&&depths[next]<end)put(next++);
    else{
      const before=next-1,near=before>=0&&(next>=depths.length||center-depths[before]<=depths[next]-center)?before:next;
      if(near<depths.length&&Math.abs(depths[near]-center)<=reach(near))put(near);
    }
    states[pixel]=state;
    if(state===pixelState.recorded)for(let point=0;point<points;point++)if(counts[point])values[pixel*points+point]=sums[point]/counts[point];
  }
  const rows=rowRange(depths,interval).count*step;
  return {points,pixels,margin,values,states,averaged:Math.max(1,Math.round(rows/pixels)),complete};
}

/** Pixels still being read show the coarsest level, which is always in memory. */
export function shownRaster(parts:ImageParts,view:ImageView,interval:Interval,pixels:number,margin:number):ImageRaster{
  const level=imageLevel(parts,interval,pixels),raster=imageRaster(parts,view,interval,pixels,margin,level);
  if(raster.complete)return raster;
  const coarse=imageRaster(parts,view,interval,pixels,margin,parts.depths.length-1),{points}=raster;
  raster.states.forEach((state,pixel)=>{
    if(state!==pixelState.waiting)return;
    raster.states[pixel]=coarse.states[pixel];
    raster.values.set(coarse.values.subarray(pixel*points,(pixel+1)*points),pixel*points);
  });
  return raster;
}

const stops=['#1c0d02','#5a2a06','#a55a12','#dd9a3c','#f7d894','#fffbe9'];
export const imageRamp=stops;
export const imageMissing='#6f8fb3';
const missingColor=[0x6f,0x8f,0xb3],damagedColor=[0xc2,0x2f,0x4b];
const ramp=(()=>{
  const colors=stops.map(color=>[1,3,5].map(start=>parseInt(color.slice(start,start+2),16))),table=new Uint8Array(256*3);
  for(let index=0;index<256;index++){
    const place=index/255*(colors.length-1),stop=Math.min(colors.length-2,Math.floor(place));
    for(let part=0;part<3;part++)table[index*3+part]=Math.round(colors[stop][part]+(colors[stop+1][part]-colors[stop][part])*(place-stop));
  }
  return table;
})();

/** Rows of pixels whose values set the colors of one row. */
export const windowPixels=(window:number,{from,to}:Interval,pixels:number)=>Math.max(0,Math.round(window/2/((to-from)/pixels)));

/** Limits of the colors for each visible row: 2nd and 98th percentiles of the rows around it. */
export function slidingLimits({points,pixels,margin,values}:ImageRaster,{min,max}:{min:number;max:number},reach:number){
  const cells=1024,histogram=new Uint32Array(cells),factor=(cells-1)/(max-min||1),limits=new Float64Array(pixels*2).fill(NaN);
  const rows=pixels+2*margin;
  let count=0,first=0,last=0;
  const change=(row:number,by:number)=>{
    for(let index=row*points,end=index+points;index<end;index++){
      const value=values[index];
      if(value!==value)continue;
      histogram[Math.min(cells-1,Math.max(0,Math.round((value-min)*factor)))]+=by;count+=by;
    }
  };
  for(let pixel=0;pixel<pixels;pixel++){
    const own=pixel+margin;
    while(last<rows&&last<=own+reach)change(last++,1);
    while(first<own-reach)change(first++,-1);
    if(!count)continue;
    let cell=0,passed=histogram[0];
    while(passed<count*.02)passed+=histogram[++cell];
    limits[pixel*2]=min+cell/factor;
    while(passed<count*.98)passed+=histogram[++cell];
    limits[pixel*2+1]=min+cell/factor;
  }
  return limits;
}

/** Colors of the visible pixels. Recorded values stay as they are. */
export function imagePixels(raster:ImageRaster,manifest:ImageManifest,colors:ImageColors,reach:number){
  const {points,pixels,margin,values,states}=raster,{statistics}=manifest,data=new Uint8ClampedArray(points*pixels*4);
  const limits=colors.mode==='window'?slidingLimits(raster,statistics,reach):null;
  const [low,high]=colors.mode==='manual'?[colors.low,colors.high]:[statistics.percentile2,statistics.percentile98];
  for(let pixel=0;pixel<pixels;pixel++){
    const state=states[pixel+margin];
    if(state===pixelState.outside||state===pixelState.waiting)continue;
    const from=limits?limits[pixel*2]:low,factor=255/((limits?limits[pixel*2+1]:high)-from||1);
    for(let point=0;point<points;point++){
      const value=values[(pixel+margin)*points+point],target=(pixel*points+point)*4;
      if(state===pixelState.damaged||value!==value){
        const color=state===pixelState.damaged?damagedColor:missingColor;
        data[target]=color[0];data[target+1]=color[1];data[target+2]=color[2];
      }else{
        const color=Math.round(Math.min(255,Math.max(0,(value-from)*factor)))*3;
        data[target]=ramp[color];data[target+1]=ramp[color+1];data[target+2]=ramp[color+2];
      }
      data[target+3]=255;
    }
  }
  return data;
}

export type ImageReading={depth:number;row:number;/** Angle from the mark of the tool. */recorded:number;/** Angle on the turned image. */shown:number|null;
  value:number|null;state:'recorded'|'missing'|'waiting'|'damaged'|'no-bearing'};
/** The recorded number under the cursor, whatever level and colors are drawn. `across` runs from 0 to 1. */
export function readImage(parts:ImageParts,view:ImageView,depth:number,across:number):ImageReading&{part:Part}{
  const {points,partRows,levels}=parts.manifest,depths=parts.depths[0],next=firstAtLeast(depths,depth);
  const row=next>=depths.length||next>0&&depth-depths[next-1]<=depths[next]-depth?next-1:next;
  const shown=Math.min(points-1,Math.max(0,Math.floor(across*points))),bearing=parts.bearing?.[row]??NaN;
  const part:Part={level:0,variant:'recorded',index:Math.floor(row/partRows)},degrees=(point:number)=>point*360/points;
  if(view.turn&&Number.isNaN(bearing))return {depth:depths[row],row,part,recorded:NaN,shown:degrees(shown),value:null,state:'no-bearing'};
  const point=view.turn?(shown-shift(bearing,points,view.turn)+points)%points:shown,values=parts.get(0,'recorded',part.index);
  const base={depth:depths[row],row,part,recorded:degrees(point),shown:view.turn?degrees(shown):null};
  if(!values)return {...base,value:null,state:parts.problems.has(keyOf(part))?'damaged':'waiting'};
  const value=values[row%partRows*points+point];
  return value===levels[0].missing||value!==value?{...base,value:null,state:'missing'}:{...base,value,state:'recorded'};
}
export const firstColors=({statistics:{percentile2,percentile98}}:ImageManifest):ImageColors=>({mode:'whole',window:2,low:percentile2,high:percentile98});
export const validColors=({mode,low,high}:ImageColors)=>mode!=='manual'||Number.isFinite(low)&&Number.isFinite(high)&&low<high;
