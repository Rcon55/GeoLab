import {localSourceRef} from '../../../../src/geolab/identity.ts';
import {applyRule,baseQuantity,logUnit,logUnitRule,quantityOf,unitConversion,unitRule} from '../../../../src/geolab/units/dictionary.ts';
import type {UnitRule} from '../../../../src/geolab/units/dictionary.ts';
import type {LogCurve} from '../../../../src/geolab/well_logs.ts';
import {firstColors} from './imageModel.ts';
import type {ImageView} from './imageModel.ts';
import type {ImageSource,LogSource,SourceSpectrum} from './logSource.ts';
import {summarizeCurve} from './logSource.ts';
import type {CoreField,CoreView} from './coreOverlay';
import {defaultColorScale,spectrumAxis} from './spectrumModel.ts';
import type {SpectrumView} from './spectrumModel.ts';
import {systemUnit} from '../workspace/unitSystem.ts';
import type {WorkspaceUnits} from '../workspace/unitSystem.ts';

/** Values at the left and right edges of a track. The left one may be larger, as for neutron porosity. */
export type TrackScale={left:number;right:number;log:boolean};
export type CurveView={id:string;logId:string;position:number;color:string;scale:TrackScale;
  /** Display unit, and the unit of the scale. Empty keeps the unit of the file. Null follows the unit system of the workspace, with the scale in the unit of the file. */
  unit:string|null};
/** A curve as it is drawn: the unit system of the workspace is applied. */
export type DrawnCurve=CurveView&{unit:string};
/** Core as it is drawn: its scale is in the shown unit. */
export type DrawnCore=CoreView&{shown:{unit:string;rule:UnitRule}};
export type DrawnTrack=Omit<Track,'curves'|'core'>&{curves:DrawnCurve[];core:DrawnCore[]};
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

const same:UnitRule={factor:1,offset:0};
/** From the unit of the file to the display unit. */
export function displayRule(source:LogSource,position:number,unit:string|null):UnitRule{
  const quantity=source.quantities[position];
  const from=quantity&&logUnitRule(quantity,source.logs.curves[position-1].unit),to=quantity&&unit?unitRule(quantity,unit):undefined;
  return from&&to?{factor:from.factor/to.factor,offset:(from.offset-to.offset)/to.factor}:same;
}
export const inverseRule=({factor,offset}:UnitRule):UnitRule=>({factor:1/factor,offset:-offset/factor});
/** A scale in another unit. Undefined when a logarithm does not exist there. */
function scaleBy({left,right,log}:TrackScale,rule:UnitRule,digits=17):TrackScale|undefined{
  const edge=(value:number)=>{
    // An offset can leave a tail of rounding where zero is meant.
    const size=Math.max(Math.abs(value*rule.factor),Math.abs(rule.offset)),result=applyRule(value,rule);
    return size?Number(Number(result.toFixed(Math.min(100,Math.max(0,13-Math.ceil(Math.log10(size)))))).toPrecision(digits)):result;
  };
  const scale={left:edge(left),right:edge(right),log};
  return validScale(scale)?scale:undefined;
}
/** The unit that the system gives to a curve, or an empty text where the unit of the file stays. */
export function curveSystemUnit(source:LogSource,position:number,system:WorkspaceUnits){
  const quantity=source.quantities[position],own=quantity&&logUnit(quantity,source.logs.curves[position-1].unit),unit=own?systemUnit(system,quantity,own):undefined;
  return unit===undefined||unit===own?'':unit;
}
/** Applies the unit system to a curve that follows it. A unit chosen for the curve goes first. */
export function drawnCurve(source:LogSource,view:CurveView,system:WorkspaceUnits):DrawnCurve{
  if(view.unit!==null)return view as DrawnCurve;
  const unit=curveSystemUnit(source,view.position,system),scale=unit?scaleBy(view.scale,displayRule(source,view.position,unit),10):undefined;
  return scale?{...view,unit,scale}:{...view,unit:''};
}
export function drawnCore(field:CoreField,view:CoreView,system:WorkspaceUnits):DrawnCore{
  const {quantity,unit=''}=field,target=view.unit===null?systemUnit(system,quantity,unit):undefined,rule=target&&target!==unit?unitConversion(quantity!,unit,target):undefined,scale=rule&&scaleBy(view.scale,rule,10);
  return scale?{...view,scale,shown:{unit:target!,rule:rule!}}:{...view,shown:{unit,rule:same}};
}
/** An edge that was not touched keeps its stored value. */
const untouched=(stored:TrackScale,shown:TrackScale,typed:TrackScale,next:TrackScale):TrackScale=>({left:typed.left===shown.left?stored.left:next.left,right:typed.right===shown.right?stored.right:next.right,log:next.log});
/** Keeps a scale of core typed in the unit that is shown. */
export const keptCoreScale=(view:CoreView,{shown,scale:drawn}:DrawnCore,scale:TrackScale):CoreView=>{
  const next=scaleBy(scale,inverseRule(shown.rule));
  return next?{...view,scale:untouched(view.scale,drawn,scale,next)}:view;
};
/** Keeps a scale typed in the unit that is shown. */
export function keptScale(source:LogSource,view:CurveView,shown:DrawnCurve,scale:TrackScale):CurveView{
  if(view.unit!==null||!shown.unit)return {...view,scale};
  const next=scaleBy(scale,inverseRule(displayRule(source,view.position,shown.unit)));
  return next?{...view,scale:untouched(view.scale,shown.scale,scale,next)}:view;
}

const round=(value:number)=>Number(value.toPrecision(6));
export function defaultScale(source:LogSource,position:number,unit:string|null=''):TrackScale{
  const curve=source.logs.curves[position-1],rule=displayRule(source,position,unit),show=(value:number)=>round(applyRule(value,rule));
  const quantity=source.quantities[position],known=quantityOf(quantity??'')?.scale,canonical=quantity&&logUnitRule(quantity,curve.unit);
  if(known&&canonical){
    const edge=(value:number)=>show(applyRule(value,inverseRule(canonical)));
    const scale={left:edge(known.left),right:edge(known.right),log:known.log};
    // Shales often exceed the customary gamma ray range, so a scale from zero is doubled while over 5 % of samples miss it.
    if(!known.log&&known.left===0){
      const present=curve.values.reduce((count,value)=>count+Number(!Number.isNaN(value)),0);
      for(let step=0;step<3&&hiddenSamples(curve.values,rule,scale).outside>present*.05;step++)scale.right*=2;
    }
    return scale;
  }
  const {count,min,max}=summarizeCurve(curve,source.logs.depthsM);
  if(!count)return {left:0,right:1,log:false};
  if(min===max)return {left:show(min-1),right:show(max+1),log:false};
  const pad=(max-min)*.02;
  return {left:show(min-pad),right:show(max+pad),log:false};
}
export const validScale=({left,right,log}:TrackScale)=>Number.isFinite(left)&&Number.isFinite(right)&&left!==right&&(!log||left>0&&right>0);

export function curveView(source:LogSource,position:number,color:string):CurveView{
  return {id:crypto.randomUUID(),logId:source.id,position,color,scale:defaultScale(source,position),unit:null};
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
    const found=filled.filter(curve=>baseQuantity(source.quantities[curve.position])===quantity),recorded=found.filter(varies);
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
export function hiddenSamples(values:Float64Array,rule:UnitRule,scale:TrackScale){
  const place=trackPosition(scale);
  let outside=0,nonpositive=0;
  for(const value of values){
    if(Number.isNaN(value))continue;
    if(scale.log&&value<=0){nonpositive++;continue;}
    const x=place(applyRule(value,rule));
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
