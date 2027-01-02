import {memo,useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {PointerEvent} from 'react';
import {nestedHorizons} from '../../../../src/geolab/log_picking.ts';
import {useLanguage} from '../i18n';
import type {Interval} from '../logs/trackModel';
import {levelsOf,parentsOf,unitLabel,unitName} from './stratigraphy';
import {useDrag} from './useDrag';
import {useDragEdges} from './useDragEdges';
import type {PickingTools} from './usePicking';

export const strataWidth=78;
/** Nested units step to the right. Deeper levels share the last step. */
const stripWidth=20,maxLevel=2;
const grab=6,join=3;
type Press={y:number;moved:boolean;/** Unit whose top was taken. */id?:string;/** From the top to the pointer, px. */offset:number};

/** Column of ages with the tops over the tracks. It knows nothing about lithology. */
function StrataLayer({tools,interval,full,setInterval,margin,axis}:{tools:PickingTools;interval:Interval;full:Interval;setInterval:(interval:Interval)=>void;margin:number;/** Width of the depth scale, px. */axis:number}){
  const {t}=useLanguage();
  const {mode,stratigraphy,depthText}=tools,{strata,units,unit,choose,place,put,add}=stratigraphy,active=mode==='stratigraphy';
  const area=useRef<HTMLDivElement>(null),press=useRef<Press|null>(null),pointer=useRef({y:0,free:false});
  const [height,setHeight]=useState(1),{drag,setDrag,dragged}=useDrag<{id:string;depth:number}>(),[hover,setHover]=useState<{id?:string;depth?:number}>({});
  useLayoutEffect(()=>{
    const measure=()=>{if(area.current?.clientHeight)setHeight(Math.max(1,area.current.clientHeight-2*margin));};
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(area.current!);
    return ()=>observer.disconnect();
  },[margin]);
  const perPixel=(interval.to-interval.from)/height,topOf=(depth:number)=>(depth-interval.from)/perPixel,seen=(depth:number)=>depth>=interval.from&&depth<=interval.to;
  const depthAt=(y:number)=>Math.min(interval.to,Math.max(interval.from,interval.from+(y-margin)*perPixel));
  const local=(event:PointerEvent)=>event.clientY-area.current!.getBoundingClientRect().top;
  const nearest=(y:number)=>strata.tops.map(top=>({id:top.unit,away:Math.abs(topOf(top.depth)+margin-y)})).filter(({away})=>away<=grab).sort((a,b)=>a.away-b.away)[0]?.id;
  /** Tops pass each other freely: the order is the finding of a person. */
  function follow(){
    const start=press.current;
    if(!start?.id||!start.moved)return;
    const depth=place(start.id,Math.min(full.to,Math.max(full.from,depthAt(pointer.current.y-start.offset))),pointer.current.free);
    if(depth!==null)setDrag({id:start.id,depth});
  }
  const latest=useRef(follow);
  latest.current=follow;
  useLayoutEffect(()=>{latest.current();},[interval,height]);
  const cancel=()=>{press.current=null;setDrag(null);};
  useDragEdges(!!drag,{interval,full,setInterval,height,margin,still:false,pointer:()=>pointer.current.y,cancel});
  useEffect(()=>{cancel();setHover({});},[mode]);

  const onDown=(event:PointerEvent<HTMLDivElement>)=>{
    if(event.button!==0||!active)return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const y=local(event),id=nearest(y),top=strata.tops.find(item=>item.unit===id);
    press.current={y,moved:false,id,offset:top?y-topOf(top.depth)-margin:0};
    if(id)choose(id);
  };
  const onMove=(event:PointerEvent<HTMLDivElement>)=>{
    if(!active)return;
    const y=local(event),start=press.current;
    pointer.current={y,free:event.altKey};
    if(start){
      if(!start.id||!start.moved&&Math.abs(y-start.y)<join)return;
      start.moved=true;follow();
      return;
    }
    const id=nearest(y);
    setHover({id,depth:id||!unit?undefined:place(unit,depthAt(y),event.altKey)??undefined});
  };
  const onUp=(event:PointerEvent<HTMLDivElement>)=>{
    const start=press.current,y=local(event);
    if(!start)return;
    const drag=dragged.current;
    cancel();
    if(drag)put(drag.id,drag.depth);
    else if(!start.id&&Math.abs(y-start.y)<join&&y>=margin&&y<=height+margin)add(unit,depthAt(y),event.altKey);
  };

  const unitOf=new Map(units.map(item=>[item.id,item])),tops=drag?strata.tops.map(item=>item.unit===drag.id?{...item,depth:drag.depth}:item):strata.tops,column=nestedHorizons(tops,strata.base,parentsOf(units)),levels=levelsOf(units);
  const held=drag?.id??hover.id,named=held??(active?unit:''),ghost=!drag&&!hover.id?hover.depth:undefined;
  const depth=ghost??tops.find(item=>item.unit===named)?.depth,own=unitOf.get(named);
  return <div ref={area} className={'pick-layer'+(active?' strata-active':'')+(held?' pick-held':active&&unit?' pick-cross':'')} data-testid="strata-layer"
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={cancel} onPointerLeave={()=>{if(!press.current)setHover({});}}>
    <div className="pick-window" style={{top:margin,bottom:margin}}>
      <div className="pick-column strata-column" style={{left:axis,width:strataWidth-6}}>
        {column.map(({unit:id,top,base,implied},place)=>{
          const own=unitOf.get(id),from=Math.max(top,interval.from),to=Math.min(base??interval.to,interval.to);
          if(!own||to<=from)return null;
          const size=(to-from)/perPixel,level=Math.min(maxLevel,levels.get(id)??0),next=column[place+1],inside=next&&(levels.get(next.unit)??0)>(levels.get(id)??0)?(next.top-from)/perPixel:Infinity;
          // What the unit holds covers it on the right. A narrow strip is left for its index.
          const room=Math.min(size,inside),strip=room<15&&level<maxLevel&&size>=15;
          return <div key={id} className={'strata-unit'+(implied?' strata-implied':'')} data-unit={id} style={{top:topOf(from),height:size,left:level*stripWidth,backgroundColor:own.color,...room<size&&!strip&&{alignItems:'start'}}} title={[unitLabel(own,t),depthText(top)+'–'+(base===null?'? ':depthText(base)+' ')+t('m'),base===null&&t('The base is not set'),implied&&t('from the horizons inside'),own.note].filter(Boolean).join(' · ')}>
            {strip?own.index&&<span className="strata-strip" style={{width:stripWidth}}><strong>{own.index}</strong></span>:room>=15&&<span>{own.index&&<strong>{own.index}</strong>}{(room>=46||!own.index)&&<small>{unitName(own,t).replace(/ \(.*\)$/,'')}</small>}</span>}</div>;
        })}
      </div>
      {tops.map(({unit:id,depth,sure})=>seen(depth)&&<div key={id} className={'strata-top'+(sure?'':' strata-supposed')+(id===named?' pick-active':'')} style={{left:axis,top:topOf(depth)}} data-unit={id} data-depth={depth}/>)}
      {ghost!==undefined&&seen(ghost)&&<div className="strata-top pick-ghost strata-ghost" style={{left:axis,top:topOf(ghost)}}/>}
      {active&&own&&depth!==undefined&&seen(depth)&&<output className="pick-label" style={{top:Math.min(height-18,topOf(depth)+3)}}>{own.index||unitName(own,t)} · {depthText(depth)} {t('m')}</output>}
    </div>
  </div>;
}
export default memo(StrataLayer);
