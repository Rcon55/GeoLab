import type {ReactNode} from 'react';
import {useTranslation} from "../i18n";
import {SeriesStylePanel} from './SeriesStylePanel';
import type {SeriesStyles} from './seriesStyle';
import { useContext,useEffect,useLayoutEffect,useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Table, Decimal } from '../data';
import { ScatterChart } from './charts';
import type {RowCategory} from './model';
import { groupPoints } from './model';
import MissingFields from './MissingFields';
import {useKept} from './useKept';
import {fieldCodec,mapCodec,missingFields,setCodec} from '../workspace/chartSettings';
import type {KeptSettings} from '../workspace/chartSettings';
import {ChartStylePanel,defaultChartStyle,swapAxisStyle} from './ChartStylePanel';
import ScalePanel from './ScalePanel';
import {autoBounds,inBounds,marginalHistograms} from './scales';
import {scalarColor,fieldColors} from './pairColor';
import {COLOR_STOPS,MISSING_COLOR} from './numericColor';
import type {Bounds,Scale} from './scales';
import {PairBrowser,Exclusions,MarginalControls,type Issue} from './PairBrowser';
import {usePairWindow,binSettings,samples,normalizeMarginals} from './usePairWindow';
import type {DiskSource,PlotWindow} from '../project/pairWindow';
import {exportDiskWindow} from '../project/pairWindow';
import {wideInput,type InputPairs} from './crossplotSource';
import {createQuery} from '../workspace/tableAdapter';
import {emptyDiagnostics,queryCrossplot,combineSelection,type SelectionOperation} from '../../../../src/geolab/crossplot_query';
import { useDetachedWindow } from './useDetachedWindow';
import PairExport from './PairExport';
import type {PlotLine} from '../models/modelTables';
import AxisField from './AxisField';
import {isPorosityPermeability} from './firstChart';
import AxisUnitPicker,{displayedAxisLabel,displayedAxisUnit} from './AxisUnitPicker';
import {useAxisLink,type AxisUnit} from '../workspace/AxisLinks';
import type {OriginRecord} from '../workspace/OriginDialog';
import {pairsBySample} from '../project/scalarPairs';
import {applyRule} from '../../../../src/geolab/units/dictionary.ts';
import {WorkspaceUnitsContext,systemUnit} from '../workspace/unitSystem';

type ExportSource={source:string;revision:string;fields:readonly string[];rowRefs:readonly string[];origins:(index:number,fields:number[])=>OriginRecord[];/** Where calculated values come from. */model?:object};
export type AxisView={x:number;y:number;logX:boolean;logY:boolean};
export type CrossplotView={/** Drawn over the points when their columns are on the axes. */lines?:readonly PlotLine[];/** Settings shared by the single view and the comparison of one tab. */kept?:KeptSettings;/** The subset shown as the only series. */onlySeries?:{id:string;name:string;color?:string};overlayColors?:ReadonlyMap<string,string>;/** Reports the axes on screen, so that another view of the panel can continue from them. */onAxes?:(axes:AxisView)=>void;initialLogX?:boolean;/** Axis selects for sources whose columns are measurement groups. */pairControls?:(swapped:boolean)=>ReactNode;anchors?:number[];disk?:DiskSource;input?:InputPairs;axisSource?:{id:string;label:string;fields:AxisUnit[]};exportSource?:ExportSource;table:Table;decimal:Decimal;selected:number[]|null;setSelected:(ids:number[]|null)=>void;initialLogY?:boolean;initialX?:number;initialY?:number;settingsTarget?:HTMLElement;overlay?:ReadonlyMap<string,string>;onSwapOverlay?:()=>void;rowCategories?:ReadonlyMap<number,RowCategory>;onTogglePoint?:(row:number)=>void;onInspect?:(row:number,fields:number[])=>void};
export default function CrossplotView({lines,kept,onlySeries,overlayColors,pairControls,anchors,input,disk,table:originalTable,decimal,selected:selection,setSelected:setSelection,initialLogY=false,initialLogX=false,onAxes,initialX=0,initialY=Math.min(1,originalTable.headers.length-1),settingsTarget,overlay,onSwapOverlay,rowCategories,onTogglePoint,onInspect,exportSource,axisSource}:CrossplotView){
 const t=useTranslation();
 const fieldScope=useId();
 // Column settings of one table mean nothing for the combined table of several series.
 const columnsKey=overlay?'series:':'table:';
 const axisFields=input?.schema.fields??[],columnCodec=fieldCodec(axisFields);
 const [lost]=useState(()=>missingFields(kept,[columnsKey+'colorField',columnsKey+'group'],axisFields));
  const [localX,setX]=useState(initialX),[localY,setY]=useState(initialY);
  const x=disk?.settings.x??localX,y=disk?.settings.y??localY;
  const [series,setSeries]=useKept(kept,columnsKey+'series',''),[method,setMethod]=useKept(kept,columnsKey+'method','');
  const [publicGroup,setPublicGroup]=useKept(kept,columnsKey+'publicGroup','');
  const [colorUnit,setColorUnit]=useKept(kept,columnsKey+'colorUnit','');
  const [hidden,setHidden]=useKept<Set<string>>(kept,'hidden',()=>new Set(),setCodec);
  const [hiddenLegend,setHiddenLegend]=useKept(kept,columnsKey+'hiddenLegend',false);
  const [yBins,setYBins]=useKept(kept,'yBins',20);
  const [binScaleX,setBinScaleX]=useKept<Scale|'axis'>(kept,'binScaleX','axis'),[binScaleY,setBinScaleY]=useKept<Scale|'axis'>(kept,'binScaleY','axis');
  const [binSizeY,setBinSizeY]=useKept(kept,'binSizeY',28);
  const [densityY,setDensityY]=useKept(kept,'densityY',false);

  const [logX,setLogX]=useState(initialLogX),[log,setLog]=useState(initialLogY),[inverseX,setInverseX]=useKept(kept,'inverseX',false),[inverseY,setInverseY]=useKept(kept,'inverseY',false);
  const [size,setSize]=useKept(kept,'size',5),[opacity,setOpacity]=useKept(kept,'opacity',.65);
  const [colorField,setColorField]=useKept(kept,columnsKey+'colorField',-1,columnCodec),[logColor,setLogColor]=useKept(kept,columnsKey+'logColor',false);
  const [density,setDensity]=useKept(kept,'density',false);
  const [group,setGroup]=useKept(kept,columnsKey+'group',-1,columnCodec),[chartRevision,setChartRevision]=useState(0);
  const [panels,setPanels]=useKept(kept,'panels',true);
  const [xBounds,setXBounds]=useKept<Bounds|null>(kept,'xBounds',null),[yBounds,setYBounds]=useKept<Bounds|null>(kept,'yBounds',null),[histX,setHistX]=useKept(kept,'histX',!disk),[histY,setHistY]=useKept(kept,'histY',!disk);
  const [style,setStyle]=useKept(kept,'style',defaultChartStyle);
  const chartStyle=useMemo(()=>({...style,histSizeY:binSizeY}),[style,binSizeY]);
  const [seriesStyles,setSeriesStyles]=useKept<SeriesStyles>(kept,'seriesStyles',()=>new Map(),mapCodec());
  const detached=useDetachedWindow(t('GeoLab — Crossplot'));
  const [xUnit,setXUnit]=useKept(kept,'xUnit',''),[yUnit,setYUnit]=useKept(kept,'yUnit','');
  const xMeta=axisSource?.fields[x],yMeta=axisSource?.fields[y];
  const system=useContext(WorkspaceUnitsContext);
  const unitOf=(meta:AxisUnit|undefined,chosen:string)=>displayedAxisUnit(meta,chosen||systemUnit(system,meta?.quantity,meta?.unit)||'');
  const xDisplay=unitOf(xMeta,xUnit),yDisplay=unitOf(yMeta,yUnit);
  const xLabel=displayedAxisLabel(originalTable.headers[x]??'',xDisplay),yLabel=displayedAxisLabel(originalTable.headers[y]??'',yDisplay);
  const [priorBounds,setPriorBounds]=useState<{x:Bounds|null;y:Bounds|null}>();
  // Manual limits belong to the unit they were typed in.
  const [priorSystem,setPriorSystem]=useKept(kept,'unitSystem',system);
  if(priorSystem!==system){
    setPriorSystem(system);setPriorBounds(undefined);
    if(!xUnit)setXBounds(null);
    if(!yUnit)setYBounds(null);
  }
  useEffect(()=>{onAxes?.({x,y,logX,logY:log});},[onAxes,x,y,logX,log]);
  const [diagnosticPage,setDiagnosticPage]=useState(0);
  useEffect(()=>setDiagnosticPage(0),[x,y,logX,log,xBounds,yBounds,input]);
  useLayoutEffect(()=>{
    if(disk&&(!disk.source.columns[x]?.mapping||!disk.source.columns[y]?.mapping)){setXBounds(null);setYBounds(null);setPriorBounds(undefined);setXUnit('');setYUnit('');}
  },[x,y,!!disk]);

  const data=useMemo(()=>input??wideInput(originalTable,decimal),[input,originalTable,decimal]);
  const request=useMemo<PlotWindow>(()=>{
    const {schema,pairing}=data;
    const axis=(field:number,scale:Scale,unit:string|undefined,bounds:Bounds|null)=>({
      field:schema.fields[field].ref,domain:disk?'normalized' as const:'raw' as const,scale,unit,bounds});
    return {
      query:{version:1,table:createQuery(schema),pairing,displayLimit:5000,
        x:axis(x,logX?'log':'linear',xDisplay.unit,xBounds),y:axis(y,log?'log':'linear',yDisplay.unit,yBounds),
        color:colorField>=0?{field:schema.fields[colorField].ref,mode:'numeric',scale:logColor?'log':'linear'}:undefined},
      mx:binSettings(style.bins,binScaleX,density,style.histSize),
      my:binSettings(yBins??style.bins,binScaleY,densityY,binSizeY??style.histSize),
      page:diagnosticPage,histX,histY,group,color:colorField,logColor,series,method,
    };
  },[data,!!disk,x,y,logX,log,xDisplay.unit,yDisplay.unit,xBounds,yBounds,style.bins,style.histSize,yBins,binScaleX,binScaleY,binSizeY,
     density,densityY,diagnosticPage,histX,histY,group,colorField,logColor,series,method]);
  // The default log scale belongs to porosity–permeability. It follows the columns until the user sets a scale.
  const [scaleChosen,setScaleChosen]=useKept(kept,'scaleChosen',false),[scaledAxes,setScaledAxes]=useState({x,y});
  if(scaledAxes.x!==x||scaledAxes.y!==y){
    setScaledAxes({x,y});
    const {fields}=data.schema,next=isPorosityPermeability(fields[x]?.quantity,fields[y]?.quantity);
    if(!scaleChosen&&next!==log){setLog(next);setYBounds(null);}
  }
  const remote=usePairWindow(disk,request);
  const snapshot=remote.result;
  const effectiveRequest=snapshot?.query??request.query;
  const table=useMemo(()=>{
    if(!disk)return originalTable;
    const rows=(snapshot?.records??[]).map((p,i)=>{
      const cells:string[]=[];
      if(group>=0)cells[group]=snapshot?.categories[i]??'';
      if(colorField>=0)cells[colorField]=String(snapshot?.colors[i]??'');
      return cells;
    });
    return {headers:originalTable.headers,rows};
  },[originalTable,!!disk,snapshot,group,colorField]);
  const selected=useMemo(()=>{
    if(!disk)return selection;
    const indices=snapshot?.records.flatMap((point,index)=>disk.selected.has(point.xRef)||disk.selected.has(point.yRef)?[index]:[])??[];
    return indices.length?indices:null;
  },[selection,disk?.selected,snapshot]);
  const applySelection=(rows:number[],operation:SelectionOperation)=>{
    if(!disk){
      const next=combineSelection(anchors??selection??[],rows,operation);
      setSelection(next.length?next:null);
      return;
    }
    if(!remote.current)return;
    const refs=rows.flatMap(index=>{
      const point=snapshot?.records[index];
      return point?[point.xRef,point.yRef]:[];
    });
    disk.select(combineSelection([...disk.selected],refs,operation));
  };
  const setSelected=(ids:number[]|null)=>{
    if(!disk&&ids===null){setSelection(null);return;}
    applySelection(ids??[],'replace');
  };
  const {points,counts,response,excluded}=useMemo(()=>{
    const {schema,records,scalar}=data;
    const points:{rowId:number;x:number;y:number}[]=[],excluded:{index:number;status:string}[]=[];
    const response=disk?{counts:emptyDiagnostics(),query:request.query}:queryCrossplot(schema,records,{...request.query,x:{...request.query.x,bounds:null},y:{...request.query.y,bounds:null}},
      {scalar,diagnosticsLimit:0,visit:projection=>{
        if(projection.status==='eligible')points.push({x:projection.x!,y:projection.y!,rowId:projection.index});
        else excluded.push({index:projection.index,status:projection.status});
      }});
    const counts={...response.counts};
    for(const item of data.excluded??[])counts[item.status]++;
    return {points:snapshot?.points??points,counts:snapshot?.counts??counts,response,excluded};
  },[data,x,y,logX,log,xDisplay.unit,yDisplay.unit,snapshot]);

  const [selectionOperation,setSelectionOperation]=useState<SelectionOperation>('replace');

  const xScale=logX?'log':'linear',yScale=log?'log':'linear';
  const linkX=useAxisLink(axisSource&&axisSource.id+'-x',(axisSource?.label??'')+' · X · '+xLabel,xDisplay,xScale,setXBounds);
  const linkY=useAxisLink(axisSource&&axisSource.id+'-y',(axisSource?.label??'')+' · Y · '+yLabel,yDisplay,yScale,setYBounds);
  const onPoint=onTogglePoint||disk?(index:number)=>applySelection([index],selectionOperation):undefined;
  const autoX=useMemo(()=>snapshot?.automaticX??autoBounds(points.map(p=>p.x),xScale),[points,xScale,snapshot]);
  const autoY=useMemo(()=>snapshot?.automaticY??autoBounds(points.map(p=>p.y),yScale),[points,yScale,snapshot]);
  const bx=(snapshot?snapshot.query.x.bounds:xBounds)??autoX,by=(snapshot?snapshot.query.y.bounds:yBounds)??autoY;
  const visible=useMemo(()=>disk?points:points.filter(p=>inBounds(p.x,bx)&&inBounds(p.y,by)),[!!disk,points,bx.min,bx.max,by.min,by.max]);
  const scopeCount=snapshot?.counts.eligible??visible.length;
  const stableSettings=disk?.sessionSettings;
  const dirty=Boolean(hidden.size||hiddenLegend||publicGroup||series||method||logX||log!==initialLogY||xBounds||yBounds||inverseX||inverseY||xUnit||yUnit||selectionOperation!=='replace'||histX||histY||
    density||densityY||yBins!==20||binScaleX!=='axis'||binScaleY!=='axis'||binSizeY!==28||style!==defaultChartStyle||seriesStyles.size||group>=0||colorField>=0||size!==5||opacity!==.65);
  useEffect(()=>{stableSettings?.(dirty);},[stableSettings,dirty]);
  const colorGroup=data.groups?.find(item=>item.key===publicGroup);
  const colorMeta=colorGroup?{quantity:colorGroup.property,unit:colorGroup.unit}:axisSource?.fields[colorField];
  const colorDisplay=displayedAxisUnit(colorMeta,colorUnit);
  const colorTitle=colorGroup?displayedAxisLabel(colorGroup.label,colorDisplay):colorField>=0?displayedAxisLabel(table.headers[colorField],colorDisplay):'';
  const colorValues=useMemo(()=>{
    if(colorGroup&&data.scalar){
      const samples=visible.map(point=>({index:point.rowId,sample:data.scalar![point.rowId].sample}));
      return scalarColor(samples,colorGroup,logColor,colorDisplay.rule);
    }
    if(colorField<0)return undefined;
    return fieldColors(visible,table,colorField,disk?'.':decimal,logColor,colorDisplay.rule,snapshot);
  },[visible,table,colorField,decimal,logColor,colorGroup,colorDisplay.rule,snapshot,data.scalar,!!disk]);
  const fullMarginals=useMemo(()=>{
    if(!histX&&!histY)return undefined;
    if(disk&&!snapshot)return undefined;
    return normalizeMarginals(snapshot?.marginals??samples(visible,bx,by,xScale,yScale,request),request);
  },[visible,bx.min,bx.max,by.min,by.max,xScale,yScale,histX,histY,request,snapshot,!!disk]);
  const displayed=useMemo(()=>visible.slice(0,5000),[visible]);
  const grouped=useMemo(()=>{try{return {series:groupPoints(displayed,table,overlay?2:group).map(series=>{
    if(!overlay)return series.id!=='samples'?series:onlySeries?{...series,...onlySeries}:{...series,name:t('Samples')};
    const key=table.rows[series.points[0].rowId][2];
    return {...series,id:key,name:overlay.get(key)??key,color:overlayColors?.get(key)};
  }),error:''};}catch(e){return {series:[],error:String(e)};}},[displayed,table,group,overlay,overlayColors,onlySeries?.id,onlySeries?.name,onlySeries?.color,t]);
  const resetSelection=()=>{if(!onTogglePoint&&!disk)setSelected(null);setChartRevision(r=>r+1);};
  const swapAxes=()=>{
    if(disk){
      const d=disk.settings;
      disk.update({...d,x:d.y,y:d.x,xSeries:d.ySeries,ySeries:d.xSeries,xMethod:d.yMethod,yMethod:d.xMethod});
    }else if(overlay)onSwapOverlay?.();
    else{setX(y);setY(x);}
    setPriorBounds(undefined);setScaleChosen(true);setLogX(log);setLog(logX);setXUnit(yUnit);setYUnit(xUnit);
    setXBounds(yBounds);setYBounds(xBounds);
    setInverseX(inverseY);setInverseY(inverseX);
    setHistX(histY);setHistY(histX);
    setYBins(style.bins);setBinSizeY(style.histSize);setBinScaleX(binScaleY);setBinScaleY(binScaleX);
    setDensity(densityY);setDensityY(density);
    setStyle({...swapAxisStyle(style),bins:yBins,histSize:binSizeY});
    resetSelection();
  };

  const plotted=useMemo(()=>grouped.series.filter(item=>!hidden.has(item.id)),[grouped.series,hidden]);
  const plottedIds=useMemo(()=>new Set(plotted.flatMap(s=>s.points.map(p=>p.rowId))),[plotted]);
  const windowPoints=useMemo(()=>displayed.filter(point=>plottedIds.has(point.rowId)),[displayed,plottedIds]);
  const selectedIds=useMemo(()=>new Set(selected??[]),[selected]);
  const inspect=(index:number)=>{
    const point=snapshot?.records[index];
    if(disk){
      if(point&&remote.current)disk.inspect(point);
      return;
    }
    onInspect?.(index,[x,y]);
  };
  const locator=(index:number)=>{
    const pair=snapshot?.records[index];
    return pair?pair.xId+' → '+pair.yId:data.labels?.[index]??data.records[index]?.ordinal??String(index+1);
  };
  const excludedPage=():Issue[]=>{
    if(snapshot&&disk)return snapshot.diagnostics.map(item=>({
      status:item.status,label:item.label,
      inspect:remote.current&&item.targets.length?()=>disk.origin(item.targets):undefined,
      members:remote.current?item.members:undefined,origin:disk.origin,
    }));
    const start=diagnosticPage*50,end=start+50;
    const list:Issue[]=[];
    let number=0;
    for(const item of excluded){
      if(number>=end)break;
      if(number++>=start)list.push({status:item.status,label:locator(item.index),inspect:onInspect?()=>inspect(item.index):undefined});
    }
    for(const item of data.excluded??[]){
      if(number>=end)break;
      if(number++>=start)list.push({status:item.status,label:item.label,
        inspect:()=>data.inspectExcluded?.(item.measurements)});
    }
    for(const point of points){
      if(number>=end||disk)break;
      if(inBounds(point.x,bx)&&inBounds(point.y,by))continue;
      if(number++>=start)list.push({status:'outside',label:locator(point.rowId),inspect:onInspect?()=>inspect(point.rowId):undefined});
    }
    return list;
  };
  const columns=table.headers.map((name,index)=><option key={index} value={index}>{name}</option>);
  const changeX=(field:number)=>{setPriorBounds(undefined);setX(field);setXUnit('');setXBounds(null);setStyle(s=>({...s,xStep:null}));resetSelection();};
  const changeY=(field:number)=>{setPriorBounds(undefined);setY(field);setYUnit('');setYBounds(null);setStyle(s=>({...s,yStep:null}));resetSelection();};
  const allows=(field:number)=>field>=0&&field<table.headers.length&&(!disk||!!disk.source.columns[field].mapping);
  const dataField=(role:'x'|'y',value:number,change:(field:number)=>void)=><AxisField scope={fieldScope} label={t(role==='x'?'X column':'Y column')} value={value} allows={allows}
    onChange={index=>{change(index);if(disk)disk.update({...disk.settings,[role]:index});}}>
    {columns.map((option,index)=><option key={index} value={index} disabled={!allows(index)}>{option.props.children}</option>)}
  </AxisField>;
  const changeLog=(role:'x'|'y',checked:boolean)=>{
    setPriorBounds(undefined);setScaleChosen(true);
    if(role==='x'){setLogX(checked);setXBounds(null);}else{setLog(checked);setYBounds(null);}
    setStyle(s=>({...s,[role==='x'?'xStep':'yStep']:null}));resetSelection();
  };
  const logControls=(short=false)=>(['x','y'] as const).map(role=><label key={role} className="check" title={short?t('Positive values only'):undefined}>
    <input aria-label={disk?t(role==='x'?'Log X':'Log Y'):undefined} type="checkbox" checked={role==='x'?logX:log}
      onChange={event=>changeLog(role,event.target.checked)}/>{short?t(role==='x'?'Log₁₀ X':'Log₁₀ Y'):t(role==='x'?' Log₁₀ X (positive values only)':' Log₁₀ Y (positive values only)')}
  </label>);
  // The dock keeps the axes on the chart. Its panel holds the remaining settings.
  const axisRow=()=><div className="dock-controls chart-axes" role="group" aria-label={t('Chart axes')}>
    {pairControls?.(x>y)}
    {!data.scalar&&!disk&&!overlay&&([['x','X axis',x,changeX],['y','Y axis',y,changeY]] as const).map(([role,label,value,change])=>
      <AxisField key={role} scope={fieldScope} label={t(label)} value={value} allows={allows} onChange={change}>{columns}</AxisField>)}
    {logControls(true)}
  </div>;
  const left=(full=true)=> <aside className="chart-side" aria-label={t("Data and axes")}>
    {!overlay&&<details open data-inspector-section="Data"><summary>{t("Data & series")}</summary>
      {data.scalar?<p>{xLabel} × {yLabel}</p>:(full||disk)&&<>{dataField('x',x,changeX)}{dataField('y',y,changeY)}</>}
      <label>{t("Color / group series by")}<select aria-label={t("Color / group series by")} value={group} onChange={e=>{if(Number(e.target.value)>=0&&disk?.source.observations)setColorField(-1);setGroup(Number(e.target.value));resetSelection();}}><option value={-1}>{t("Single series")}</option>{columns}</select></label>
      {data.groups?<label>{t('Color measurement group')}<select value={publicGroup} onChange={event=>{
        setPublicGroup(event.target.value);setColorUnit('');
      }}><option value="">{t('Off')}</option>{data.groups.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}</select></label>:
        <label>{t('Numeric color field')}<select value={colorField} onChange={event=>{
          const value=Number(event.target.value);setColorField(value);setColorUnit('');
          if(disk?.source.observations&&value>=0)setGroup(-1);
        }}><option value={-1}>{t('Off')}</option>{columns}</select></label>}
      {disk?.source.observations&&!pairsBySample(disk.settings)&&(colorField>=0||group>=0)&&<>
        <label>{t('Color series ID')}<input value={series} maxLength={256} onChange={event=>setSeries(event.target.value)}/></label>
        <label>{t('Color method')}<input value={method} maxLength={256} onChange={event=>setMethod(event.target.value)}/></label>
      </>}
      {(colorField>=0||colorGroup)&&<>
        <AxisUnitPicker axis="Color" meta={colorMeta} value={colorDisplay.unit??''} onChange={setColorUnit}/>
        <label className="check"><input type="checkbox" checked={logColor} onChange={event=>setLogColor(event.target.checked)}/>{t('Logarithmic color')}</label>
        <label className="check"><input type="checkbox" checked={!hiddenLegend} onChange={event=>setHiddenLegend(!event.target.checked)}/>{t('Show numeric legend')}</label>
      </>}
    </details>}
    <details open data-inspector-section="Axes"><summary>{t("Axes")}</summary>
      <AxisUnitPicker axis="X" meta={xMeta} value={xDisplay.unit??''} onChange={unit=>{setXUnit(unit);setXBounds(null);setPriorBounds(undefined);}}/>
      <AxisUnitPicker axis="Y" meta={yMeta} value={yDisplay.unit??''} onChange={unit=>{setYUnit(unit);setYBounds(null);setPriorBounds(undefined);}}/>
      <button type="button" className="secondary" disabled={overlay?!onSwapOverlay:x===y} onClick={swapAxes}>{t("Swap X and Y")}</button>
      {full&&logControls()}
      <label className="check"><input type="checkbox" checked={inverseX} onChange={e=>{setInverseX(e.target.checked);resetSelection();}}/>{t(" Reverse X")}</label>
      <label className="check"><input type="checkbox" checked={inverseY} onChange={e=>{setInverseY(e.target.checked);resetSelection();}}/>{t(" Reverse Y")}</label>
    </details>
  </aside>;
  const right=()=> <aside className="chart-side" aria-label={t("Style and selection")}>
    <details open data-inspector-section="Appearance"><summary>{t("Markers")}</summary>
      <label>{t("Marker size (")}{size}{t("px)")}<input type="range" aria-label={t("Marker size")} min="2" max="15" value={size} onChange={e=>{setSize(Number(e.target.value));resetSelection();}}/></label>
      <label>{t("Marker opacity (")}{Math.round(opacity*100)}%)<input type="range" aria-label={t("Marker opacity")} min="10" max="100" value={opacity*100} onChange={e=>{setOpacity(Number(e.target.value)/100);resetSelection();}}/></label>
    </details>
    <div data-inspector-section="Layers">
      {(grouped.series.length>1||grouped.series.some(item=>hidden.has(item.id)))&&<details open><summary>{t('Visible series')}</summary>
        {grouped.series.map(item=><label className="check" key={item.id}>
          <input type="checkbox" checked={!hidden.has(item.id)} onChange={()=>setHidden(current=>{
            const next=new Set(current);if(next.has(item.id))next.delete(item.id);else next.add(item.id);return next;
          })}/>{item.name}
        </label>)}
      </details>}
      <SeriesStylePanel series={grouped.series} styles={seriesStyles} onChange={setSeriesStyles} defaults={{markerSize:size,opacity}} numericColor={!!colorValues}/></div>
    <div data-inspector-section="Appearance"><ChartStylePanel value={style} onChange={setStyle} x={bx} y={by} xScale={xScale} yScale={yScale}/></div>
    <details open data-inspector-section="Layers"><summary>{t("Selection")}</summary>
      <button type="button" disabled={!!grouped.error||!visible.length} onClick={()=>setSelected(windowPoints.map(p=>p.rowId))}>{t("Select all plotted rows")}</button>
      <button type="button" className="secondary" onClick={()=>{setSelected(null);resetSelection();}}>{t("Clear selection")}</button>
      <p className="note" aria-live="polite">{selected===null?t("No active selection."):selected.length+t(" selected source rows.")}</p>
      <p className="note">{onTogglePoint?t("Selection is shared with workspace tables and crossplots."):t("Linked to distribution and table. Changing axes or style resets selection.")}</p>
    </details>
  </aside>;
  const scales=()=><><ScalePanel onAutoBoth={()=>setViewBounds(null,null)} x={{name:'X',label:xLabel,scale:xScale,automatic:autoX,manual:xBounds,onChange:b=>{setViewBounds(b,yBounds);resetSelection();}}} y={{name:'Y',label:yLabel,scale:yScale,automatic:autoY,manual:yBounds,onChange:b=>{setViewBounds(xBounds,b);resetSelection();}}} histX={histX} histY={histY} onHistX={setHistX} onHistY={setHistY}/>
    {(histX||histY)&&<details><summary>{t('Marginal distributions')}</summary>
     {histX&&<MarginalControls axis="X" options={request.mx} positive={bx.min>0} unit={xDisplay.unit} onChange={o=>{
       setStyle(previous=>({...previous,histSize:o.size,bins:o.bins}));setDensity(o.density);setBinScaleX(o.scale);
     }}/>}
     {histY&&<MarginalControls axis="Y" options={request.my} positive={by.min>0} unit={yDisplay.unit} onChange={o=>{
       setBinSizeY(o.size);setYBins(o.bins);setDensityY(o.density);setBinScaleY(o.scale);
     }}/>}
    </details>}</>;
 const marginalDetails=()=>fullMarginals&&<div className="note">
   <label className="check"><input type="checkbox" checked={density&&densityY} onChange={event=>{setDensity(event.target.checked);setDensityY(event.target.checked);}}/>{t('Marginal density')}</label>
   {t('Marginal denominator')} {fullMarginals.count}
   <span> · {[histX&&xLabel,histY&&yLabel].filter(Boolean).join(' / ')}</span>
 </div>;
 const setViewBounds=(nextX:Bounds|null,nextY:Bounds|null)=>{setPriorBounds({x:xBounds,y:yBounds});setXBounds(nextX);setYBounds(nextY);if(nextX!==xBounds)linkX.publish(nextX);if(nextY!==yBounds)linkY.publish(nextY);};
 const selectedPoints=useMemo(()=>{const ids=new Set(selected??[]);return points.filter(point=>ids.has(point.rowId));},[points,selected]);
 const overlaid=useMemo(()=>lines?.flatMap(line=>{
   const straight=line.x===x&&line.y===y;
   if(!straight&&!(line.x===y&&line.y===x))return [];
   return [{...line,points:line.points.map(([a,b]):[number,number]=>straight?[applyRule(a,xDisplay.rule),applyRule(b,yDisplay.rule)]:[applyRule(b,xDisplay.rule),applyRule(a,yDisplay.rule)])}];
 }),[lines,x,y,xDisplay.rule,yDisplay.rule]);
 const graph=(popup:boolean)=> <div className="chart-plot">
    {(!settingsTarget||popup)&&scales()}
    {grouped.error?<p role="alert">{grouped.error}</p>:visible.length?<ScatterChart key={chartRevision} lines={overlaid} series={plotted} seriesStyles={seriesStyles} fullMarginals={fullMarginals} pointColors={colorValues?.colors} config={{x:{label:snapshot?displayedAxisLabel(originalTable.headers[data.schema.fields.findIndex(f=>f.ref===effectiveRequest.x.field)]??'',{unit:effectiveRequest.x.unit}):xLabel,scale:effectiveRequest.x.scale,inverse:inverseX,...bx},
        y:{label:snapshot?displayedAxisLabel(originalTable.headers[data.schema.fields.findIndex(f=>f.ref===effectiveRequest.y.field)]??'',{unit:effectiveRequest.y.unit}):yLabel,scale:effectiveRequest.y.scale,inverse:inverseY,...by},markerSize:size,opacity,histX:histX&&!!fullMarginals?.count,histY:histY&&!!fullMarginals?.count}} onSelection={rows=>{if(rows===null){if(selectionOperation==='replace')setSelected(null);return;}applySelection(rows,selectionOperation);}} style={chartStyle} selected={selected} rowCategories={rowCategories} onTogglePoint={onPoint} label={disk?t('Crossplot'):undefined}/>:<p className="note">{t("No finite numeric pairs inside the current axis bounds.")}</p>}
    <div className="dock-controls">
      {onPoint&&<label>{t('Selection operation')}<select value={selectionOperation} onChange={event=>setSelectionOperation(event.target.value as SelectionOperation)}>{Object.entries({replace:'Replace selection',union:'Add to selection',intersect:'Intersect selection',subtract:'Subtract from selection'}).map(([value,label])=><option key={value} value={value}>{t(label)}</option>)}</select></label>}
      <button type="button" className="secondary" disabled={!selectedPoints.length} onClick={()=>setViewBounds(autoBounds(selectedPoints.map(p=>p.x),xScale),autoBounds(selectedPoints.map(p=>p.y),yScale))}>{t('Fit selection')}</button>
      {disk?.exportable&&<PairExport disabled={!remote.current||!scopeCount} manifest={{source:disk.project.sourceRevision,revision:'original',query:request.query,
        x:{field:x,unit:xMeta?.unit,scale:xScale,displayUnit:xDisplay.unit},y:{field:y,unit:yMeta?.unit,scale:yScale,displayUnit:yDisplay.unit},
        settings:disk.settings,scope:'eligible-pairs'}}
        rows={signal=>exportDiskWindow(disk,request,signal)}/>}
      {exportSource&&<PairExport disabled={!visible.length} manifest={{source:exportSource.source,revision:exportSource.revision,query:request.query,
        x:{field:exportSource.fields[x],name:xLabel,unit:xDisplay.unit,scale:xScale},
        y:{field:exportSource.fields[y],name:yLabel,unit:yDisplay.unit,scale:yScale},scope:'eligible-pairs',...exportSource.model&&{model:exportSource.model}}}
        rows={async function*(signal){for(const point of visible){
          signal.throwIfAborted();
          yield {x:point.x,y:point.y,rowRef:exportSource.rowRefs[point.rowId],measurements:exportSource.origins(point.rowId,[x,y]).map(({rowValues,...origin})=>origin)};
        }}}/>}
      <button type="button" className="secondary" disabled={!priorBounds} onClick={()=>{if(priorBounds){setViewBounds(priorBounds.x,priorBounds.y);setPriorBounds(undefined);}}}>{t('Previous scale')}</button>
    </div>
    {colorValues&&!hiddenLegend&&<div className="note" aria-label={t('Numeric color legend')}>
      <div style={{height:8,maxWidth:220,background:'linear-gradient(to right,'+COLOR_STOPS.join(',')+')'}}/>
      {colorTitle} · {t(logColor?'Logarithmic':'Linear')} · {colorValues.valid} {t('usable values')} · {colorValues.min??'—'} – {colorValues.max??'—'} · {t('Missing values')}: {colorValues.missing} · {t('Invalid values')}: {colorValues.invalid} · {t('Ambiguous measurements')}: {colorValues.ambiguous}
      <span style={{display:'inline-block',marginInline:5,background:MISSING_COLOR,width:10,height:10}}/>{t('Unavailable color')}
    </div>}
    {marginalDetails()}
    {scopeCount>displayed.length&&<p className="note">{t('Selection applies to displayed pairs only.')}</p>}
    {(onInspect||disk||onPoint)&&<PairBrowser points={windowPoints} label={locator} inspect={onInspect||disk?inspect:undefined}
      selected={selectedIds} choose={id=>applySelection([id],selectionOperation)}/>}
    <Exclusions counts={{...counts,outside:disk?counts.outside:points.length-visible.length}} entries={excludedPage}
      page={diagnosticPage} change={setDiagnosticPage}/>
    {disk&&snapshot&&snapshot.records.length<=50&&<details><summary>{t('Measurement pairs')} ({snapshot.records.length})</summary>
      <ol className="project-point-ids">
        {snapshot.records.map(point=><li key={point.xId+':'+point.yId} data-pair={point.xId+':'+point.yId}>
          <button type="button" className="secondary" onKeyDown={event=>{if(event.key==='Enter'||event.key===' ')event.stopPropagation();}}
            disabled={!remote.current} onClick={()=>disk.inspect(point)}>{point.xId} → {point.yId}</button>{point.branch&&' · '+point.branch+' · '+point.step} · {point.x}, {point.y}
        </li>)}
      </ol></details>}
    {disk&&<output data-testid="crossplot-pair-count">{displayed.length} / {scopeCount} {t('eligible pairs')}</output>}
    {disk&&!remote.current&&snapshot&&<p className="note">{t('Showing the last successful query. Selection and export resume after refresh.')}</p>}
    {remote.error&&<div role="alert">{t(remote.error)} <button type="button" onClick={remote.retry}>{t('Retry')}</button></div>}
    {disk&&!remote.current&&!remote.error&&<span role="status">{t('Loading…')}</span>}
    {!disk&&visible.length>displayed.length&&<p className="note">{displayed.length} / {visible.length} {t('eligible pairs')}</p>}
    <div className="chart-status"><span>{snapshot?scopeCount:points.length}{t(" valid pairs; ")}{(snapshot?.total??table.rows.length+(data.excluded?.length??0))-(snapshot?scopeCount:points.length)}{t(" excluded; ")}{grouped.error?0:windowPoints.length}{t(" plotted.")}</span><span>{grouped.series.length}{t(" series")}</span>{onInspect&&<button className="secondary" disabled={selected?.length!==1} onClick={()=>selected?.length===1&&onInspect(selected[0],[x,y])}>{t('Inspect source measurements')}</button>}</div>
  </div>;
  const workspace=(popup:boolean)=> {
    const inlineSettings=!settingsTarget||popup;
    return <div className={'chart-workspace'+((!panels||!inlineSettings)?' chart-workspace-wide':'')}>
    {inlineSettings&&panels&&left()}
    {!popup&&detached.target?<div className="chart-detached-placeholder"><strong>{t("Crossplot is open in a separate window")}</strong><p className="note">{t("Data, chart settings and selection are shared with this workspace.")}</p><button type="button" onClick={detached.focus}>{t("Focus chart window")}</button><button type="button" className="secondary" onClick={detached.dock}>{t("Return chart here")}</button></div>:graph(popup)}
    {inlineSettings&&panels&&right()}
    </div>;
  };
  const toolbar=(popup:boolean)=> <div className="chart-toolbar">{(!settingsTarget||popup)&&<h3>{t("Crossplot")}</h3>}<span className="chart-toolbar-spacer"/>{(!settingsTarget||popup)&&<><button type="button" className="secondary" onClick={()=>{const show=!(histX||histY);setHistX(show);setHistY(show);}}>{histX||histY?t("Hide histograms"):t("Show histograms")}</button><button type="button" className="secondary" aria-pressed={!panels} onClick={()=>setPanels(v=>!v)}>{panels?t("Hide settings"):t("Show settings")}</button></>}{popup?<button type="button" onClick={detached.dock}>{t("Return to workspace")}</button>:!detached.target?<button type="button" onClick={detached.detach}>{t("Open in separate window ↗")}</button>:<button type="button" onClick={detached.focus}>{t("Focus window ↗")}</button>}
  </div>;
  return <div className="explorer-block crossplot-editor">
    {disk&&settingsTarget&&!detached.target&&<div className="dock-controls"><button type="button" className="secondary" onClick={detached.detach}>{t("Open in separate window ↗")}</button></div>}
    {!settingsTarget&&toolbar(false)}
    {detached.error&&<p role="alert">{t(detached.error)}</p>}
    <MissingFields names={lost}/>
    {settingsTarget&&axisRow()}
    {workspace(false)}
    {settingsTarget&&createPortal(<div className="dock-chart-settings"><div data-inspector-section="Appearance">{toolbar(false)}</div>{left(false)}<div data-inspector-section="Axes">{scales()}</div>{right()}<section data-inspector-section="Links">{linkX.control}{linkY.control}</section></div>,settingsTarget)}
    {detached.target&&createPortal(<div className="chart-popout">{toolbar(true)}{workspace(true)}<p className="note chart-footnote">{t("Linked to the original workspace. Closing or clearing the original dataset closes this window.")}</p></div>,detached.target)}
  </div>;
}
