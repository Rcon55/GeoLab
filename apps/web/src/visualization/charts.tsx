import { useEffect, useMemo, useRef } from 'react';
import { init, use } from 'echarts/core';
import type { EChartsType } from 'echarts/core';
import { ScatterChart as Scatter, BarChart, LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, ToolboxComponent, DataZoomComponent, BrushComponent, LegendComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsOption } from 'echarts';
import { selectedSeriesRows } from './model';
import type { ScatterSeries, ScatterConfig, HistogramBin } from './model';

use([Scatter,BarChart,LineChart,GridComponent,TooltipComponent,ToolboxComponent,DataZoomComponent,BrushComponent,LegendComponent,CanvasRenderer]);
type BrushEvent={batch?:{areas?:unknown[];selected?:{seriesIndex:number;dataIndex:number[]}[]}[]};
function ChartSurface({option,label,onBrush}:{option:EChartsOption;label:string;onBrush?:(e:BrushEvent)=>void}){
  const host=useRef<HTMLDivElement>(null),chart=useRef<EChartsType|null>(null);
  const callback=useRef(onBrush);
  useEffect(()=>{callback.current=onBrush;},[onBrush]);
  useEffect(()=>{
    if(!host.current)return;
    const instance=init(host.current,undefined,{renderer:'canvas'});
    chart.current=instance;
    const brush=(event:unknown)=>callback.current?.(event as BrushEvent);
    instance.on('brushSelected',brush);
    const observer=new ResizeObserver(()=>instance.resize());
    observer.observe(host.current);
    const view=host.current.ownerDocument.defaultView;
    const resize=()=>instance.resize();
    view?.addEventListener('resize',resize);
    return ()=>{view?.removeEventListener('resize',resize);observer.disconnect();instance.off('brushSelected',brush);instance.dispose();chart.current=null;};
  },[]);
  useEffect(()=>{chart.current?.setOption(option,{notMerge:true});},[option]);
  return <div className="chart-surface" ref={host} role="img" aria-label={label}/>;
}
const fmt=(v:number)=>Number(v.toPrecision(6)).toString();
const axis=(a:ScatterConfig['x'])=>({type:a.scale==='log'?'log' as const:'value' as const,name:a.label,nameLocation:'middle' as const,nameGap:44,inverse:a.inverse??false,scale:true});
export function ScatterChart({series,config,onSelection}:{series:ScatterSeries[];config:ScatterConfig;onSelection:(ids:number[]|null)=>void}){
  const {x,y,markerSize,opacity}=config;
  const hadBrush=useRef(false);
  const option=useMemo<EChartsOption>(()=>({
    animation:false,
    color:['#176b62','#c0762a','#526ab2','#aa4674','#637b31','#0087a8','#8359b5','#a04f36','#517578','#a28a32'],
    legend:{type:'scroll',top:35,left:82,right:40,selectedMode:false},
    grid:{left:82,right:40,top:85,bottom:85},
    xAxis:axis(x),yAxis:axis(y),
    tooltip:{trigger:'item',renderMode:'richText'},
    toolbox:{right:16,feature:{dataZoom:{yAxisIndex:0},brush:{type:['rect','polygon','clear']},restore:{},saveAsImage:{type:'png',name:'geolab-crossplot',backgroundColor:'#ffffff'}}},
    brush:{xAxisIndex:0,yAxisIndex:0,brushMode:'single',throttleType:'debounce',throttleDelay:80,outOfBrush:{colorAlpha:0.15}},
    dataZoom:[{type:'inside',xAxisIndex:0,filterMode:'none'},{type:'inside',yAxisIndex:0,filterMode:'none'},{type:'slider',xAxisIndex:0,filterMode:'none',bottom:8}],
    series:series.map(s=>({type:'scatter' as const,name:s.name,data:s.points.map(p=>[p.x,p.y]),symbolSize:markerSize,itemStyle:{opacity},large:false,progressive:0}))
  }),[series,x.label,x.scale,x.inverse,y.label,y.scale,y.inverse,markerSize,opacity]);
  const handleBrush=(event:BrushEvent)=>{
    const b=event.batch?.[0];
    // ECharts emits an empty brush event on initialization/remount. Do not
    // clear the application-owned selection unless this renderer had a brush.
    if(!b?.areas?.length){if(hadBrush.current){hadBrush.current=false;onSelection(null);}return;}
    hadBrush.current=true;
    onSelection(selectedSeriesRows(series,b.selected??[]));
  };
  return <ChartSurface option={option} label={'Crossplot of '+x.label+' and '+y.label} onBrush={handleBrush}/>;
}
export function HistogramChart({bins,label}:{bins:HistogramBin[];label:string}){
  const option=useMemo<EChartsOption>(()=>({
    animation:false,color:['#176b62'],grid:{left:64,right:28,top:55,bottom:82},
    xAxis:{type:'category',name:label,nameLocation:'middle',nameGap:45,data:bins.map(b=>fmt(b.lower)+' – '+fmt(b.upper)),axisLabel:{hideOverlap:true,interval:'auto'}},
    yAxis:{type:'value',name:'Count',minInterval:1},
    tooltip:{trigger:'axis',renderMode:'richText'},
    toolbox:{right:16,feature:{restore:{},saveAsImage:{type:'png',name:'geolab-histogram',backgroundColor:'#ffffff'}}},
    dataZoom:[{type:'slider',xAxisIndex:0,filterMode:'none',bottom:4},{type:'inside',xAxisIndex:0,filterMode:'none'}],
    series:[{type:'bar',name:'Count',data:bins.map(b=>b.count),barCategoryGap:0}]
  }),[bins,label]);
  return <ChartSurface option={option} label={'Histogram of '+label}/>;
}

import type {PlotCurve} from '../curveModel';
export function CurveChart({series,x,y,markerSize,lineWidth,opacity,mode}:{series:PlotCurve[];x:ScatterConfig['x'];y:ScatterConfig['y'];markerSize:number;lineWidth:number;opacity:number;mode:'lines'|'points'|'both'}){
 const option=useMemo<EChartsOption>(()=>{
  const colors=['#176b62','#c0762a','#526ab2','#aa4674','#637b31','#0087a8','#8359b5','#a04f36','#517578','#a28a32','#376b9c','#9c6553'];
  const keys=[...new Set(series.map(s=>s.colorKey))];
  return {animation:false,legend:{type:'scroll',top:32,left:82,right:40},grid:{left:82,right:40,top:90,bottom:85},
   xAxis:axis(x),yAxis:axis(y),tooltip:{trigger:'item',renderMode:'richText'},
   toolbox:{right:16,feature:{dataZoom:{yAxisIndex:0},restore:{},saveAsImage:{type:'png',name:'geolab-curve-plot',backgroundColor:'#ffffff'}}},
   dataZoom:[{type:'inside',xAxisIndex:0,filterMode:'none'},{type:'inside',yAxisIndex:0,filterMode:'none'},{type:'slider',xAxisIndex:0,filterMode:'none',bottom:8}],
   series:series.map(s=>({type:'line' as const,id:s.id,name:s.name,data:s.points,connectNulls:false,smooth:false,showSymbol:mode!=='lines',symbol:'circle',symbolSize:markerSize,lineStyle:{width:mode==='points'?0:lineWidth,opacity,color:colors[keys.indexOf(s.colorKey)%colors.length]},itemStyle:{color:colors[keys.indexOf(s.colorKey)%colors.length],opacity}}))
  };
 },[series,x.label,x.scale,x.inverse,y.label,y.scale,y.inverse,markerSize,lineWidth,opacity,mode]);
 return <ChartSurface option={option} label={'Curve plot of '+x.label+' and '+y.label}/>;
}
