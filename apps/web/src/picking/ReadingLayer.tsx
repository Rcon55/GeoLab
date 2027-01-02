import {memo,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {PointerEvent,WheelEvent} from 'react';
import {useLanguage} from '../i18n';
import type {LogSource} from '../logs/logSource';
import {applyRule,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import type {UnitRule} from '../../../../src/geolab/units/dictionary.ts';
import {displayRule,inverseRule} from '../logs/trackModel';
import type {DrawnTrack,Interval,TrackScale} from '../logs/trackModel';
import {findColumn,isCore,linePlace,methodNames,valueAt} from './readings';
import type {ReadingColumn} from './readings';
import type {PickingTools} from './usePicking';
import {useDrag} from './useDrag';

const grab=6,start=3;
/** Readings keep the color of their curve and stand out from it. */
const inked=(color:string)=>`color-mix(in srgb,${color} 55%,var(--studio-text))`;
/** A read curve on one of the tracks. One curve can stand on several. */
type Shown={key:string;track:number;column:ReadingColumn;color:string;scale:TrackScale;rule:UnitRule;unit:string};
type Hit={shown:Shown;bed:string};
type Press={pointer:number;x:number;moved:boolean;offset:number;hit?:Hit;/** Bed without a value that waits for one. */empty?:Hit};

/** Readings over the curves. A line stands across a whole bed and moves to the sides. */
function ReadingLayer({tools,tracks,sources,interval,margin,axis,gap}:{tools:PickingTools;tracks:readonly DrawnTrack[];sources:readonly LogSource[];interval:Interval;margin:number;
  /** Space before the first track, px. */axis:number;/** Between tracks, px. */gap:number}){
  const {t,language}=useLanguage();
  const {mode,layers,readings,results,reading,setReading,readByHand,readBySamples}=tools,editing=mode==='readings';
  const area=useRef<HTMLDivElement>(null),press=useRef<Press|null>(null);
  const [size,setSize]=useState({width:1,height:1}),{drag,setDrag,dragged}=useDrag<Hit&{/** In the unit of the scale. */value:number}>(),[hover,setHover]=useState<{hit?:Hit;empty?:boolean}>({});
  useLayoutEffect(()=>{
    const measure=()=>{const box=area.current;if(box?.clientHeight)setSize({width:box.clientWidth,height:Math.max(1,box.clientHeight-2*margin)});};
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(area.current!);
    return ()=>observer.disconnect();
  },[margin]);
  const wide=(size.width-axis)/Math.max(1,tracks.length),inner=Math.max(1,wide-gap),perPixel=(interval.to-interval.from)/size.height;
  const shown=useMemo(()=>tracks.flatMap((track,index)=>[
    ...track.curves.flatMap((curve):Shown[]=>{
      const column=findColumn(readings,curve),from=sources.find(item=>item.id===curve.logId);
      return column&&from?[{key:curve.id,track:index,column,color:curve.color,scale:curve.scale,rule:displayRule(from,curve.position,curve.unit),unit:unitLabel(curve.unit||column.unit)}]:[];
    }),
    ...track.core.flatMap((item):Shown[]=>{const column=readings.columns.find(column=>isCore(column)&&column.core.field===item.field);return column?[{key:item.id,track:index,column,color:item.color,scale:item.scale,rule:item.shown.rule,unit:unitLabel(item.shown.unit)}]:[];}),
  ]),[tracks,readings,sources]);
  const valueOf=({column}:Shown,bed:string)=>results.get(column.id)?.get(bed);
  const across=({track,scale}:Shown,value:number)=>{const {place,outside}=linePlace(scale,value);return {x:axis+track*wide+place*inner,outside};};
  const local=(event:{clientX:number;clientY:number})=>{const box=area.current!.getBoundingClientRect();return {x:event.clientX-box.left,y:event.clientY-box.top};};
  /** The nearest line under the pointer, or a bed where the only read curve of the track has no value. */
  function look(x:number,y:number):{hit?:Hit;empty?:Hit}{
    if(y<margin||y>margin+size.height||x<axis)return {};
    const depth=interval.from+(y-margin)*perPixel,at=layers.boundaries.findIndex(item=>item.depth>depth),bed=at>0?layers.beds[at-1]:undefined,track=Math.floor((x-axis)/wide);
    if(!bed||bed.skip)return {};
    const own=shown.filter(item=>item.track===track&&!isCore(item.column));
    const near=own.flatMap(item=>{
      const value=valueOf(item,bed.id)?.value,away=value==null?Infinity:Math.abs(across(item,applyRule(value,item.rule)).x-x);
      // The chosen line is taken first where two of them meet.
      return away>grab?[]:[{item,away:reading?.column===item.column.id&&reading.bed===bed.id?-1:away}];
    }).sort((a,b)=>a.away-b.away)[0];
    if(near)return {hit:{shown:near.item,bed:bed.id}};
    const free=own.filter(item=>valueOf(item,bed.id)?.value===null),only=free.length===1?free[0]:free.find(item=>item.column.id===reading?.column);
    return only?{empty:{shown:only,bed:bed.id}}:{};
  }
  const valueFor=({track,scale}:Shown,x:number)=>valueAt(scale,(x-axis-track*wide)/inner,inner);
  const cancel=()=>{press.current=null;setDrag(null);};
  const dragging=!!drag;
  useEffect(()=>{
    if(!dragging)return;
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.stopPropagation();event.preventDefault();cancel();}};
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  },[dragging]);
  useEffect(()=>{cancel();setHover({});},[mode,tools.layering?.id]);

  const onDown=(event:PointerEvent<HTMLDivElement>)=>{
    if(event.button!==0)return;
    const {x,y}=local(event),{hit,empty}=look(x,y);
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const value=hit&&applyRule(valueOf(hit.shown,hit.bed)!.value!,hit.shown.rule);
    press.current={pointer:event.pointerId,x,moved:false,hit,empty,offset:value===undefined?0:x-across(hit!.shown,value).x};
    setReading(hit?{column:hit.shown.column.id,bed:hit.bed}:null);
  };
  const onMove=(event:PointerEvent<HTMLDivElement>)=>{
    const {x,y}=local(event),from=press.current;
    if(!from){const {hit,empty}=look(x,y);setHover(previous=>previous.hit?.shown===hit?.shown&&previous.hit?.bed===hit?.bed&&previous.empty===!!empty?previous:{hit,empty:!!empty});return;}
    if(!from.hit||!from.moved&&Math.abs(x-from.x)<start)return;
    from.moved=true;
    setDrag({...from.hit,value:valueFor(from.hit.shown,x-from.offset)});
  };
  const save=({shown:{column,rule},bed}:Hit,value:number)=>{if(readByHand(column.id,bed,Number(applyRule(value,inverseRule(rule)).toPrecision(10))))setReading({column:column.id,bed});};
  const onUp=(event:PointerEvent<HTMLDivElement>)=>{
    const from=press.current,{x,y}=local(event);
    if(!from)return;
    const drag=dragged.current;
    cancel();
    if(drag)save(drag,drag.value);
    else if(from.empty&&Math.abs(x-from.x)<start&&look(x,y).empty?.bed===from.empty.bed)save(from.empty,valueFor(from.empty.shown,x));
  };
  const onDouble=(event:{clientX:number;clientY:number})=>{const {x,y}=local(event),{hit}=look(x,y);if(hit&&valueOf(hit.shown,hit.bed)?.manual)readBySamples(hit.shown.column.id,hit.bed);};

  /** One path for each kind of line keeps a well with hundreds of beds light. */
  const paths=shown.map(item=>{
    const path={taken:'',beside:'',manual:'',beyond:''};
    const line=(kind:keyof typeof path,value:number,top:number,base:number)=>{
      const {x,outside}=across(item,applyRule(value,item.rule));
      path[outside?'beyond':kind]+=`M${x.toFixed(1)} ${top.toFixed(1)}V${base.toFixed(1)}`;
    };
    layers.beds.forEach((bed,index)=>{
      const from=layers.boundaries[index].depth,to=layers.boundaries[index+1].depth,found=valueOf(item,bed.id);
      if(!found||to<interval.from||from>interval.to)return;
      const top=(Math.max(from,interval.from)-interval.from)/perPixel,base=(Math.min(to,interval.to)-interval.from)/perPixel,held=drag?.bed===bed.id&&drag.shown.column===item.column;
      const manual=held?applyRule(drag.value,inverseRule(drag.shown.rule)):found.manual?.value;
      if(manual!==undefined)line('manual',manual,top,base);
      if(found.taken?.value!=null)line(manual===undefined?'taken':'beside',found.taken.value,top,base);
    });
    return {item,path};
  });
  const marked=drag??(reading&&(()=>{const item=shown.find(item=>item.column.id===reading.column);return item&&{shown:item,bed:reading.bed};})())??hover.hit;
  const label=marked&&(()=>{
    const found=valueOf(marked.shown,marked.bed),index=layers.beds.findIndex(bed=>bed.id===marked.bed),value=drag?drag.value:found?.value==null?null:applyRule(found.value,marked.shown.rule);
    if(!found||index<0||value===null)return null;
    const from=layers.boundaries[index].depth,to=layers.boundaries[index+1].depth;
    if(to<interval.from||from>interval.to)return null;
    const {x}=across(marked.shown,value),middle=((Math.max(from,interval.from)+Math.min(to,interval.to))/2-interval.from)/perPixel,number=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:5});
    const own=found.taken?.value,byHand=drag||found.manual;
    return {x,middle,right:x>size.width/2,text:`${marked.shown.column.name} ${number(value)} ${marked.shown.unit}`.trim(),
      note:byHand?[t('By hand').toLocaleLowerCase(),own!=null&&t(methodNames[marked.shown.column.method]).toLocaleLowerCase()+' '+number(applyRule(own,marked.shown.rule))].filter(Boolean).join(' · '):t(methodNames[marked.shown.column.method]).toLocaleLowerCase()+', '+t('depth samples')+': '+(found.taken?.count??0)};
  })();
  const ready=editing&&(hover.hit||drag);
  return <div ref={area} className={'pick-layer'+(editing?' pick-reading':'')+(ready?' pick-sideways':'')+(editing&&hover.empty&&!ready?' pick-empty':'')} data-testid="reading-layer" style={{clipPath:`inset(0 0 0 ${axis}px)`}}
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={cancel} onPointerLeave={()=>{if(!press.current)setHover({});}} onDoubleClick={onDouble} onWheel={(event:WheelEvent)=>{if(drag)event.stopPropagation();}}>
    {shown.length>0&&<div className="pick-window" style={{top:margin,bottom:margin}}>
      <svg className={'pick-readings'+(mode==='boundaries'?' pick-dim':'')} width="100%" height="100%" aria-hidden="true">{paths.map(({item,path})=><g key={item.key} style={{stroke:inked(item.color)}} data-column={item.column.id}>
        {path.beside&&<path className="reading-beside" d={path.beside}/>}
        {path.taken&&<path className="reading-taken" d={path.taken}/>}
        {path.manual&&<path className="reading-manual" d={path.manual}/>}
        {path.beyond&&<path className="reading-beyond" d={path.beyond}/>}</g>)}
        {label&&editing&&<rect className="reading-handle" x={label.x-4} y={label.middle-4} width={8} height={8} style={{stroke:inked(marked!.shown.color)}}/>}</svg>
      {label&&editing&&<output className="pick-label reading-label" style={{top:Math.min(size.height-36,Math.max(0,label.middle-16)),right:label.right?size.width-label.x+9:'auto',left:label.right?undefined:label.x+9}}>{label.text}<small>{label.note}</small></output>}
    </div>}
  </div>;
}
export default memo(ReadingLayer);
