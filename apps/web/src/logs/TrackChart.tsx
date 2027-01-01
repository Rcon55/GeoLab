import {useEffect,useRef} from 'react';
import type {KeyboardEvent,ReactNode} from 'react';
import {init,use} from 'echarts/core';
import type {EChartsType} from 'echarts/core';
import {LineChart,ScatterChart} from 'echarts/charts';
import {GridComponent} from 'echarts/components';
import {CanvasRenderer} from 'echarts/renderers';
import type {EChartsOption} from 'echarts';
import {limitInterval,zoomInterval} from './trackModel';
import type {Interval,LinePoint} from './trackModel';
import {paintSpectrum} from './spectrumModel';
import type {SpectrumDrawing} from './spectrumModel';

use([LineChart,ScatterChart,GridComponent,CanvasRenderer]);
export const depthAxisWidth=64;
export const plotMargin=8;
/** Between tracks, px. */
export const trackGap=6;
const top=plotMargin,bottom=plotMargin,gap=trackGap;
export type TrackLine={color:string;line:LinePoint[]};
export type TrackPoints={points:{ref:string;depth:number;x:number;color:string}[]};
export type TrackDrawing={id:string;lines:TrackLine[];/** Dashed constants of a model. */marks?:{color:string;dash:readonly number[];line:[number,number][]}[];points:TrackPoints[];log:number;spectrum?:SpectrumDrawing;
  /** Colors of an image, one row for each pixel. */
  raster?:{data:Uint8ClampedArray<ArrayBuffer>;points:number;pixels:number}};

/** Draws prepared lines over one depth axis. Zoom, movement and the cursor are reported to the owner. */
export default function TrackChart({language,tracks,interval,full,cursor,setInterval,setCursor,selected,selectedDepths,onPoint,onHeight,across,setAcross,moveAcross,label,columns=0,onKey,children}:{
  language:string;tracks:TrackDrawing[];interval:Interval;full:Interval;cursor:number|null;selected?:ReadonlySet<string>;/** Rows of the file that are selected elsewhere. A tick stands at each of them. */selectedDepths:readonly number[];label:string;
  setInterval:(interval:Interval)=>void;setCursor:(depth:number|null)=>void;onPoint:(ref:string)=>void;onHeight:(pixels:number)=>void;
  /** Place across image tracks, from 0 to 1. */
  across:number;setAcross:(across:number)=>void;moveAcross:(points:number)=>void;/** Space for columns between the depths and the tracks, px. */columns?:number;/** Keys of a tool come first. True when it used the key. */onKey?:(event:KeyboardEvent)=>boolean;children?:ReactNode;
}){
  const host=useRef<HTMLDivElement>(null),under=useRef<HTMLCanvasElement>(null),area=useRef<HTMLDivElement>(null),chart=useRef<EChartsType|null>(null);
  const size=useRef({width:0,height:0}),axisWidth=depthAxisWidth+columns;
  const drag=useRef<{y:number;id:number}|null>(null),band=useRef<HTMLDivElement>(null);
  const latest=useRef({interval,full,setInterval,setCursor,onPoint,onHeight});
  latest.current={interval,full,setInterval,setCursor,onPoint,onHeight};
  const plotHeight=()=>Math.max(1,size.current.height-top-bottom);
  const depthAt=(y:number)=>interval.from+(Math.min(plotHeight(),Math.max(0,y-top))/plotHeight())*(interval.to-interval.from);
  const localY=(clientY:number)=>clientY-area.current!.getBoundingClientRect().top;

  const draw=()=>{
    const instance=chart.current,{width}=size.current;
    if(!instance||!width)return;
    const dark=document.documentElement.dataset.theme==='dark',line=dark?'#475463':'#cdd5de',text=dark?'#bec9d5':'#536476';
    const trackWidth=(width-axisWidth)/Math.max(1,tracks.length);
    // Spectra lie under the chart. A chart series would create a shape for every bin of every pixel.
    const canvas=under.current!,ratio=devicePixelRatio||1,context=canvas.getContext('2d');
    canvas.width=tracks.some(track=>track.spectrum||track.raster)?Math.round(width*ratio):0;canvas.height=canvas.width&&Math.round(size.current.height*ratio);
    if(context&&canvas.width){
      context.scale(ratio,ratio);
      tracks.forEach(({spectrum,raster},index)=>{
        const left=axisWidth+index*trackWidth,inner=Math.max(1,trackWidth-gap);
        if(raster){
          const small=document.createElement('canvas');
          small.width=raster.points;small.height=raster.pixels;
          small.getContext('2d')!.putImageData(new ImageData(raster.data,raster.points,raster.pixels),0,0);
          context.imageSmoothingEnabled=false;context.drawImage(small,left,top,inner,plotHeight());
        }
        if(!spectrum)return;
        paintSpectrum(context,spectrum,{x:left,y:top,width:inner,height:plotHeight()},dark);
        context.fillStyle=text;context.globalAlpha=.45;
        for(const {x} of spectrum.axis.times?spectrum.axis.ticks:[])context.fillRect(left+x*inner-.5,top,1,plotHeight());
        context.globalAlpha=1;
      });
    }
    // One tick on a pixel is enough however many depths are behind it.
    const pixel=(interval.to-interval.from)/Math.max(1,instance.getHeight()-top-bottom);
    const chosen=[...new Map(selectedDepths.filter(depth=>depth>=interval.from&&depth<=interval.to).map(depth=>[Math.round((depth-interval.from)/pixel),depth])).values()];
    const option:EChartsOption={
      animation:false,
      grid:tracks.map((_,index)=>({left:axisWidth+index*trackWidth,width:Math.max(1,trackWidth-gap),top,bottom})),
      xAxis:tracks.map((track,index)=>({gridIndex:index,type:'value',min:0,max:1,interval:track.log?1/track.log:.25,axisLabel:{show:false},axisTick:{show:false},
        axisLine:{show:true,onZero:false,lineStyle:{color:line}},splitLine:{show:!track.spectrum&&!track.raster,lineStyle:{color:line,opacity:.6}}})),
      yAxis:tracks.map((track,index)=>({gridIndex:index,type:'value',inverse:true,min:interval.from,max:interval.to,
        axisLabel:{show:index===0,margin:8+columns,formatter:(value:number)=>value.toLocaleString(language),color:text,showMinLabel:false,showMaxLabel:false},axisTick:{show:index===0&&!columns},axisLine:{show:true,onZero:false,lineStyle:{color:line}},
        splitLine:{show:!track.spectrum&&!track.raster,lineStyle:{color:line,opacity:.6}}})),
      series:tracks.flatMap((track,index)=>[
        // An outline keeps a curve readable over any color of a spectrum.
        ...(track.spectrum?track.lines:[]).map(({line:data})=>({type:'line' as const,xAxisIndex:index,yAxisIndex:index,data,showSymbol:false,silent:true,clip:true,connectNulls:false,lineStyle:{width:3.6,color:dark?'#1c232b':'#fff'}})),
        ...track.lines.map(({color,line:data})=>({type:'line' as const,xAxisIndex:index,yAxisIndex:index,data,showSymbol:false,silent:true,clip:true,connectNulls:false,lineStyle:{width:1.2,color}})),
        ...(track.marks??[]).map(({color,dash,line:data})=>({type:'line' as const,xAxisIndex:index,yAxisIndex:index,data,showSymbol:false,silent:true,clip:true,lineStyle:{width:1.8,color,type:[...dash]}})),
        ...(chosen.length?[{type:'scatter' as const,xAxisIndex:index,yAxisIndex:index,symbol:'rect',symbolSize:[6,2],symbolOffset:[3,0],silent:true,clip:true,itemStyle:{color:dark?'#f5b942':'#d97706'},data:chosen.map(depth=>[0,depth])}]:[]),
        ...track.points.map(({points})=>({type:'scatter' as const,xAxisIndex:index,yAxisIndex:index,symbolSize:9,clip:true,cursor:'pointer',
          data:points.map(({ref,depth,x,color})=>({value:[x,depth],name:ref,itemStyle:{color,borderColor:selected?.has(ref)?(dark?'#fff':'#111'):(dark?'#2a333e':'#fff'),
            borderWidth:selected?.has(ref)?2.5:1,opacity:selected?.size&&!selected.has(ref)?.35:1}}))})),
      ]),
    };
    instance.setOption(option,{notMerge:true});
  };
  const redraw=useRef(draw);redraw.current=draw;
  useEffect(draw,[language,tracks,interval,selected,selectedDepths,columns]);
  useEffect(()=>{
    const element=host.current!,outer=area.current!;
    const instance=init(element,undefined,{renderer:'canvas'});
    chart.current=instance;
    instance.on('click',event=>{if(event.seriesType==='scatter'&&event.name)latest.current.onPoint(event.name);});
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      // A hidden panel keeps its last size.
      if(!width||!height)return;
      size.current={width,height};instance.resize();
      latest.current.onHeight(Math.max(1,Math.round(height-top-bottom)));redraw.current();
    });
    observer.observe(element);
    const theme=new MutationObserver(()=>redraw.current());
    theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    // React listens to the wheel passively, so the page could not be kept still.
    const wheel=(event:WheelEvent)=>{
      const {interval,full,setInterval}=latest.current,length=interval.to-interval.from;
      const share=Math.min(1,Math.max(0,(event.clientY-outer.getBoundingClientRect().top-top)/Math.max(1,size.current.height-top-bottom)));
      const next=event.ctrlKey||event.metaKey?zoomInterval(interval,Math.exp(Math.sign(event.deltaY)*.2),interval.from+share*length,full)
        :limitInterval({from:interval.from+Math.sign(event.deltaY)*length*.1,to:interval.to+Math.sign(event.deltaY)*length*.1},full);
      if(next.from===interval.from&&next.to===interval.to&&!event.ctrlKey&&!event.metaKey)return;
      event.preventDefault();setInterval(next);
    };
    outer.addEventListener('wheel',wheel,{passive:false});
    return ()=>{outer.removeEventListener('wheel',wheel);observer.disconnect();theme.disconnect();instance.dispose();chart.current=null;};
  },[]);
  const endDrag=(y:number)=>{
    const start=drag.current;
    drag.current=null;
    if(band.current)band.current.hidden=true;
    if(start&&Math.abs(y-start.y)>5){const ends=[depthAt(start.y),depthAt(y)].sort((a,b)=>a-b);setInterval(limitInterval({from:ends[0],to:ends[1]},full));}
  };
  const cursorTop=cursor!==null&&cursor>=interval.from&&cursor<=interval.to?(cursor-interval.from)/(interval.to-interval.from):null;
  return <div ref={area} className="track-plot" tabIndex={0} role="application" aria-label={label}
    onPointerDown={event=>{if(event.button===0)drag.current={y:localY(event.clientY),id:event.pointerId};}}
    onPointerMove={event=>{
      const y=localY(event.clientY),start=drag.current;
      setCursor(depthAt(y));
      const box=area.current!.getBoundingClientRect(),width=(box.width-axisWidth)/Math.max(1,tracks.length),x=event.clientX-box.left-axisWidth,index=Math.floor(x/width);
      if(tracks[index]?.raster)setAcross(Math.min(1,(x-index*width)/(width-gap)));
      if(start&&band.current&&Math.abs(y-start.y)>5){
        if(!event.currentTarget.hasPointerCapture(start.id))event.currentTarget.setPointerCapture(start.id);
        band.current.hidden=false;band.current.style.top=Math.min(y,start.y)+'px';band.current.style.height=Math.abs(y-start.y)+'px';
      }
    }} onPointerUp={event=>endDrag(localY(event.clientY))} onPointerCancel={()=>{drag.current=null;if(band.current)band.current.hidden=true;}}
    onKeyDown={event=>{
      if(onKey?.(event)){event.preventDefault();return;}
      if(event.ctrlKey||event.metaKey||event.altKey)return;
      const length=interval.to-interval.from,at=cursor??(interval.from+interval.to)/2,step=length/100;
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        const next=Math.min(full.to,Math.max(full.from,at+(event.key==='ArrowDown'?step:-step)));
        setCursor(next);
        if(next<interval.from||next>interval.to)setInterval(limitInterval({from:next-length/2,to:next+length/2},full));
      }else if((event.key==='ArrowLeft'||event.key==='ArrowRight')&&tracks.some(track=>track.raster))moveAcross(event.key==='ArrowRight'?1:-1);
      else if(event.key==='PageDown'||event.key==='PageUp'){const move=event.key==='PageDown'?length*.8:-length*.8;setInterval(limitInterval({from:interval.from+move,to:interval.to+move},full));}
      else if(event.key==='+'||event.key==='=')setInterval(zoomInterval(interval,.5,at,full));
      else if(event.key==='-')setInterval(zoomInterval(interval,2,at,full));
      else if(event.key==='Home')setInterval(full);
      else return;
      event.preventDefault();
    }}>
    <canvas ref={under} className="track-under" aria-hidden/>
    <div ref={host} className="track-canvas"/>
    <div ref={band} className="track-band" hidden/>
    {cursorTop!==null&&<div className="track-cursor" style={{top:`calc(${top}px + (100% - ${top+bottom}px) * ${cursorTop})`}}/>}
    {cursorTop!==null&&tracks.map((track,index)=>track.raster&&<div key={track.id} className="track-across" style={{left:`calc(${axisWidth}px + (100% - ${axisWidth}px) * ${(index+across)/tracks.length} - ${across*gap}px)`}}/>)}
    {children}
  </div>;
}
