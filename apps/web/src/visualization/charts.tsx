import {useTranslation} from "../i18n";
import { useEffect, useMemo, useRef, useState } from 'react';
import { init, use } from 'echarts/core';
import type { EChartsType } from 'echarts/core';
import { ScatterChart as Scatter, LineChart, CustomChart, BarChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, ToolboxComponent, BrushComponent, LegendComponent, MarkLineComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsOption, CustomSeriesOption } from 'echarts';
import {marginalHistograms,renderCoordinate,axisTickLabel,logTickLabel} from './scales';
import {defaultChartStyle,validTickStep} from './ChartStylePanel';
import type {ChartStyle} from './ChartStylePanel';
import type {Bin,Bounds,Scale} from './scales';
import { seriesDisplayNames } from './seriesStyle';
import type { SeriesStyles } from './seriesStyle';
import type {HistogramSeries} from './histogram';
import type {PlotLine} from '../models/modelTables';
import type {ValueLine} from '../models/shaleModel';
import { selectedSeriesRows } from './model';
import type { ScatterSeries, ScatterConfig, RowCategory } from './model';

const noLines:readonly PlotLine[]=[];
use([Scatter,LineChart,CustomChart,BarChart,GridComponent,TooltipComponent,ToolboxComponent,BrushComponent,LegendComponent,MarkLineComponent,CanvasRenderer]);
type BrushEvent={batch?:{areas?:unknown[];selected?:{seriesIndex:number;dataIndex:number[]}[]}[]};
type PointTarget={seriesIndex:number;dataIndex:number[]};
type PointClick={seriesType?:string;seriesIndex?:number;dataIndex?:number};
export function ChartSurface({option,label,onBrush,onPoint,highlights,clearBrush,brushRequest=0,brushType='rect'}:{
  option:EChartsOption;label:string;onBrush?:(e:BrushEvent)=>void;onPoint?:(e:PointClick)=>void;
  highlights?:PointTarget[];clearBrush?:()=>boolean;brushRequest?:number;brushType?:'rect'|'polygon'|false;
}){
  const host=useRef<HTMLDivElement>(null),chart=useRef<EChartsType|null>(null);
  const callbacks=useRef({onBrush,onPoint});
  const previous=useRef<PointTarget[]>([]);
  useEffect(()=>{callbacks.current={onBrush,onPoint};},[onBrush,onPoint]);
  useEffect(()=>{
    if(!host.current)return;
    const instance=init(host.current,undefined,{renderer:'canvas'});
    chart.current=instance;
    const brush=(event:unknown)=>callbacks.current.onBrush?.(event as BrushEvent);
    const point=(event:unknown)=>callbacks.current.onPoint?.(event as PointClick);
    const observer=new ResizeObserver(()=>instance.resize());
    const endBrush=()=>{if(callbacks.current.onPoint)instance.dispatchAction({type:'takeGlobalCursor',key:'brush',brushOption:{brushType:false}});};
    instance.on('brushSelected',brush);
    instance.on('click',point);
    instance.on('brushEnd',endBrush);
    observer.observe(host.current);
    const view=host.current.ownerDocument.defaultView;
    const resize=()=>instance.resize();
    view?.addEventListener('resize',resize);
    return ()=>{view?.removeEventListener('resize',resize);observer.disconnect();instance.dispose();chart.current=null;};
  },[]);
  useEffect(()=>{
    chart.current?.setOption(option,{notMerge:true});
    previous.current=[];
  },[option]);
  useEffect(()=>{
    const instance=chart.current;
    if(!instance||!highlights)return;
    if(clearBrush?.())instance.dispatchAction({type:'brush',areas:[]},{silent:true});
    if(previous.current.length)instance.dispatchAction({type:'unselect',batch:previous.current},{silent:true});
    if(highlights.length)instance.dispatchAction({type:'select',batch:highlights},{silent:true});
    previous.current=highlights;
  },[option,highlights,clearBrush]);
  useEffect(()=>{
    if(brushRequest)chart.current?.dispatchAction({type:'takeGlobalCursor',key:'brush',brushOption:{brushType,brushMode:'single'}});
  },[brushRequest,brushType]);
  return <div className="chart-surface" ref={host} role="img" aria-label={label}/>;
}
// Work in log10 coordinates on an ordinary numeric axis. Actual values remain in
// data dimensions 2/3 (tooltip), source rows, histogram bins and range inputs.
const axis=(a:ScatterConfig['x'],grid=true,step:number|null=null)=>({
 type:'value' as const,name:a.label,nameLocation:'middle' as const,nameGap:44,inverse:a.inverse??false,scale:true,splitLine:{show:grid},
 interval:a.min!==undefined&&a.max!==undefined?validTickStep(step,{min:a.min,max:a.max},a.scale):undefined,
 min:a.min===undefined?undefined:renderCoordinate(a.min,a.scale),
 max:a.max===undefined?undefined:renderCoordinate(a.max,a.scale),
 ...(a.scale==='log'?{axisLabel:{formatter:logTickLabel},minInterval:a.min!==undefined&&a.max!==undefined&&Math.log10(a.max)-Math.log10(a.min)>=2?1:undefined}:{axisLabel:{formatter:axisTickLabel}})
});
// Zero of a logarithmic axis is the value 1. The other axis stands at the edge, not there.
const edge=(...scales:Scale[])=>scales.includes('log')?{axisLine:{onZero:false}}:{};
const renderPair=(p:[number,number]|[null,null],x:Scale,y:Scale)=>p[0]===null||p[1]===null?[null,null,null,null]:[renderCoordinate(p[0],x),renderCoordinate(p[1],y),p[0],p[1]];
const pointEncoding={x:0,y:1,tooltip:[2,3]};
const pointDimensions=(x:string,y:string)=>['Plot X','Plot Y','X: '+x,'Y: '+y];

function marginalSeries(bins:Bin[],horizontal:boolean,xAxisIndex:number,yAxisIndex:number,scale:Scale):CustomSeriesOption{
 return {type:'custom',name:horizontal?'X histogram':'Y histogram',xAxisIndex,yAxisIndex,silent:true,clip:true,tooltip:{show:false},
  data:bins.map(b=>[renderCoordinate(b.lower,scale),renderCoordinate(b.upper,scale),b.count]),
  encode:{x:horizontal?[0,1]:2,y:horizontal?2:[0,1]},
  renderItem:(_params,api)=>{
   const lo=Number(api.value(0)),hi=Number(api.value(1)),count=Number(api.value(2));
   if(!count)return;
   const p=api.coord(horizontal?[lo,0]:[0,lo]),q=api.coord(horizontal?[hi,count]:[count,hi]);
   return {type:'rect',shape:{x:Math.min(p[0],q[0]),y:Math.min(p[1],q[1]),width:Math.abs(q[0]-p[0]),height:Math.abs(q[1]-p[1])},style:{fill:'#88aaa0',stroke:'#ffffff',lineWidth:.5}};
  }};
}
function layout(x:ScatterConfig['x'],y:ScatterConfig['y'],points:[number,number][],histX=false,histY=false,style=defaultChartStyle,fullMarginals?:ReturnType<typeof marginalHistograms>){
 const mx=histX&&x.min!==undefined&&x.max!==undefined&&y.min!==undefined&&y.max!==undefined;
 const my=histY&&x.min!==undefined&&x.max!==undefined&&y.min!==undefined&&y.max!==undefined;
 const h=mx||my?fullMarginals??marginalHistograms(points,{min:x.min!,max:x.max!},{min:y.min!,max:y.max!},x.scale,y.scale,style.bins):null;
 const baseTop=style.legend?75:38,thickness=style.histSize,yThickness=style.histSizeY??thickness;
 const right=my?35+yThickness+7:35,top=baseTop+(mx?thickness+5:0),bottom=63,left=82;
 const grid:NonNullable<EChartsOption['grid']>=[{left,right,top,bottom}];
 const xs:NonNullable<EChartsOption['xAxis']>=[{...axis(x,style.gridX,style.xStep),...edge(x.scale,y.scale)}],ys:NonNullable<EChartsOption['yAxis']>=[{...axis(y,style.gridY,style.yStep),...edge(x.scale,y.scale)}];
 const marginals:CustomSeriesOption[]=[];
 const hidden=(a:ScatterConfig['x'],g:number)=>({...axis(a),gridIndex:g,name:'',axisLabel:{show:false},axisTick:{show:false},axisLine:{show:false},splitLine:{show:false}});
 if(mx&&h){const i=grid.length;grid.push({left,right,top:baseTop-5,height:thickness});xs.push(hidden(x,i));ys.push({gridIndex:i,type:'value',min:0,max:Math.max(Number.MIN_VALUE,...h.x.map(b=>b.count)),show:false});marginals.push(marginalSeries(h.x,true,i,i,x.scale));}
 if(my&&h){const i=grid.length;grid.push({right:35,width:yThickness,top,bottom});xs.push({gridIndex:i,type:'value',min:0,max:Math.max(Number.MIN_VALUE,...h.y.map(b=>b.count)),show:false});ys.push(hidden(y,i));marginals.push(marginalSeries(h.y,false,i,i,y.scale));}
 return {grid,xAxis:xs,yAxis:ys,marginals,right};
}
export function ScatterChart({lines=noLines,series,seriesStyles,config,onSelection,style=defaultChartStyle,selected,rowCategories,onTogglePoint,label,fullMarginals,pointColors}:{
  lines?:readonly PlotLine[];series:ScatterSeries[];seriesStyles:SeriesStyles;config:ScatterConfig;style?:ChartStyle;onSelection:(ids:number[]|null)=>void;
  fullMarginals?:ReturnType<typeof marginalHistograms>;pointColors?:ReadonlyMap<number,string>;
  label?:string;selected?:number[]|null;rowCategories?:ReadonlyMap<number,RowCategory>;onTogglePoint?:(row:number)=>void;
}){
  const t=useTranslation();
  const {x,y,markerSize,opacity}=config;
  const linked=!!onTogglePoint;
  const hadBrush=useRef(false);
  const brushSelection=useRef<number[]|null>(null);
  const [brush,setBrush]=useState<{sequence:number;type:'rect'|'polygon'|false}>({sequence:0,type:'rect'});
  function requestBrush(type:typeof brush.type){setBrush(value=>({sequence:value.sequence+1,type}));}
  const surface=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const doc=surface.current?.ownerDocument;
    if(!doc||!linked)return;
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&(doc.activeElement===doc.body||surface.current?.contains(doc.activeElement))){
        event.preventDefault();requestBrush(false);
      }
    };
    doc.addEventListener('keydown',escape);
    return ()=>doc.removeEventListener('keydown',escape);
  },[brush,linked]);
  const highlights=useMemo(()=>{
    if(!linked)return undefined;
    const ids=new Set(selected??[]);
    return series.flatMap((item,seriesIndex)=>{
      const dataIndex=item.points.flatMap((point,index)=>ids.has(point.rowId)?[index]:[]);
      return dataIndex.length?[{seriesIndex,dataIndex}]:[];
    });
  },[series,selected,linked]);
  const option=useMemo<EChartsOption>(()=>{
    const {grid,xAxis,yAxis,marginals,right}=layout(x,y,series.flatMap(s=>s.points.map(p=>[p.x,p.y] as [number,number])),config.histX,config.histY,style,fullMarginals);
    const present=new Map<string,RowCategory>();
    if(rowCategories?.size)for(const {points} of series)for(const point of points){const category=rowCategories.get(point.rowId);if(category&&!(category.off&&pointColors))present.set(category.name,category);}
    // Categories have no points of their own. Empty series carry them into the legend and the saved image.
    const categories=[...present.values()].map(({name,color,off})=>({id:'category:'+name,name:off?name+' · '+t('off'):name,color}));
    const shown=seriesDisplayNames([...series,...categories],seriesStyles),names=shown.slice(0,series.length);
    // Lines of one form share a name and one place in the legend.
    const drawn=lines.map(line=>({...line,name:shown.includes(line.name)?line.name+' · '+t('model'):line.name,points:line.points.filter(([a,b])=>(x.scale!=='log'||a>0)&&(y.scale!=='log'||b>0))}));
    return {animation:false,color:['#176b62','#c0762a','#526ab2','#aa4674','#637b31','#0087a8','#8359b5','#a04f36','#517578','#a28a32'],
    legend:{show:style.legend,type:'scroll',top:35,left:82,right,data:[...shown,...new Set(drawn.filter(line=>!line.series||!shown.includes(line.series)).map(line=>line.name))],selectedMode:false},
    grid,xAxis,yAxis,tooltip:{trigger:'item',renderMode:'richText'},
    toolbox:{right:16,feature:{brush:{type:['rect','polygon','clear']},restore:{},saveAsImage:{type:'png',name:'geolab-crossplot',backgroundColor:'#ffffff'}}},
    brush:{xAxisIndex:0,yAxisIndex:0,seriesIndex:series.map((_,i)=>i),brushMode:'single',throttleType:'debounce',throttleDelay:80,outOfBrush:linked?{}:{colorAlpha:0.15}},
    series:[...series.map((s,i)=>{
      const appearance=seriesStyles.get(s.id);
      const dimensions=pointDimensions(x.label,y.label);
      return {type:'scatter' as const,id:s.id,name:names[i],
        dimensions:linked?[...dimensions,{name:t('Category'),type:'ordinal' as const}]:dimensions,
        encode:linked?{...pointEncoding,tooltip:[2,3,4]}:pointEncoding,
        data:s.points.map(p=>{
          const value=renderPair([p.x,p.y],x.scale,y.scale);
          const category=rowCategories?.get(p.rowId);
          const color=pointColors?.get(p.rowId)??category?.color;
          if(!linked&&!color)return value;
          return {value:linked?[...value,category?.name??'—']:value,itemStyle:color?{color,...(category&&!category.off&&pointColors?{borderColor:category.color,borderWidth:1.5}:{})}:undefined};
        }),
        symbol:appearance?.symbol ?? 'circle',symbolSize:appearance?.markerSize ?? markerSize,
        itemStyle:{color:appearance?.color ?? s.color,opacity:appearance?.opacity ?? opacity},
        selectedMode:linked?'multiple' as const:false,
        select:{itemStyle:{borderColor:'#111827',borderWidth:2,opacity:1}},
        large:false,progressive:0};
    }),...marginals,...categories.map(({id,color},index)=>({type:'scatter' as const,id,name:shown[series.length+index],data:[],silent:true,
      itemStyle:pointColors?{color:'transparent',borderColor:color,borderWidth:2}:{color}})),
    ...drawn.map(line=>({type:'line' as const,id:line.id,name:line.name,data:line.points.map(([a,b])=>[renderCoordinate(a,x.scale),renderCoordinate(b,y.scale)]),
      symbol:'none',silent:true,clip:true,z:4,tooltip:{show:false},lineStyle:{color:line.color,width:line.id.startsWith('curve:')?1:2,type:line.dash.length?[...line.dash]:'solid' as const},itemStyle:{color:line.color}}))]};
  },[lines,series,seriesStyles,x.label,x.scale,x.inverse,x.min,x.max,y.label,y.scale,y.inverse,y.min,y.max,markerSize,opacity,config.histX,config.histY,style,linked,rowCategories,pointColors,fullMarginals,t]);
  useEffect(()=>{if(linked)hadBrush.current=false;},[option,linked]);
  const handleBrush=(event:BrushEvent)=>{
    const b=event.batch?.[0];
    // Ignore empty brush events on a fresh chart.
    if(!b?.areas?.length){if(hadBrush.current){hadBrush.current=false;onSelection(null);}return;}
    hadBrush.current=true;
    const rows=selectedSeriesRows(series,b.selected??[]);
    brushSelection.current=rows;
    onSelection(rows);
  };
  const clearBrush=()=>{
    if(!hadBrush.current||brushSelection.current===selected)return false;
    hadBrush.current=false;
    return true;
  };
  return <div ref={surface} style={{display:'contents'}}>
    {linked&&<div className="dock-controls linked-plot-selection">
      <button type="button" className="secondary" onClick={()=>requestBrush('rect')}>{t('Select area')}</button>
      <button type="button" className="secondary" onClick={()=>requestBrush('polygon')}>{t('Select polygon')}</button>
      <span className="note" data-testid="linked-plot-count">{highlights?.reduce((sum,entry)=>sum+entry.dataIndex.length,0)??0}{t(' selected points visible')}</span>
    </div>}
    <ChartSurface option={option} label={label??t("Crossplot of ")+x.label+t(" and ")+y.label} onBrush={handleBrush}
      highlights={highlights} clearBrush={linked?clearBrush:undefined} brushRequest={brush.sequence} brushType={brush.type}
      onPoint={linked?event=>{
        if(event.seriesType!=='scatter'||event.seriesIndex===undefined||event.dataIndex===undefined)return;
        const point=series[event.seriesIndex]?.points[event.dataIndex];
        if(point)onTogglePoint?.(point.rowId);
      }:undefined}/>
  </div>;
}
const histogramColors=['#176b62','#c0762a'];
type HistogramProps={
  series: HistogramSeries[];
  /** Constants of a model. */
  lines?: readonly ValueLine[];
  bounds: Bounds;
  label: string;
  xScale: Scale;
  yScale: Scale;
  gap: number;
  cumulative: boolean;
};

const noConstants:readonly ValueLine[]=[];
export function HistogramChart({series,bounds,label,xScale,yScale,gap,cumulative,lines=noConstants}:HistogramProps){
  const t=useTranslation();
  const option=useMemo<EChartsOption>(()=>{
    const baseline=renderCoordinate(yScale==='log'?.5:0,yScale);
    const maxCount=Math.max(1,...series.flatMap(item=>item.bins.map(bin=>bin.count)));
    const bars=series.map<CustomSeriesOption>((item,index)=>({
      type:'custom',id:'bars-'+index,name:item.name,clip:true,
      itemStyle:{color:histogramColors[index]},
      dimensions:['Plot lower','Plot upper','Plot count',t('Lower'),t('Upper'),t('Count')],
      encode:{x:[0,1],y:2,tooltip:[3,4,5]},
      data:item.bins.filter(bin=>bin.count>0).map(bin=>[
        renderCoordinate(bin.lower,xScale),renderCoordinate(bin.upper,xScale),
        renderCoordinate(bin.count,yScale),bin.lower,bin.upper,bin.count,
      ]),
      renderItem:(_params,api)=>{
        const lower=Number(api.value(0)),upper=Number(api.value(1)),count=Number(api.value(2));
        const left=api.coord([lower,baseline]),right=api.coord([upper,count]);
        const span=right[0]-left[0];
        const inset=span*gap/200;
        const slot=(span-2*inset)/series.length;
        const divider=series.length>1?slot*.08:0;
        return {type:'rect',shape:{x:left[0]+inset+index*slot+divider/2,y:right[1],
          width:Math.max(0,slot-divider),height:Math.max(0,left[1]-right[1])},
          style:{fill:histogramColors[index]}};
      },
    }));
    const curves=series.flatMap((item,index)=>cumulative&&item.count?[{
      type:'line' as const,id:'cumulative-'+index,name:item.name+t(' · cumulative'),yAxisIndex:1,z:5,
      step:'end' as const,showSymbol:false,lineStyle:{color:histogramColors[index],width:2,type:'dashed' as const},
      itemStyle:{color:histogramColors[index]},
      dimensions:['Plot X',t('Cumulative (%)'),'X'],encode:{x:0,y:1,tooltip:[2,1]},
      data:[[bounds.min,0] as [number,number],...item.cumulative].map(([x,percent])=>[renderCoordinate(x,xScale),percent,x]),
    }]:[]);
    const constants=lines.filter(({value})=>xScale!=='log'||value>0).map(({name,value,color,dash})=>({
      type:'line' as const,name:name+': '+value,showSymbol:false,data:[] as number[][],itemStyle:{color},lineStyle:{color,width:2,type:[...dash]},
      markLine:{silent:true,symbol:'none',label:{show:false},lineStyle:{color,width:2,type:[...dash]},data:[{xAxis:renderCoordinate(value,xScale)}]},
    }));
    const right=cumulative?68:24;
    const names=[...series.map(item=>item.name),...curves.map(item=>item.name),...constants.map(item=>item.name)];
    return {
      animation:false,grid:{left:58,right,top:74,bottom:60},
      legend:{type:'scroll',/* Above the name of the axis, beside the save button. */top:12,left:58,width:'65%',data:names,selectedMode:false},
      xAxis:{...axis({label,scale:xScale,...bounds}),axisLabel:{hideOverlap:true,formatter:xScale==='log'?logTickLabel:axisTickLabel}},
      yAxis:[{
        type:'value',...edge(xScale),name:yScale==='log'?t('Count (log)'):t('Count'),min:baseline,
        ...(yScale==='log'?{max:Math.max(1,Math.ceil(Math.log10(maxCount))),interval:1,
          axisLabel:{formatter:(value:number)=>value<0?'':logTickLabel(value)}}:{minInterval:1}),
      },...(cumulative?[{type:'value' as const,name:t('Cumulative (%)'),min:0,max:100,interval:25,splitLine:{show:false}}]:[])],
      tooltip:{trigger:'item',renderMode:'richText'},
      toolbox:{right:16,feature:{saveAsImage:{type:'png',name:'geolab-histogram',backgroundColor:'#ffffff'}}},
      series:[...bars,...curves,...constants],
    };
  },[series,bounds,label,xScale,yScale,gap,cumulative,lines,t]);
  return <ChartSurface option={option} label={t('Histogram of ')+label}/>;
}

import type {PlotCurve} from '../curveModel';
export function CurveChart({series,seriesStyles,x,y,markerSize,lineWidth,opacity,mode,histX=false,histY=false,style=defaultChartStyle}:{series:PlotCurve[];seriesStyles:SeriesStyles;x:ScatterConfig['x'];y:ScatterConfig['y'];markerSize:number;lineWidth:number;opacity:number;mode:'lines'|'points'|'both';histX?:boolean;histY?:boolean;style?:ChartStyle}){
 const t=useTranslation();
 const option=useMemo<EChartsOption>(()=>{
  const colors=['#176b62','#c0762a','#526ab2','#aa4674','#637b31','#0087a8','#8359b5','#a04f36','#517578','#a28a32','#376b9c','#9c6553'];
  const keys=[...new Set(series.map(s=>s.colorKey))];
  const {grid,xAxis,yAxis,marginals,right}=layout(x,y,series.flatMap(s=>s.points.filter((p):p is [number,number]=>p[0]!==null&&p[1]!==null)),histX,histY,style);
  const names=seriesDisplayNames(series,seriesStyles);
  return {animation:false,legend:{show:style.legend,type:'scroll',top:35,left:82,right,data:names,selectedMode:false},grid,xAxis,yAxis,tooltip:{trigger:'item',renderMode:'richText'},
   toolbox:{right:16,feature:{restore:{},saveAsImage:{type:'png',name:'geolab-curve-plot',backgroundColor:'#ffffff'}}},
   series:[...series.map((s,i)=>{
     const appearance=seriesStyles.get(s.id);
     const color=s.color ?? appearance?.color ?? colors[keys.indexOf(s.colorKey)%colors.length];
     const alpha=appearance?.opacity ?? opacity;
     return {type:'line' as const,id:s.id,name:names[i],dimensions:pointDimensions(x.label,y.label),encode:pointEncoding,
       data:s.points.map(p=>renderPair(p,x.scale,y.scale)),connectNulls:false,smooth:false,showSymbol:mode!=='lines',
       symbol:appearance?.symbol ?? 'circle',symbolSize:(appearance?.markerSize ?? markerSize)+(s.highlighted?2:0),
       lineStyle:{width:mode==='points'?0:(appearance?.lineWidth ?? lineWidth)+(s.highlighted?2:0),opacity:alpha,color},
       itemStyle:{color,opacity:alpha,...(s.highlighted?{borderColor:'#111827',borderWidth:2}:{})}};
   }),...marginals]
  };
 },[series,seriesStyles,x.label,x.scale,x.inverse,x.min,x.max,y.label,y.scale,y.inverse,y.min,y.max,markerSize,lineWidth,opacity,mode,histX,histY,style]);
 return <ChartSurface option={option} label={t("Curve plot of ")+x.label+t(" and ")+y.label}/>;
}
