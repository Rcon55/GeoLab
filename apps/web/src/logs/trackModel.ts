import {localSourceRef} from '../../../../src/geolab/identity.ts';
import {logQuantities,logUnitFactor} from '../../../../src/geolab/well_logs.ts';
import type {LogCurve} from '../../../../src/geolab/well_logs.ts';
import {firstColors} from './imageModel.ts';
import type {ImageView} from './imageModel.ts';
import type {ImageSource,LogSource,SourceSpectrum} from './logSource.ts';
import {summarizeCurve} from './logSource.ts';
import type {CoreView} from './coreOverlay';
import {defaultColorScale,spectrumAxis} from './spectrumModel.ts';
import type {SpectrumView} from './spectrumModel.ts';

/** Values at the left and right edges of a track. The left one may be larger, as for neutron porosity. */
export type TrackScale={left:number;right:number;log:boolean};
export type CurveView={id:string;logId:string;position:number;color:string;scale:TrackScale;
  /** Display unit. Empty keeps the unit of the file. */
  unit:string};
export type Track={id:string;curves:CurveView[];core:CoreView[];
  /** A spectrum takes the whole track. Only curves in milliseconds join it, on its own axis. */
  spectrum?:SpectrumView;
  /** An image takes the whole track. */
  image?:ImageView};
export type Interval={from:number;to:number};
/** A constant of a model over a curve, in the unit of the file. */
export type TrackMark={logId:string;position:number;/** The value is a relaxation time on this spectrum, ms. Then there is no curve. */spectrum?:string;value:number;interval:Interval;color:string;dash:readonly number[]};
export const maxTracks=8;
/** Depths of the selected rows of this file. Tables of models have such rows. */
export function selectedDepths(selected:Iterable<string>,source:LogSource){
  const own=localSourceRef(source.id),depths:number[]=[];
  for(const ref of selected){
    if(!ref.startsWith('['))continue;
    const [,kind,from,ordinal]=JSON.parse(ref) as string[];
    if(kind==='row'&&from===own&&Number(ordinal)<=source.logs.depthsM.length)depths.push(source.logs.depthsM[Number(ordinal)-1]);
  }
  return depths;
}
export const trackColors=['#1f6fb2','#c2410c','#047857','#7c3aed','#a16207','#be185d'];

/** Customary scales in canonical units. They only place a curve and never change its values. */
const customary:Record<string,TrackScale>={
  gamma_ray_gapi:{left:0,right:150,log:false},
  bulk_density_kg_m3:{left:1950,right:2950,log:false},
  slowness_s_m:{left:140/.3048e6,right:40/.3048e6,log:false},
  hole_diameter_m:{left:.1524,right:.4064,log:false},
  neutron_porosity_fraction:{left:.45,right:-.15,log:false},
  resistivity_ohm_m:{left:.2,right:2000,log:true},
  shale_volume_fraction:{left:0,right:1,log:false},
  porosity_fraction:{left:.5,right:0,log:false},
  bound_fluid_fraction:{left:.5,right:0,log:false},
  relaxation_time_s:{left:.0003,right:3,log:true},
};

/** Factor from the unit of the file to the display unit. */
export function displayFactor(source:LogSource,position:number,unit:string){
  const quantity=source.quantities[position];
  const from=quantity&&logUnitFactor(quantity,source.logs.curves[position-1].unit);
  const to=quantity&&logQuantities[quantity].display[unit];
  return from&&to?from/to:1;
}

const round=(value:number)=>Number(value.toPrecision(6));
export function defaultScale(source:LogSource,position:number,unit=''):TrackScale{
  const curve=source.logs.curves[position-1],factor=displayFactor(source,position,unit);
  const quantity=source.quantities[position],known=customary[quantity];
  if(known){
    const toShown=factor/logUnitFactor(quantity,curve.unit)!;
    const scale={left:round(known.left*toShown),right:round(known.right*toShown),log:known.log};
    // Shales often exceed the customary gamma ray range, so a scale from zero is doubled while over 5 % of samples miss it.
    if(!known.log&&known.left===0){
      const present=curve.values.reduce((count,value)=>count+Number(!Number.isNaN(value)),0);
      for(let step=0;step<3&&hiddenSamples(curve.values,factor,scale).outside>present*.05;step++)scale.right*=2;
    }
    return scale;
  }
  const {count,min,max}=summarizeCurve(curve,source.logs.depthsM);
  if(!count)return {left:0,right:1,log:false};
  if(min===max)return {left:round((min-1)*factor),right:round((max+1)*factor),log:false};
  const pad=(max-min)*.02;
  return {left:round((min-pad)*factor),right:round((max+pad)*factor),log:false};
}
export const validScale=({left,right,log}:TrackScale)=>Number.isFinite(left)&&Number.isFinite(right)&&left!==right&&(!log||left>0&&right>0);

export function curveView(source:LogSource,position:number,color:string):CurveView{
  return {id:crypto.randomUUID(),logId:source.id,position,color,scale:defaultScale(source,position),unit:''};
}

export function spectrumTrack(source:LogSource,spectrum:SourceSpectrum):Track{
  return {id:crypto.randomUUID(),curves:[],core:[],spectrum:{spectrumId:spectrum.id,logId:source.id,density:false,display:'curves',height:40,scale:defaultColorScale(source.logs,spectrum,false)}};
}
export function imageTrack(source:LogSource,image:ImageSource):Track{
  return {id:crypto.randomUUID(),curves:[],core:[],image:{imageId:image.id,logId:source.id,turn:0,north:'',order:'',colors:firstColors(image.parts.manifest)}};
}
/** Scale of a curve in milliseconds over a spectrum. Null when the times of the spectrum are not known. */
export function timeScale(spectrum:SourceSpectrum):TrackScale|null{
  const {times}=spectrumAxis(spectrum);
  return times&&{...times,log:true};
}
export const inMilliseconds=(curve:LogCurve)=>curve.unit.toLowerCase()==='ms';

/** Gamma ray and caliper, resistivity, density with neutron and sonic. Without quantities, the first curves. */
export function defaultTracks(source:LogSource):Track[]{
  const filled=source.logs.curves.filter(curve=>curve.values.some(value=>!Number.isNaN(value)));
  // A constant such as the bit size gives way to a recorded curve of the same quantity.
  const varies=(curve:LogCurve)=>{const first=curve.values.find(value=>!Number.isNaN(value));return curve.values.some(value=>!Number.isNaN(value)&&value!==first);};
  const pick=(quantity:string,limit:number)=>{
    const found=filled.filter(curve=>source.quantities[curve.position]===quantity),recorded=found.filter(varies);
    return (recorded.length?recorded:found).slice(0,limit);
  };
  let groups=[
    [...pick('gamma_ray_gapi',1),...pick('hole_diameter_m',1)],
    pick('resistivity_ohm_m',3),
    [...pick('bulk_density_kg_m3',1),...pick('neutron_porosity_fraction',1),...pick('slowness_s_m',1)],
  ].filter(group=>group.length);
  if(!groups.length)groups=filled.slice(0,3).map(curve=>[curve]);
  return [...groups.map(curves=>({id:crypto.randomUUID(),curves:curves.map((curve,index)=>curveView(source,curve.position,trackColors[index])),core:[]})),
    ...source.spectra.map(spectrum=>spectrumTrack(source,spectrum)),...source.images.map(image=>imageTrack(source,image))].slice(0,maxTracks);
}

/** Position across a track: 0 at the left edge and 1 at the right. NaN where a logarithm does not exist. */
export function trackPosition({left,right,log}:TrackScale){
  if(!log)return (value:number)=>(value-left)/(right-left);
  const start=Math.log10(left),span=Math.log10(right)-start;
  return (value:number)=>value>0?(Math.log10(value)-start)/span:NaN;
}

/** Samples of the whole curve that a scale cannot show. */
export function hiddenSamples(values:Float64Array,factor:number,scale:TrackScale){
  const place=trackPosition(scale);
  let outside=0,nonpositive=0;
  for(const value of values){
    if(Number.isNaN(value))continue;
    if(scale.log&&value<=0){nonpositive++;continue;}
    const x=place(value*factor);
    if(x<-1e-9||x>1+1e-9)outside++;
  }
  return {outside,nonpositive};
}

/** First index whose depth, counted downwards, is not above the given one. */
function lowerBound(depths:Float64Array,depth:number){
  const down=depths.length<2||depths[0]<depths[depths.length-1];
  let low=0,high=depths.length;
  while(low<high){
    const middle=(low+high)>>1;
    if(down?depths[middle]<depth:depths[middle]>depth)low=middle+1;else high=middle;
  }
  return low;
}
/** The recorded sample closest to a depth. Curves are never interpolated. */
export function nearestSample(depths:Float64Array,depth:number){
  const next=lowerBound(depths,depth);
  if(!next)return 0;
  if(next===depths.length)return next-1;
  return Math.abs(depths[next]-depth)<Math.abs(depths[next-1]-depth)?next:next-1;
}

export type LinePoint=[number|null,number|null];
/**
 * Line of the visible interval. Where samples outnumber pixels, each pixel keeps its lowest and highest one,
 * so a peak of one sample stays visible. A gap breaks the line.
 */
export function curveLine(depths:Float64Array,values:Float64Array,place:(value:number)=>number,{from,to}:Interval,pixels:number){
  const down=depths.length<2||depths[0]<depths[depths.length-1];
  // One sample beyond each edge lets the line leave the view.
  const start=Math.max(0,lowerBound(depths,down?from:to)-1);
  let end=lowerBound(depths,down?to:from);
  end=Math.min(depths.length,end+1);
  const line:LinePoint[]=[],step=(to-from)/pixels,decimated=end-start>2*pixels;
  let run=0;
  const add=(x:number,depth:number)=>{line.push([x,depth]);run++;};
  const gap=()=>{
    // A lone sample has no neighbour to be joined to, so it is drawn one pixel high.
    if(run===1){const [x,depth]=line[line.length-1];line[line.length-1]=[x,depth!-step/2];line.push([x,depth!+step/2]);}
    if(run)line.push([null,null]);
    run=0;
  };
  if(!decimated){
    for(let index=start;index<end;index++){
      const x=place(values[index]);
      if(Number.isNaN(x))gap();else add(x,depths[index]);
    }
  }else{
    let pixel=NaN,low=-1,high=-1,lowX=0,highX=0,broken=false;
    const flush=()=>{
      if(low>=0){
        const lowFirst=low<=high;
        add(lowFirst?lowX:highX,depths[lowFirst?low:high]);
        if(low!==high)add(lowFirst?highX:lowX,depths[lowFirst?high:low]);
      }
      if(broken)gap();
      low=high=-1;broken=false;
    };
    for(let index=start;index<end;index++){
      const own=Math.floor((depths[index]-from)/step);
      if(own!==pixel){flush();pixel=own;}
      const x=place(values[index]);
      // A gap shorter than a pixel cannot be drawn. Longer ones break the line before the next value.
      if(Number.isNaN(x)){broken=true;continue;}
      if(broken&&low<0){gap();broken=false;}
      if(low<0||x<lowX){low=index;lowX=x;}
      if(high<0||x>highX){high=index;highX=x;}
    }
    flush();
  }
  gap();
  return {line,decimated};
}

export function fullInterval(sources:readonly LogSource[]):Interval{
  const ends=sources.flatMap(({logs:{depthsM},images})=>[depthsM,...images.map(({parts})=>parts.depths[0])]).flatMap(depths=>[depths[0],depths[depths.length-1]]);
  const from=Math.min(...ends),to=Math.max(...ends);
  return from<to?{from,to}:{from:from-1,to:to+1};
}
/** Keeps an interval inside the full one. Moving past an edge keeps the length. */
export function limitInterval({from,to}:Interval,full:Interval):Interval{
  const length=Math.min(full.to-full.from,Math.max(.5,to-from));
  const start=Math.min(full.to-length,Math.max(full.from,from));
  return {from:start,to:start+length};
}
export function zoomInterval({from,to}:Interval,factor:number,center:number,full:Interval){
  return limitInterval({from:center-(center-from)*factor,to:center+(to-center)*factor},full);
}
