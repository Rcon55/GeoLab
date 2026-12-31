import {binDecades,spectrumReader} from '../../../../src/geolab/log_spectra.ts';
import type {LogSpectrum} from '../../../../src/geolab/log_spectra.ts';
import type {LogSet} from '../../../../src/geolab/well_logs.ts';
import type {Interval} from './trackModel.ts';

/** Amplitudes at the two ends of the color ramp. Curves start from zero and reach their full height at `high`. */
export type ColorScale={low:number;high:number};
export type SpectrumView={spectrumId:string;logId:string;
  /** Amplitude per decade of T2, so that bins of different width can be compared. */
  density:boolean;scale:ColorScale;
  /** A curve at every depth, as NMR logs are usually printed, or a color map. */
  display:'curves'|'map';
  /** Height of a curve at the `high` amplitude, pixels. Curves may cover the ones above. */
  height:number};
export const curveHeights=[20,40,70,110];
/** Closer curves would merge into a solid fill. */
export const curveSpacing=6;
export type SpectrumAxis={
  /** Boundaries of the bins across the track, from 0 to 1. */
  edges:number[];ticks:{x:number;label:number}[];
  /** Relaxation times at the edges of the track, or null when bins are only numbered. */
  times:{left:number;right:number}|null;
};

/** A bin open below takes the width of its neighbour. The width is only a place to draw it. */
export function spectrumAxis({edgesMs,positions}:LogSpectrum):SpectrumAxis{
  const count=positions.length;
  if(!edgesMs){
    const step=Math.ceil(count/7);
    return {edges:Array.from({length:count+1},(_,index)=>index/count),times:null,
      ticks:positions.flatMap((_,index)=>index%step?[]:[{x:(index+.5)/count,label:index+1}])};
  }
  const known=edgesMs.map((edge,index)=>edge??edgesMs[index+1]!*edgesMs[index+1]!/edgesMs[index+2]!);
  const left=known[0],right=known[count],start=Math.log10(left),span=Math.log10(right)-start;
  const ticks=[];
  for(let power=Math.ceil(start-1e-9);power<=start+span+1e-9;power++)ticks.push({x:(power-start)/span,label:Number((10**power).toPrecision(1))});
  return {edges:known.map(edge=>(Math.log10(edge)-start)/span),ticks,times:{left,right}};
}

/** Reads shown amplitudes of one depth. A bin without a width has no density and becomes NaN. */
export function amplitudeReader(logs:LogSet,spectrum:LogSpectrum,density:boolean){
  const read=spectrumReader(logs,spectrum);
  if(!density)return read;
  const widths=binDecades(spectrum);
  return (row:number,target:Float64Array)=>{
    if(!read(row,target))return false;
    for(let index=0;index<widths.length;index++)target[index]/=widths[index];
    return true;
  };
}

function eachAmplitude(logs:LogSet,spectrum:LogSpectrum,density:boolean,visit:(value:number)=>void){
  const read=amplitudeReader(logs,spectrum,density),bins=new Float64Array(spectrum.positions.length);
  for(let row=0;row<logs.depthsM.length;row++)if(read(row,bins))for(const value of bins)if(!Number.isNaN(value))visit(value);
}
/** From zero to the 99th percentile. Rare peaks take the last color and are counted. */
export function defaultColorScale(logs:LogSet,spectrum:LogSpectrum,density:boolean):ColorScale{
  let max=0,count=0;
  eachAmplitude(logs,spectrum,density,value=>{count++;if(value>max)max=value;});
  if(!max)return {low:0,high:1};
  const cells=new Uint32Array(1000);
  eachAmplitude(logs,spectrum,density,value=>{cells[Math.min(999,Math.max(0,Math.floor(value/max*1000)))]++;});
  let cell=0;
  for(let passed=0;cell<999;cell++){passed+=cells[cell];if(passed>=count*.99)break;}
  return {low:0,high:Number(((cell+1)/1000*max).toPrecision(2))};
}
export function outsideColors(logs:LogSet,spectrum:LogSpectrum,density:boolean,{low,high}:ColorScale){
  let below=0,above=0;
  eachAmplitude(logs,spectrum,density,value=>{if(value<low)below++;else if(value>high)above++;});
  return {below,above};
}
export const validColorScale=({low,high}:ColorScale)=>Number.isFinite(low)&&Number.isFinite(high)&&low<high;

export const rowState={outside:0,missing:1,recorded:2} as const;
export type SpectrumRows={count:number;pixels:number;values:Float64Array;states:Uint8Array;decimated:boolean};
/**
 * One row of bins for each pixel. Where several depths share a pixel, each bin keeps its highest value,
 * so a bed of one sample stays visible. A pixel between samples takes the closest depth.
 */
export function spectrumRows(depths:Float64Array,read:(row:number,target:Float64Array)=>boolean,count:number,{from,to}:Interval,pixels:number):SpectrumRows{
  const values=new Float64Array(pixels*count).fill(NaN),states=new Uint8Array(pixels),bins=new Float64Array(count);
  const length=depths.length,down=length<2||depths[0]<depths[length-1],at=(order:number)=>down?order:length-1-order;
  const step=(to-from)/pixels;
  let next=0,high=length,decimated=false;
  while(next<high){const middle=(next+high)>>1;if(depths[at(middle)]<from)next=middle+1;else high=middle;}
  const put=(pixel:number,row:number)=>{
    if(!read(row,bins)){if(!states[pixel])states[pixel]=rowState.missing;return;}
    states[pixel]=rowState.recorded;
    const offset=pixel*count;
    for(let index=0;index<count;index++)if(!(values[offset+index]>=bins[index]))values[offset+index]=bins[index];
  };
  const gap=(a:number,b:number)=>a<0||b>=length?Infinity:depths[at(b)]-depths[at(a)];
  /** A sample stands for half the way to its closer neighbour, with a margin for rounded depths. */
  const reach=(order:number)=>Math.min(gap(order-1,order),gap(order,order+1),1)*.55;
  for(let pixel=0;pixel<pixels;pixel++){
    const end=pixel===pixels-1?to+step*1e-6:from+(pixel+1)*step,first=next;
    while(next<length&&depths[at(next)]<end){put(pixel,at(next));next++;}
    if(next-first>1)decimated=true;
    if(next>first)continue;
    const center=end-step/2,before=next-1;
    const near=before>=0&&(next>=length||center-depths[at(before)]<=depths[at(next)]-center)?before:next;
    if(near<length&&Math.abs(depths[at(near)]-center)<=reach(near))put(pixel,at(near));
  }
  return {count,pixels,values,states,decimated};
}

export type SpectrumCurves={count:number;depths:number[];values:Float64Array[];/** Some depths have no curve. */thinned:boolean};
/**
 * Recorded spectra that fit the view. Where depths are closer than the spacing, each interval of depth keeps
 * one recorded spectrum, the one with the median sum. The largest would show spikes instead of the rock. Intervals are fixed in depth, so moving
 * the view keeps the same curves.
 */
export function spectrumCurves(depths:Float64Array,read:(row:number,target:Float64Array)=>boolean,count:number,{from,to}:Interval,pixels:number,height:number):SpectrumCurves{
  const step=(to-from)/pixels,slot=step*curveSpacing,length=depths.length,down=length<2||depths[0]<depths[length-1],at=(order:number)=>down?order:length-1-order;
  // Curves below the view still rise into it.
  const first=Math.floor(from/slot)*slot,last=to+height*4*step;
  let low=0,high=length;
  while(low<high){const middle=(low+high)>>1;if(depths[at(middle)]<first)low=middle+1;else high=middle;}
  const result:SpectrumCurves={count,depths:[],values:[],thinned:false},bins=new Float64Array(count);
  let current=NaN,members:{row:number;sum:number}[]=[];
  const keep=()=>{
    if(!members.length)return;
    if(members.length>1)result.thinned=true;
    const {row}=members.sort((a,b)=>a.sum-b.sum)[(members.length-1)>>1],values=new Float64Array(count);
    read(row,values);
    result.depths.push(depths[row]);result.values.push(values);members=[];
  };
  for(let order=low;order<length&&depths[at(order)]<=last;order++){
    const row=at(order),own=Math.floor(depths[row]/slot);
    if(own!==current){keep();current=own;}
    if(!read(row,bins))continue;
    let sum=0;
    for(const value of bins)if(!Number.isNaN(value))sum+=value;
    members.push({row,sum});
  }
  keep();
  return result;
}

/** Slopes of a smooth line through the bins that never rises above them or falls below. */
export function monotoneSlopes(x:readonly number[],y:readonly number[]){
  const last=x.length-1,secant=x.slice(1).map((value,index)=>(y[index+1]-y[index])/(value-x[index]));
  return x.map((_,index)=>{
    if(!index||index===last)return 0;
    const before=secant[index-1],after=secant[index];
    return before*after<=0?0:2*before*after/(before+after);
  });
}

/** One hue from the surface outwards: near zero recedes in both themes. */
const ramp=['#cce3fd','#b6d5f8','#9dc8f7','#84b9f3','#6aabf1','#519ced','#338ced','#257de0','#2370cd','#1b64be','#1757ac','#0f4a96','#0e3d7e'];
export const colorRamp=(dark:boolean)=>dark?[...ramp].reverse():ramp;
const tables=new Map<boolean,Uint8ClampedArray>();
function colorTable(dark:boolean){
  let table=tables.get(dark);
  if(!table){
    const stops=colorRamp(dark).map(color=>[1,3,5].map(start=>parseInt(color.slice(start,start+2),16)));
    table=new Uint8ClampedArray(256*3);
    for(let index=0;index<256;index++){
      const place=index/255*(stops.length-1),stop=Math.min(stops.length-2,Math.floor(place));
      for(let part=0;part<3;part++)table[index*3+part]=stops[stop][part]+(stops[stop+1][part]-stops[stop][part])*(place-stop);
    }
    tables.set(dark,table);
  }
  return table;
}

export type SpectrumDrawing={rows:SpectrumRows;axis:SpectrumAxis;scale:ColorScale;curves?:SpectrumCurves&{interval:Interval;height:number}};
/** Paints the bins as one small image that is stretched over the track. Missing values keep a hatch. */
export function paintSpectrum(context:CanvasRenderingContext2D,{rows:{count,pixels,values,states},axis,scale,curves}:SpectrumDrawing,area:{x:number;y:number;width:number;height:number},dark:boolean){
  const image=new ImageData(count,pixels),table=colorTable(dark),factor=255/(scale.high-scale.low);
  const hatch=document.createElement('canvas');
  hatch.width=hatch.height=6;
  const lines=hatch.getContext('2d')!;
  lines.strokeStyle=dark?'#7d8a99':'#8b98a5';lines.lineWidth=1.2;
  lines.beginPath();
  for(const shift of [-6,0,6]){lines.moveTo(shift-1,7);lines.lineTo(shift+7,-1);}
  lines.stroke();
  const pattern=context.createPattern(hatch,'repeat')!,rowHeight=area.height/pixels;
  context.fillStyle=pattern;
  for(let pixel=0;pixel<pixels;pixel++){
    if(!states[pixel])continue;
    if(states[pixel]===rowState.missing){
      const first=pixel;
      while(pixel+1<pixels&&states[pixel+1]===rowState.missing)pixel++;
      context.fillRect(area.x,area.y+first*rowHeight,area.width,(pixel-first+1)*rowHeight);
      continue;
    }
    if(curves)continue;
    for(let bin=0;bin<count;bin++){
      const value=values[pixel*count+bin];
      if(Number.isNaN(value)){context.fillRect(area.x+axis.edges[bin]*area.width,area.y+pixel*rowHeight,(axis.edges[bin+1]-axis.edges[bin])*area.width,rowHeight);continue;}
      const color=Math.round(Math.min(255,Math.max(0,(value-scale.low)*factor)))*3,target=(pixel*count+bin)*4;
      image.data[target]=table[color];image.data[target+1]=table[color+1];image.data[target+2]=table[color+2];image.data[target+3]=255;
    }
  }
  if(curves){paintCurves(context,curves,axis,scale.high,area,dark);return;}
  const small=document.createElement('canvas');
  small.width=count;small.height=pixels;
  small.getContext('2d')!.putImageData(image,0,0);
  context.imageSmoothingEnabled=false;
  for(let bin=0;bin<count;bin++){
    const left=area.x+axis.edges[bin]*area.width,right=area.x+axis.edges[bin+1]*area.width;
    context.drawImage(small,bin,0,1,pixels,left,area.y,right-left,area.height);
  }
}

/** Draws from the top down, so a curve covers the ones above it and its own baseline stays visible. */
function paintCurves(context:CanvasRenderingContext2D,{depths,values,interval,height}:NonNullable<SpectrumDrawing['curves']>,axis:SpectrumAxis,full:number,area:{x:number;y:number;width:number;height:number},dark:boolean){
  context.save();
  context.beginPath();context.rect(area.x,area.y,area.width,area.height);context.clip();
  context.fillStyle=dark?'#1757ac':'#b6d5f8';context.strokeStyle=dark?'#b6d5f8':'#0f4a96';context.lineWidth=1;context.lineJoin='round';
  const centers=axis.edges.slice(1).map((edge,bin)=>area.x+(edge+axis.edges[bin])/2*area.width);
  depths.forEach((depth,index)=>{
    const base=area.y+(depth-interval.from)/(interval.to-interval.from)*area.height;
    const bins=[...values[index].keys()].filter(bin=>!Number.isNaN(values[index][bin]));
    if(!bins.length)return;
    // Half of the outer bins lies beyond their centers, so the line is level there.
    const x=[area.x+axis.edges[bins[0]]*area.width,...bins.map(bin=>centers[bin]),area.x+area.width];
    const heights=bins.map(bin=>base-values[index][bin]/full*height),y=[heights[0],...heights,heights[heights.length-1]],slopes=monotoneSlopes(x,y);
    const line=new Path2D();
    line.moveTo(x[0],y[0]);
    for(let point=1;point<x.length;point++){
      const third=(x[point]-x[point-1])/3;
      line.bezierCurveTo(x[point-1]+third,y[point-1]+slopes[point-1]*third,x[point]-third,y[point]-slopes[point]*third,x[point],y[point]);
    }
    const body=new Path2D(line);
    body.lineTo(area.x+area.width,base);body.lineTo(x[0],base);body.closePath();
    context.fill(body);context.stroke(line);
  });
  context.restore();
}
