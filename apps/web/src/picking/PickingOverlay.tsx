import {memo,useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {PointerEvent} from 'react';
import {Popover} from '@blueprintjs/core';
import {useLanguage} from '../i18n';
import {limitInterval} from '../logs/trackModel';
import type {Interval} from '../logs/trackModel';
import {dragPlace,rockName,rockStyle} from './layering';
import type {DragPlace} from './layering';
import RockList from './RockList';
import type {PickingTools} from './usePicking';

export const columnWidth=86;
const grab=6,join=3,edge=24;
type Press={pointer:number;y:number;moved:boolean;/** Boundary that was taken. */id?:string;/** From the boundary to the pointer, px. */offset:number;bed?:string};

/** Marks over the tracks. Curves are not drawn again while a boundary moves. */
function PickingOverlay({tools,linked,interval,full,setInterval,margin,axis,editRocks}:{tools:PickingTools;/** Beds chosen on other charts. */linked:ReadonlySet<string>;interval:Interval;full:Interval;setInterval:(interval:Interval)=>void;
  /** Space above and below the plot, px. */margin:number;/** Width of the depth scale, px. */axis:number;editRocks:()=>void}){
  const {t,language}=useLanguage();
  const {mode,layering,layers,rocks,boundary,setBoundary,chosen,choose,add,move,merge,place,snapTo,step,depthText}=tools;
  const area=useRef<HTMLDivElement>(null),press=useRef<Press|null>(null),pointer=useRef({y:0,free:false});
  const [height,setHeight]=useState(1);
  const [drag,setDrag]=useState<({id:string}&DragPlace)|null>(null),[hover,setHover]=useState<{id?:string;depth?:number|null;column?:boolean}>({});
  const [listed,setListed]=useState<number|null>(null);
  const editing=mode==='boundaries',perPixel=(interval.to-interval.from)/height;
  useLayoutEffect(()=>{
    const measure=()=>{if(area.current?.clientHeight)setHeight(Math.max(1,area.current.clientHeight-2*margin));};
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(area.current!);
    return ()=>observer.disconnect();
  },[margin]);
  const topOf=(depth:number)=>margin+(depth-interval.from)/perPixel;
  const depthAt=(y:number)=>Math.min(interval.to,Math.max(interval.from,interval.from+(y-margin)*perPixel));
  const local=(event:PointerEvent)=>{const box=area.current!.getBoundingClientRect();return {x:event.clientX-box.left,y:event.clientY-box.top};};
  const inColumn=(x:number)=>!!layering&&x>=axis&&x<axis+columnWidth;
  function nearest(y:number){
    let found:string|undefined,best=grab;
    for(const {id,depth} of layers.boundaries){const away=Math.abs(topOf(depth)-y);if(away<=best){best=away;found=id;}}
    return found;
  }
  const bedAt=(y:number)=>{const depth=depthAt(y),at=layers.boundaries.findIndex(item=>item.depth>depth);return at>0?layers.beds[at-1].id:undefined;};
  /** The boundary follows the pointer, also when the tracks move under it. */
  function follow(){
    const start=press.current;
    if(!start?.id||!start.moved)return;
    const at=Math.min(full.to,Math.max(full.from,depthAt(pointer.current.y-start.offset)));
    setDrag({id:start.id,...dragPlace(layers,start.id,at,pointer.current.free?depth=>depth:snapTo,Math.max(step,join*perPixel),step)});
  }
  const latest=useRef({follow,interval,full,setInterval,drag,height});
  latest.current={follow,interval,full,setInterval,drag,height};
  useLayoutEffect(()=>{latest.current.follow();},[interval,height]);
  const cancel=()=>{press.current=null;setDrag(null);};
  const dragging=!!drag;
  useEffect(()=>{
    if(!dragging)return;
    // Near an edge the tracks move on by themselves.
    const timer=window.setInterval(()=>{
      const {interval,full,setInterval,drag,height}=latest.current,y=pointer.current.y,length=interval.to-interval.from;
      const share=y<edge?y/edge-1:y>height+2*margin-edge?(y-height-2*margin)/edge+1:0;
      if(!share||drag?.target)return;
      const by=length*.03*Math.max(-1,Math.min(1,share)),next=limitInterval({from:interval.from+by,to:interval.to+by},full);
      if(next.from!==interval.from)setInterval(next);
    },60);
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.stopPropagation();event.preventDefault();cancel();}};
    window.addEventListener('keydown',key,true);
    return ()=>{window.clearInterval(timer);window.removeEventListener('keydown',key,true);};
  },[dragging]);
  // A tool that is switched off lets go of everything.
  useEffect(()=>{cancel();setHover({});},[mode,layering?.id]);

  const onDown=(event:PointerEvent<HTMLDivElement>)=>{
    if(event.button!==0)return;
    const {x,y}=local(event),column=inColumn(x),id=editing?nearest(y):undefined;
    if(!editing&&!column)return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const depth=layers.boundaries.find(item=>item.id===id)?.depth;
    press.current={pointer:event.pointerId,y,moved:false,id,offset:depth===undefined?0:y-topOf(depth),bed:column&&!id?bedAt(y):undefined};
    if(id)setBoundary(id);
  };
  const onMove=(event:PointerEvent<HTMLDivElement>)=>{
    const {x,y}=local(event),start=press.current;
    pointer.current={y,free:event.altKey};
    if(start?.id){
      // A press that hardly moves only selects.
      if(!start.moved&&Math.abs(y-start.y)<join)return;
      start.moved=true;follow();
      return;
    }
    const column=inColumn(x),id=editing?nearest(y):undefined;
    setHover({id,column,depth:editing&&!id&&!column?place(depthAt(y),event.altKey):undefined});
  };
  const onUp=(event:PointerEvent<HTMLDivElement>)=>{
    const start=press.current,{x,y}=local(event);
    if(!start)return;
    cancel();
    if(start.id){
      if(drag?.target)merge(start.id,drag.target);else if(drag)move(start.id,drag.depth);
    }else if(inColumn(x)){
      const bed=bedAt(y);
      if(!bed||bed!==start.bed)return;
      choose(bed,event.shiftKey?'range':event.ctrlKey||event.metaKey?'toggle':'one');setListed(y);
    }else if(editing&&!start.bed&&!nearest(y)&&y>=margin&&y<=height+margin)add(depthAt(y),event.altKey);
  };

  const places=layers.boundaries.map(item=>item.id===drag?.id?drag.depth:item.depth),seen=(from:number,to:number)=>to>=interval.from&&from<=interval.to;
  const rockOf=new Map(rocks.map(rock=>[rock.id,rock])),held=drag?.id??hover.id,ghost=!drag&&hover.depth!=null?hover.depth:undefined;
  const label=drag?{depth:drag.depth,note:drag.target?t('Release to merge'):undefined}:ghost!==undefined?{depth:ghost}:held||boundary?{depth:layers.boundaries.find(item=>item.id===(held??boundary))?.depth}:undefined;
  return <div ref={area} className={'pick-layer'+(editing?' pick-editing':'')+(held?' pick-held':'')+(hover.column&&!held?' pick-column-hover':'')} data-testid="pick-layer"
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={cancel} onPointerLeave={()=>{if(!press.current)setHover({});}}>
    <div className="pick-window" style={{top:margin,bottom:margin}}>
      {layering&&<div className="pick-column" style={{left:axis,width:columnWidth-6}}>
        {layers.beds.map((bed,index)=>{
          const from=places[index],to=places[index+1];
          if(!seen(from,to))return null;
          const rock=bed.rock===null?undefined:rockOf.get(bed.rock),top=topOf(Math.max(from,interval.from))-margin,size=(Math.min(to,interval.to)-Math.max(from,interval.from))/perPixel;
          const name=rock?rockName(rock,t):t('Not set');
          return <div key={bed.id} className={'pick-bed'+(chosen.includes(bed.id)||linked.has(bed.id)?' pick-chosen':'')+(bed.skip?' pick-skip':'')} style={{top,height:Math.max(0,size),...rock&&rockStyle(rock)}} data-rock={bed.rock??''}
            title={[bed.name,bed.skip?t('Not interpreted'):name,depthText(from)+'–'+depthText(to)+' '+t('m')].filter(Boolean).join(' · ')}>
            {size>=16&&(bed.name||bed.skip||rock)&&<span>{bed.name||(bed.skip?t('Not interpreted'):name)}</span>}</div>;
        })}
      </div>}
      {layers.beds.map((bed,index)=>(bed.skip||chosen.includes(bed.id)||linked.has(bed.id))&&seen(places[index],places[index+1])&&<div key={bed.id} className={bed.skip?'pick-band pick-skip':'pick-band'} style={{left:axis+columnWidth,top:topOf(places[index])-margin,height:(places[index+1]-places[index])/perPixel}}/>)}
      {layers.boundaries.map(({id},index)=>seen(places[index],places[index])&&<div key={id} className={'pick-line'+(id===boundary||id===drag?.id?' pick-active':'')+(drag?.target&&(id===drag.target||id===drag.id)?' pick-merge':'')+(id===hover.id?' pick-near':'')} style={{left:axis,top:topOf(places[index])-margin}} data-depth={places[index]}/>)}
      {ghost!==undefined&&seen(ghost,ghost)&&<div className="pick-line pick-ghost" style={{left:axis+(layering?columnWidth:0),top:topOf(ghost)-margin}}/>}
      {label?.depth!==undefined&&seen(label.depth,label.depth)&&<output className="pick-label" style={{top:Math.min(height-18,topOf(label.depth)-margin+3)}}>{depthText(label.depth)} {t('m')}{label.note?' · '+label.note
        :perPixel>=step&&<small> ± {perPixel.toLocaleString(language,{maximumSignificantDigits:2})}</small>}</output>}
    </div>
    {/* The list is drawn over the page, so its events must not reach the tracks. */}
    <div className="pick-anchor" style={{left:axis+columnWidth-4,top:listed??0}} onPointerDown={event=>event.stopPropagation()} onPointerMove={event=>event.stopPropagation()} onPointerUp={event=>event.stopPropagation()} onKeyDown={event=>event.stopPropagation()}>
      <Popover isOpen={listed!==null&&chosen.length>0} placement="right-start" minimal onInteraction={open=>{if(!open)setListed(null);}} enforceFocus={false}
        content={<RockList tools={tools} close={()=>setListed(null)} editRocks={()=>{setListed(null);editRocks();}}/>}>
        <span/></Popover>
    </div>
  </div>;
}
export default memo(PickingOverlay);
