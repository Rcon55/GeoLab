import {memo,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {PointerEvent} from 'react';
import {moveTie,removeTie} from '../../../../src/geolab/log_picking.ts';
import type {Tie} from '../../../../src/geolab/log_picking.ts';
import {useLanguage} from '../i18n';
import type {CorePoint} from '../logs/coreOverlay';
import type {LogSource} from '../logs/logSource';
import {applyRule} from '../../../../src/geolab/units/dictionary.ts';
import {curveLine,displayRule,trackPosition} from '../logs/trackModel';
import type {DrawnTrack,Interval,LinePoint} from '../logs/trackModel';
import {dragPlace,roundDepth} from './layering';
import type {DragPlace} from './layering';
import {coreShift,matchedDepths,moves,runAt,sameCurve,tieShift,tiesOf} from './matching';
import {shiftText} from './readingTable';
import {useDrag} from './useDrag';
import {useDragEdges} from './useDragEdges';
import type {PickingTools} from './usePicking';

const grab=6,join=3,pale=.35;
type Press={y:number;moved:boolean;id?:string;/** From the line or the start of the drag to the pointer, px. */offset:number};
type Drag={id:string}&(DragPlace|{shift:number});
type Shape={line?:LinePoint[];points?:[x:number,depth:number][];color:string;track:number;alpha:number};

/** Curves and core that are being matched. They are drawn here and not on the chart, so they follow the pointer. */
function MatchLayer({tools,tracks,sources,points,interval,full,setInterval,margin,axis,gap}:{tools:PickingTools;tracks:readonly DrawnTrack[];sources:readonly LogSource[];
  /** Core at the depths of its source, by measurement. */points:ReadonlyMap<string,{points:readonly CorePoint[]}>;interval:Interval;full:Interval;setInterval:(interval:Interval)=>void;
  margin:number;/** Space before the first track, px. */axis:number;/** Between tracks, px. */gap:number}){
  const {t,language}=useLanguage();
  const {mode,matching,step,depthText}=tools,{match,on,set,ties,runs,depths,coreMoves,chosen,setChosen,tie,moveTo,untie,shiftTo,refusal,link}=matching,active=mode==='matching';
  const area=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),press=useRef<Press|null>(null),pointer=useRef(0);
  const [size,setSize]=useState({width:1,height:1}),{drag,setDrag,dragged}=useDrag<Drag>(),[hover,setHover]=useState<{id?:string;depth?:number}>({});
  useLayoutEffect(()=>{
    const measure=()=>{const box=area.current;if(box?.clientHeight)setSize({width:box.clientWidth,height:Math.max(1,box.clientHeight-2*margin)});};
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(area.current!);
    return ()=>observer.disconnect();
  },[margin]);
  const {height}=size,perPixel=(interval.to-interval.from)/height,wide=(size.width-axis)/Math.max(1,tracks.length),inner=Math.max(1,wide-gap);
  const topOf=(depth:number)=>margin+(depth-interval.from)/perPixel,depthAt=(y:number)=>Math.min(interval.to,Math.max(interval.from,interval.from+(y-margin)*perPixel));
  const local=(event:PointerEvent)=>event.clientY-area.current!.getBoundingClientRect().top;

  /** Ties as they are while one of them is dragged. */
  const shownTies=useMemo<readonly Tie[]>(()=>!drag||!('depth' in drag)?ties:drag.target?removeTie(ties,drag.id):moveTie(ties,drag.id,drag.depth),[ties,drag]);
  const shiftNow=(run:{id:string;shift:number})=>drag&&'shift' in drag&&drag.id===run.id?drag.shift:on?run.shift:0;
  const extents=useMemo(()=>{
    const found=new Map<string,{from:number;to:number;count:number}>();
    for(const depth of depths){const run=runAt(runs,depth);if(!run)continue;const now=found.get(run.id);found.set(run.id,now?{from:Math.min(now.from,depth),to:Math.max(now.to,depth),count:now.count+1}:{from:depth,to:depth,count:1});}
    return found;
  },[depths,runs]);
  const curves=useMemo(()=>active?tracks.flatMap((track,index)=>track.curves.flatMap(curve=>{
    const from=sources.find(item=>item.id===curve.logId),own=from?.logs.curves[curve.position-1];
    if(!from||!own)return [];
    const rule=displayRule(from,curve.position,curve.unit),place=trackPosition(curve.scale),held=!!set?.curves.some(item=>sameCurve(item,curve));
    const draw=(depths:Float64Array)=>curveLine(depths,own.values,value=>place(applyRule(value,rule)),interval,height).line;
    return [{track:index,color:curve.color,held,ties:tiesOf(match,curve),depths:from.logs.depthsM,draw}];
  })):[],[active,tracks,sources,set,match,interval,height]);
  const ghosts=useMemo(()=>curves.filter(({held,ties})=>held&&drag&&'depth' in drag||moves(ties)).map(({draw,depths,color,track}):Shape=>({line:draw(depths),color,track,alpha:pale})),[curves,!!drag]);
  const held=useMemo(()=>curves.filter(curve=>curve.held).map(({draw,depths,color,track}):Shape=>({line:draw(matchedDepths(depths,on?shownTies:[])),color,track,alpha:1})),[curves,shownTies,on]);
  const core=useMemo(()=>active&&link?tracks.flatMap((track,index)=>track.core.flatMap((item):Shape[]=>{
    const own=points.get(item.field)?.points??[],place=trackPosition(item.scale),seen=(depth:number)=>depth>=interval.from&&depth<=interval.to;
    const at=(shift:(depth:number)=>number)=>own.flatMap(({depth,value}):[number,number][]=>{const x=place(value),stands=depth+shift(depth);return Number.isNaN(x)||!seen(stands)?[]:[[x,stands]];});
    const dragged=(depth:number)=>{const run=runAt(runs,depth);return run?shiftNow(run):0;},shift=coreMoves?dragged:(depth:number)=>coreShift(match,link,depth);
    return [{points:own.flatMap(({depth,value}):[number,number][]=>shift(depth)&&seen(depth)&&!Number.isNaN(place(value))?[[place(value),depth]]:[]),color:item.color,track:index,alpha:pale},...coreMoves?[{points:at(dragged),color:item.color,track:index,alpha:1}]:[]];
  })):[],[active,link,tracks,points,runs,coreMoves,match,on,interval,drag]);

  useLayoutEffect(()=>{
    const element=canvas.current!,ratio=devicePixelRatio||1,shapes=[...ghosts,...held,...core],context=element.getContext('2d');
    element.width=shapes.length?Math.round(size.width*ratio):0;element.height=element.width&&Math.round((height+2*margin)*ratio);
    if(!context||!element.width)return;
    context.scale(ratio,ratio);context.lineWidth=1.2;context.lineJoin='round';
    for(const {line,points,color,track,alpha} of shapes){
      const left=axis+track*wide;
      context.save();context.beginPath();context.rect(left,margin,inner,height);context.clip();
      context.globalAlpha=alpha;context.strokeStyle=context.fillStyle=color;
      context.beginPath();
      let gapped=true;
      for(const [x,depth] of line??[]){
        if(x===null||depth===null){gapped=true;continue;}
        const px=left+x*inner,py=topOf(depth);
        if(gapped)context.moveTo(px,py);else context.lineTo(px,py);
        gapped=false;
      }
      context.stroke();
      for(const [x,depth] of points??[]){context.beginPath();context.arc(left+x*inner,topOf(depth),4.5,0,7);context.fill();}
      context.restore();
    }
  },[ghosts,held,core,size,interval,margin,axis,gap,tracks.length]);

  const cancel=()=>{press.current=null;setDrag(null);};
  useEffect(()=>{cancel();setHover({});},[mode,set,coreMoves]);
  function nearest(y:number){
    if(coreMoves){
      const near=runs.filter(run=>{const own=extents.get(run.id),shift=on?run.shift:0;return own&&y>=topOf(own.from+shift)-grab&&y<=topOf(own.to+shift)+grab;});
      return (near.find(run=>run.id===chosen)??near[0])?.id;
    }
    return ties.map(tie=>({id:tie.id,away:Math.abs(topOf(tie.depth)-y)})).filter(({away})=>away<=grab).sort((a,b)=>a.away-b.away)[0]?.id;
  }
  function follow(){
    const start=press.current;
    if(!start?.id||!start.moved)return;
    if(coreMoves){const run=runs.find(item=>item.id===start.id);if(run)setDrag({id:run.id,shift:roundDepth(interval.from+(pointer.current-margin)*perPixel-start.offset)});return;}
    const at=Math.min(full.to,Math.max(full.from,depthAt(pointer.current-start.offset)));
    setDrag({id:start.id,...dragPlace({boundaries:ties,beds:[]},start.id,at,depth=>depth,Math.max(step,join*perPixel),step)});
  }
  const latest=useRef(follow);
  latest.current=follow;
  useLayoutEffect(()=>{latest.current();},[interval,height]);
  useDragEdges(!!drag,{interval,full,setInterval,height,margin,still:!!drag&&'target' in drag&&!!drag.target,pointer:()=>pointer.current,cancel});

  const onDown=(event:PointerEvent<HTMLDivElement>)=>{
    if(event.button!==0)return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const y=local(event),id=refusal()?undefined:nearest(y),tie=ties.find(item=>item.id===id),run=runs.find(item=>item.id===id);
    // A core interval is taken anywhere, so the distance is kept in metres.
    press.current={y,moved:false,id,offset:coreMoves?interval.from+(y-margin)*perPixel-(run?.shift??0):tie?y-topOf(tie.depth):0};
    if(id)setChosen(id);
  };
  const onMove=(event:PointerEvent<HTMLDivElement>)=>{
    const y=local(event),start=press.current;
    pointer.current=y;
    if(start){
      if(!start.id||!start.moved&&Math.abs(y-start.y)<join)return;
      start.moved=true;follow();
      return;
    }
    const id=refusal()?undefined:nearest(y);
    setHover({id,depth:!id&&!coreMoves&&!refusal()?roundDepth(depthAt(y)):undefined});
  };
  const onUp=(event:PointerEvent<HTMLDivElement>)=>{
    const start=press.current,y=local(event);
    if(!start)return;
    const drag=dragged.current;
    cancel();
    if(drag&&'shift' in drag)shiftTo(drag.id,drag.shift);
    else if(drag&&'depth' in drag){if(drag.target)untie(drag.id);else moveTo(drag.id,drag.depth);}
    else if(!start.id&&Math.abs(y-start.y)<join&&y>=margin&&y<=height+margin){if(coreMoves)setChosen(null);else tie(depthAt(y));}
  };

  const owned=tracks.flatMap((track,index)=>(coreMoves?track.core.length>0:track.curves.some(curve=>set?.curves.some(item=>sameCurve(item,curve))))?[index]:[]),shown=owned.length?owned:tracks.map((_,index)=>index);
  const ghost=!drag&&hover.depth,heldId=drag?.id??hover.id??chosen,number=(shift:number)=>shiftText(shift,language);
  const lines=ties.flatMap(tie=>{
    const depth=drag&&'depth' in drag&&drag.id===tie.id?drag.depth:tie.depth;
    return depth<interval.from||depth>interval.to?[]:[{tie,depth,merging:!!drag&&'target' in drag&&!!drag.target&&(drag.id===tie.id||drag.target===tie.id)}];
  });
  const label=(()=>{
    if(coreMoves){
      const run=runs.find(item=>item.id===heldId),own=run&&extents.get(run.id);
      if(!run||!own)return null;
      const shift=shiftNow(run),top=Math.min(interval.to,Math.max(interval.from,own.from+shift));
      return {depth:top,text:t('Core')+' '+depthText(own.from)+'–'+depthText(own.to)+' '+t('m'),note:t('shift')+' '+number(shift)+' '+t('m')};
    }
    const line=lines.find(({tie})=>tie.id===heldId);
    if(line)return {depth:line.depth,text:depthText(line.depth)+' '+t('m'),note:line.merging?t('Release to merge'):t('shift')+' '+number(line.depth-line.tie.source)+' '+t('m')};
    return typeof ghost==='number'?{depth:ghost,text:depthText(ghost)+' '+t('m'),note:''}:null;
  })();
  const path=(depth:number,source:number)=>shown.map(track=>{const left=axis+track*wide;return `M${left} ${(topOf(source)-margin).toFixed(1)}L${left+14} ${(topOf(depth)-margin).toFixed(1)}H${(left+inner).toFixed(1)}`;}).join('');
  if(!active)return null;
  return <div ref={area} className={'pick-layer pick-matching'+(heldId&&(hover.id||drag)?' pick-held':matching.moving&&!coreMoves?' pick-cross':'')} data-testid="match-layer" style={{clipPath:`inset(0 0 0 ${axis}px)`}}
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={cancel} onPointerLeave={()=>{if(!press.current)setHover({});}}>
    <canvas ref={canvas} className="match-canvas" aria-hidden/>
    <div className="pick-window" style={{top:margin,bottom:margin}}>
      <svg className="pick-readings" width="100%" height="100%" aria-hidden="true">
        {coreMoves&&runs.map(run=>{
          const own=extents.get(run.id);
          if(!own)return null;
          const shift=shiftNow(run),from=topOf(own.from+shift)-margin-5,tall=(own.to-own.from)/perPixel+10;
          return <g key={run.id} className={'match-run'+(run.id===heldId?' pick-active':'')} data-shift={shift}>{shown.map(track=><rect key={track} x={axis+track*wide+1} y={from} width={Math.max(1,inner-2)} height={tall}/>)}</g>;
        })}
        {set&&on&&lines.map(({tie,depth,merging})=><path key={tie.id} className={'match-tie'+(tie.id===heldId?' pick-active':'')+(merging?' pick-merge':'')} d={path(depth,tie.source)} data-depth={depth} data-shift={roundDepth(tieShift({...tie,depth}))}/>)}
        {typeof ghost==='number'&&<path className="match-tie match-ghost" d={path(ghost,ghost)}/>}</svg>
      {label&&<output className="pick-label reading-label" style={{top:Math.min(height-36,Math.max(0,topOf(label.depth)-margin+3))}}>{label.text}{label.note&&<small>{label.note}</small>}</output>}
    </div>
  </div>;
}
export default memo(MatchLayer);
