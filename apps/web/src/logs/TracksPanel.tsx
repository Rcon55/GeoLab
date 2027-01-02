import {applyRule,baseQuantity,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {useCallback,useContext,useEffect,useMemo,useReducer,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Button} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import type {AnalysisSource} from '../subsets';
import {useRowCategories,useScientificSelection} from '../workspace/WorkspaceSelection';
import {depthKinds} from './LasImport';
import type {LogSource} from './logSource';
import {coreFields,corePoints,coreScale,firstCoreFields} from './coreOverlay';
import CoreLinkForm from './CoreLinkForm';
import type {CoreField,CoreLink,CoreView} from './coreOverlay';
import {coreShift,matchedDepths,movesAnything,runsOf,sameCurve,shiftRange,tieShift,tiesOf} from '../picking/matching';
import {CoreMatchHeading,MatchHeading} from '../picking/MatchHeading';
import MatchLayer from '../picking/MatchLayer';
import MatchTable from '../picking/MatchTable';
import StrataLayer,{strataWidth} from '../picking/StrataLayer';
import StrataTable from '../picking/StrataTable';
import UnitsDialog from '../picking/UnitsDialog';
import TrackChart,{depthAxisWidth,plotMargin,trackGap} from './TrackChart';
import type {TrackDrawing} from './TrackChart';
import TrackSettings from './TrackSettings';
import {curveLine,defaultTracks,displayRule,drawnCore,drawnCurve,fullInterval,hiddenSamples,imageTrack,limitInterval,maxTracks,nearestSample,selectedDepths,spectrumTrack,trackPosition,zoomInterval} from './trackModel';
import type {DrawnTrack,Interval,Track,TrackMark,TrackScale} from './trackModel';
import {WorkspaceUnitsContext} from '../workspace/unitSystem';
import {useKept} from '../visualization/useKept';
import type {KeptSettings} from '../workspace/chartSettings';
import {amplitudeReader,outsideColors,spectrumAxis,spectrumCurves,spectrumRows} from './spectrumModel';
import {SpectrumHeading,SpectrumTable} from './SpectrumReading';
import {imageLevel,imagePixels,partsFor,readImage,shownRaster,validColors,variantFor,windowPixels} from './imageModel';
import {ImageHeading,ImageProblems} from './ImageReading';
import PickingOverlay,{columnWidth} from '../picking/PickingOverlay';
import PickingToolbar from '../picking/PickingToolbar';
import BedTable from '../picking/BedTable';
import RocksDialog from '../picking/RocksDialog';
import ReadingHeading from '../picking/ReadingHeading';
import ReadingLayer from '../picking/ReadingLayer';
import {bedRow,readingChartSettings,shiftText} from '../picking/readingTable';
import type {ReadingChart} from '../picking/readingTable';
import {findColumn,firstMethod,maxColumns} from '../picking/readings';
import type {NewColumn} from '../picking/readings';
import {usePicking} from '../picking/usePicking';
import {layeringName} from '../picking/layering';
import type {Layering} from '../picking/layering';
import {pickingSourceId} from '../workspace/screens';
import {hasSampleTable} from './sampleTable';
import LogExportDialog from './LogExportDialog';
import './logs.css';
import '../picking/picking.css';

const noMarks:readonly TrackMark[]=[];
const depthAxisLabels={unknown:'Depth',measured:'MD',vertical:'TVD'} as const;
function DepthFields({interval,full,change}:{interval:Interval;full:Interval;change:(interval:Interval)=>void}){
  const {t}=useLanguage();
  const shown=(value:number)=>String(Math.round(value*100)/100);
  const [draft,setDraft]=useState({interval,from:shown(interval.from),to:shown(interval.to)});
  if(draft.interval!==interval)setDraft({interval,from:shown(interval.from),to:shown(interval.to)});
  const from=Number(draft.from.replace(',','.')),to=Number(draft.to.replace(',','.')),valid=draft.from.trim()!==''&&draft.to.trim()!==''&&to>from;
  return <form className="track-depths" onSubmit={event=>{event.preventDefault();if(valid)change(limitInterval({from,to},full));}}>
    <label>{t('From, m')}<input inputMode="decimal" value={draft.from} aria-invalid={!valid} onChange={event=>setDraft({...draft,from:event.target.value})}/></label>
    <label>{t('To, m')}<input inputMode="decimal" value={draft.to} aria-invalid={!valid} onChange={event=>setDraft({...draft,to:event.target.value})}/></label>
    <Button small type="submit" disabled={!valid}>{t('Show interval')}</Button>
  </form>;
}

export default function TracksPanel({kept,source,sources,marks=noMarks,cores,missing,coreRows,preferredCore,onCore,settingsTarget,label,layering,showLayering,ownLogs,createChart,showTable}:{
  kept:KeptSettings;source:LogSource;sources:readonly LogSource[];/** Constants of a model over the curves it reads. */marks?:readonly TrackMark[];cores:readonly AnalysisSource[];
  /** Datasets that are not loaded. A link to them is kept. */
  missing:readonly {id:string}[];
  /** Rows of the core dataset that checked subsets keep. */
  coreRows?:ReadonlySet<string>;
  /** The dataset of the workspace, offered first. */
  preferredCore:string;
  /** The linked dataset joins the shared selection of the workspace. */
  onCore:(sourceId:string|null)=>void;settingsTarget:HTMLElement;label:string;
  /** Division into beds chosen for this chart. */layering:string|undefined;showLayering:(id:string)=>void;
  /** This file and everything calculated from it. Any other file needs the word of a person that it is the same well. */ownLogs:ReadonlySet<string>;
  /** Opens a chart of readings beside the tracks. */createChart:(layering:Layering,kind:ReadingChart,settings:KeptSettings)=>void;
  /** Opens the table of a source beside the tracks. */showTable?:(sourceId:string,name:string)=>void;
}){
  const {t,language}=useLanguage();
  const [stored,setTracks]=useKept<Track[]>(kept,'tracks',()=>defaultTracks(source));
  const [interval,setInterval]=useKept<Interval>(kept,'interval',()=>fullInterval([source]));
  const [cursor,setCursor]=useState<number|null>(null);
  const [height,setHeight]=useState(400),[exporting,setExporting]=useState(false);
  const [storedLink,setLink]=useKept<CoreLink|undefined>(kept,'link',undefined),[linking,setLinking]=useState(false);
  const selection=useScientificSelection();
  const usable=useMemo(()=>cores.filter(core=>coreFields(core)?.values.length),[cores]);
  // A dataset or a file can be removed while the panel is open.
  const core=usable.find(item=>item.id===storedLink?.sourceId),link=core&&storedLink;
  // A reopened panel joins the selection of its core dataset again.
  useEffect(()=>{if(core)onCore(core.id);},[]);
  useEffect(()=>{if(storedLink&&!core&&!missing.some(item=>item.id===storedLink.sourceId)){setLink(undefined);onCore(null);}},[storedLink,core]);
  const fields=useMemo<CoreField[]>(()=>core?coreFields(core)!.values:[],[core]);
  const spectra=useMemo(()=>new Map(sources.flatMap(from=>from.spectra.map(spectrum=>[spectrum.id,{from,spectrum}] as const))),[sources]);
  const images=useMemo(()=>new Map(sources.flatMap(from=>from.images.map(image=>[image.id,{from,image}] as const))),[sources]);
  const present=(track:Track)=>(!track.spectrum||spectra.has(track.spectrum.spectrumId))&&(!track.image||images.has(track.image.imageId));
  // A new spectrum or image gets its own track once, also when it was added while the panel was closed.
  const [known,setKnown]=useKept<string[]>(kept,'known',()=>[...source.spectra,...source.images].map(({id})=>id));
  useEffect(()=>{
    const added=[...source.spectra.filter(({id})=>!known.includes(id)).map(item=>spectrumTrack(source,item)),...source.images.filter(({id})=>!known.includes(id)).map(item=>imageTrack(source,item))];
    setKnown([...source.spectra,...source.images].map(({id})=>id));
    if(added.length)setTracks(previous=>[...previous.filter(present),...added].slice(0,maxTracks));
  },[source.spectra,source.images]);
  const held=useMemo(()=>stored.filter(present).map(track=>({...track,curves:track.curves.filter(curve=>sources.some(item=>item.id===curve.logId)),
    core:track.core.filter(item=>fields.some(field=>field.ref===item.field))})),[stored,sources,fields,spectra,images]);
  const system=useContext(WorkspaceUnitsContext);
  /** What the panel draws and reads. The settings change the stored tracks. */
  const tracks=useMemo(()=>held.map<DrawnTrack>(track=>({...track,curves:track.curves.map(curve=>drawnCurve(sources.find(item=>item.id===curve.logId)!,curve,system)),
    core:track.core.map(item=>drawnCore(fields.find(field=>field.ref===item.field)!,item,system))})),[held,sources,fields,system]);
  const shownSources=useMemo(()=>{const ids=new Set(tracks.flatMap(track=>[...track.curves.map(curve=>curve.logId),...track.spectrum?[track.spectrum.logId]:[],...track.image?[track.image.logId]:[]]));return sources.filter(item=>item.id===source.id||ids.has(item.id));},[tracks,sources,source.id]);
  const full=useMemo(()=>fullInterval(shownSources),[shownSources]);
  const samples=useMemo(()=>new Map(core&&link?[...new Set(tracks.flatMap(track=>track.core.map(item=>item.field)))].map(field=>[field,corePoints(core,link,field,coreRows)]):[]),[tracks,core,link,coreRows]);
  const number=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:5});
  const {tools,onKey,onPanelKey}=usePicking({kept,source,sources,cores,link,tracks,shown:layering,show:showLayering,interval,full,setInterval,cursor});
  const [rocksOpen,setRocksOpen]=useState(false),editRocks=useCallback(()=>setRocksOpen(true),[]),[unitsOpen,setUnitsOpen]=useState(false),dating=tools.mode==='stratigraphy',aged=dating||tools.stratigraphy.strata.tops.length>0?strataWidth:0,rocky=tools.layering?columnWidth:0,side=aged+rocky;
  const chosenElsewhere=selection?.selected,linked=useMemo(()=>new Set(tools.layering&&chosenElsewhere?.size?tools.layers.beds.filter(bed=>chosenElsewhere.has(bedRow(tools.layering!.id,bed.id))).map(bed=>bed.id):[]),[tools.layering,tools.layers,chosenElsewhere]);
  const taking=tools.mode==='readings',matching=tools.mode==='matching',{match}=tools.matching;
  const depthsOf=useCallback((curve:{logId:string;position:number})=>matchedDepths(sources.find(item=>item.id===curve.logId)!.logs.depthsM,tiesOf(match,curve)),[sources,match]);
  const moving=matching?tools.matching.set:undefined,movingCore=matching&&tools.matching.coreMoves;
  /** Core after matching. */
  const points=useMemo(()=>match?.on&&link&&runsOf(match,link)?new Map([...samples].map(([field,own])=>[field,{...own,points:own.points.map(point=>({...point,depth:point.depth+coreShift(match,link,point.depth)}))}])):samples,[samples,match,link]);
  const coreShifts=match?.on&&link?shiftRange((runsOf(match,link)??[]).map(run=>run.shift)):undefined;
  const depthText=(depth:number)=>depth.toLocaleString(language,{maximumFractionDigits:3});
  const shiftNote=(shifts:readonly number[])=>{const range=shiftRange(shifts)!;return t('Shifted by')+' '+[...new Set([range.least,range.most].map(shift=>shiftText(shift,language)))].join(' … ')+' '+t('m');};
  const columnsFull=tools.readings.columns.length>=maxColumns;
  const curveColumn=(logId:string,position:number):NewColumn=>{const from=sources.find(item=>item.id===logId)!,{name,unit}=from.logs.curves[position-1];return {logId,position,name:from.id===source.id?name:name+' ('+from.name+')',unit,method:firstMethod(from.quantities[position])};};
  const coreColumn=(field:CoreField):NewColumn=>({core:{...link!,field:field.ref},name:t('Core')+': '+field.name,unit:field.unit??'',method:firstMethod(field.quantity)});
  /** Depths of two files agree only in one well, and only a person knows that. */
  function readCurves(wanted:readonly NewColumn[]){
    const foreign=[...new Set(wanted.flatMap(item=>'logId' in item&&!ownLogs.has(item.logId)&&!tools.readings.columns.some(column=>'logId' in column&&column.logId===item.logId)?sources.find(from=>from.id===item.logId)!.name:[]))];
    if(foreign.length&&!window.confirm(fillMessage(t('Curves of another file: {names}. Is it the same well as {name}, with the same depths?'),{names:foreign.join(', '),name:source.name})))return;
    tools.readCurves(wanted);
  }
  const readAll=()=>readCurves(tracks.flatMap(track=>[...track.curves.map(curve=>curveColumn(curve.logId,curve.position)),...link?track.core.map(item=>coreColumn(fields.find(field=>field.ref===item.field)!)):[]]));

  const legends=useMemo(()=>new Map(tracks.flatMap(track=>track.curves.map(curve=>{
    const from=sources.find(item=>item.id===curve.logId)!,own=from.logs.curves[curve.position-1],rule=displayRule(from,curve.position,curve.unit);
    return [curve.id,{from,own,rule,...hiddenSamples(own.values,rule,curve.scale)}] as const;
  }))),[tracks,sources]);
  const colored=useMemo(()=>new Map(tracks.flatMap(({id,spectrum:view})=>{
    if(!view)return [];
    const {from,spectrum}=spectra.get(view.spectrumId)!;
    return [[id,{view,from,spectrum,axis:spectrumAxis(spectrum),read:amplitudeReader(from.logs,spectrum,view.density),outside:outsideColors(from.logs,spectrum,view.density,view.scale)}] as const];
  })),[tracks,spectra]);
  const categoryOf=useRowCategories();
  const [across,setAcross]=useState(.5),[arrived,partArrived]=useReducer((count:number)=>count+1,0),panel=useRef({});
  const pictured=useMemo(()=>new Map(tracks.flatMap(({id,image:view})=>view?[[id,{view,...images.get(view.imageId)!}] as const]:[])),[tracks,images]);
  const parts=useMemo(()=>new Set([...pictured.values()].map(({image})=>image.parts)),[pictured]);
  useEffect(()=>{
    const stops=[...parts].map(item=>item.subscribe(partArrived));
    return ()=>{for(const stop of stops)stop();for(const item of parts)item.want(panel.current,null);};
  },[parts]);
  /** Rows that set the colors of a sliding window lie outside the view too. */
  const marginOf=(view:{colors:{mode:string;window:number}})=>view.colors.mode==='window'?windowPixels(view.colors.window,interval,height):0;
  useEffect(()=>{
    for(const item of parts)item.want(panel.current,[...pictured.values()].filter(({image})=>image.parts===item).flatMap(({view})=>{
      const level=imageLevel(item,interval,height),beyond=marginOf(view)*(interval.to-interval.from)/height;
      return [...cursor===null?[]:[readImage(item,view,cursor,across).part],...partsFor(item,level,variantFor(item,level,view.turn),{from:interval.from-beyond,to:interval.to+beyond})];
    }));
  },[parts,pictured,interval,height,cursor,across]);
  const rasters=useMemo(()=>new Map([...pictured].map(([id,{view,image}])=>{
    const margin=marginOf(view),raster=shownRaster(image.parts,view,interval,height,margin);
    return [id,{raster,data:imagePixels(raster,image.parts.manifest,validColors(view.colors)?view.colors:{...view.colors,mode:'whole'},margin)}] as const;
  })),[pictured,interval,height,arrived]);
  const chosenDepths=useMemo(()=>selection?.selected?selectedDepths(selection.selected,source):[],[selection?.selected,source]);
  const drawing=useMemo(()=>{
    let decimated=false,highest=false,thinned=false;
    const drawn=tracks.map<TrackDrawing>(track=>{
      const scales=[...track.curves,...track.core].map(item=>item.scale),first=scales[0];
      const item=colored.get(track.id);
      // The layer of the tool draws what moves.
      const still=track.curves.filter(curve=>!moving?.curves.some(one=>sameCurve(one,curve)));
      const across=item?.spectrum.positions.length??0;
      const spectrum=item&&{axis:item.axis,scale:item.view.scale,rows:spectrumRows(item.from.logs.depthsM,item.read,across,interval,height),
        curves:item.view.display==='curves'?{...spectrumCurves(item.from.logs.depthsM,item.read,across,interval,height,item.view.height),interval,height:item.view.height}:undefined};
      highest||=!!spectrum&&!spectrum.curves&&spectrum.rows.decimated;
      thinned||=!!spectrum?.curves?.thinned;
      const picture=rasters.get(track.id);
      return {id:track.id,spectrum,raster:picture&&{data:picture.data,points:picture.raster.points,pixels:height},log:first?.log?Math.max(1,Math.round(Math.abs(Math.log10(first.right/first.left)))):0,
        lines:still.map(curve=>{
          const {from,own,rule}=legends.get(curve.id)!,place=trackPosition(curve.scale);
          const result=curveLine(depthsOf(curve),own.values,value=>place(applyRule(value,rule)),interval,height);
          decimated||=result.decimated;
          return {color:curve.color,line:result.line};
        }),
        marks:[...item?.axis.times?marks.filter(mark=>mark.spectrum===item.spectrum.id).map(({value,interval,color,dash})=>{const x=trackPosition({...item.axis.times!,log:true})(value);return {color,dash,line:[[x,interval.from],[x,interval.to]] as [number,number][]};}):[],
          ...still.flatMap(curve=>marks.filter(mark=>!mark.spectrum&&mark.logId===curve.logId&&mark.position===curve.position).map(({value,interval,color,dash})=>
          ({color,dash,line:[[trackPosition(curve.scale)(applyRule(value,legends.get(curve.id)!.rule)),interval.from],[trackPosition(curve.scale)(applyRule(value,legends.get(curve.id)!.rule)),interval.to]] as [number,number][]})).filter(({line})=>!Number.isNaN(line[0][0])))],
        points:(movingCore?[]:track.core).map(item=>{
          const place=trackPosition(item.scale);
          return {points:(points.get(item.field)?.points??[]).map(({ref,depth,value})=>({ref,depth,x:place(applyRule(value,item.shown.rule)),color:categoryOf(ref)?.color??item.color}))
            .filter(({depth,x})=>!Number.isNaN(x)&&depth>=interval.from&&depth<=interval.to)};
        })};
    });
    return {drawn,decimated,highest,thinned};
  },[tracks,marks,colored,rasters,legends,points,categoryOf,interval,height,depthsOf,moving,movingCore]);

  const addCore=(field:CoreField,color:string,own=core,at=link):CoreView=>{
    const log=/permeability/.test(field.quantity??field.name);
    return {id:crypto.randomUUID(),field:field.ref,color,scale:coreScale(own&&at?corePoints(own,at,field.ref).points:[],log),unit:null};
  };
  function confirmCore(next:CoreLink){
    const own=usable.find(item=>item.id===next.sourceId)!;
    const chosen=firstCoreFields(coreFields(own)!.values);
    setLink(next);setLinking(false);onCore(next.sourceId);
    setTracks(previous=>[...previous.map(track=>({...track,core:[]})).filter(track=>track.curves.length||track.spectrum||track.image),
      ...chosen.map((field,index)=>({id:crypto.randomUUID(),curves:[],core:[addCore(field,['#b4234b','#0f766e'][index],own,next)]}))]);
  }
  const scaleText=({left,right}:TrackScale,unit:string)=><span className="track-scale-text"><span>{number(left)}</span><span>{unit}</span><span>{number(right)}</span></span>;
  const hiddenNote=(outside:number,nonpositive:number)=>[outside&&fillMessage(t('{count} outside the scale'),{count:outside.toLocaleString(language)}),
    nonpositive&&fillMessage(t('{count} not positive, not drawn'),{count:nonpositive.toLocaleString(language)})].filter(Boolean).join(' · ');
  const columns={gridTemplateColumns:`${depthAxisWidth}px ${aged?aged+'px ':''}${rocky?rocky+'px ':''}repeat(${Math.max(1,tracks.length)},minmax(0,1fr))`};

  return <div className="tracks" onKeyDown={onPanelKey}>
    {createPortal(<TrackSettings tracks={held} setTracks={setTracks} sources={sources} ownId={source.id} coreFields={fields} addCore={addCore}/>,settingsTarget)}
    <div className="dock-controls tracks-toolbar">
      <DepthFields interval={interval} full={full} change={setInterval}/>
      <Button small icon="zoom-in" aria-label={t('Zoom in')} title={t('Zoom in')} onClick={()=>setInterval(zoomInterval(interval,.5,(interval.from+interval.to)/2,full))}/>
      <Button small icon="zoom-out" aria-label={t('Zoom out')} title={t('Zoom out')} onClick={()=>setInterval(zoomInterval(interval,2,(interval.from+interval.to)/2,full))}/>
      <Button small onClick={()=>setInterval(full)}>{t('Whole well')}</Button>
      {showTable&&<><Button small icon="th" disabled={!hasSampleTable(source)} title={t('Every curve of the file by depth')} onClick={()=>showTable(source.id,source.name)}>{t('Log table')}</Button>
        <Button small icon="th-derived" disabled={!tools.layering||!tools.readings.columns.length} title={t(tools.readings.columns.length?'Readings of the beds, a row for every bed':'There are no readings yet. Take them with the Readings tool.')} onClick={()=>tools.layering&&showTable(pickingSourceId(tools.layering),layeringName(tools.layering,t))}>{t('Table of readings')}</Button>
        <Button small icon="export" disabled={!hasSampleTable(source)} title={t('Save curves of the file and calculated ones')} onClick={()=>setExporting(true)}>{t('Export')}</Button></>}
      {exporting&&<LogExportDialog source={source} close={()=>setExporting(false)}/>}
      {usable.length>0&&!linking&&<Button small icon="link" onClick={()=>setLinking(true)}>{t(link?'Change core':'Show core')}</Button>}
      {link&&<Button small minimal onClick={()=>{setLink(undefined);onCore(null);setTracks(previous=>previous.map(track=>({...track,core:[]})).filter(track=>track.curves.length||track.spectrum||track.image));}}>{t('Remove core')}</Button>}
    </div>
    <PickingToolbar tools={tools} sources={sources} logId={source.id} show={showLayering} editRocks={editRocks} editUnits={()=>setUnitsOpen(true)} readAll={readAll} createChart={kind=>tools.layering&&createChart(tools.layering,kind,readingChartSettings(tools.layering,kind,id=>tools.series.get(id)?.quantity))}/>
    {unitsOpen&&<UnitsDialog wellName={id=>sources.find(item=>item.id===id)?.name??t('Not in the session')} close={()=>setUnitsOpen(false)}/>}
    {rocksOpen&&<RocksDialog close={()=>setRocksOpen(false)}/>}
    {linking&&<CoreLinkForm cores={usable} preferred={preferredCore} well={source.logs.well} confirm={confirmCore} cancel={()=>setLinking(false)}/>}
    {core&&link&&<p className="note" role="status">{t('Core')}: {core.name}{link.wellField&&' · '+link.well}. {coreShifts&&(coreShifts.least||coreShifts.most)?shiftNote([coreShifts.least,coreShifts.most])+'.':t('Core is shown at the depth given by its source. No depth shift is applied.')}</p>}
    {[...new Set([...pictured.values()].map(({image})=>image))].map(image=><ImageProblems key={image.id} image={image}/>)}
    <div className="track-headings" style={columns}>
      <div className="track-heading"><span title={t(depthKinds[source.logs.depthKind])}>{t(depthAxisLabels[source.logs.depthKind])}, {t('m')}</span><output data-testid="track-cursor">{cursor===null?'—':cursor.toLocaleString(language,{maximumFractionDigits:2,minimumFractionDigits:2})}</output></div>
      {aged>0&&<div className="track-heading"><span>{t('Age')}</span></div>}
      {rocky>0&&<div className="track-heading"><span>{t('Lithology')}</span></div>}
      {tracks.map((track,index)=><div key={track.id} className="track-heading" role="group" aria-label={t('Track')+' '+(index+1)}>
        {colored.has(track.id)&&(({from,spectrum,view,outside})=><SpectrumHeading source={from} own={from.id===source.id} view={view} spectrum={spectrum} cursor={cursor} outside={outside}/>)(colored.get(track.id)!)}
        {marks.filter(mark=>mark.spectrum&&mark.spectrum===colored.get(track.id)?.spectrum.id).map(({value,color})=><small key={color} className="track-cutoff" style={{borderColor:color}}>{fillMessage(t('Cutoff: {value} ms'),{value:number(value)})}</small>)}
        {pictured.has(track.id)&&(({from,image,view})=><ImageHeading source={from} own={from.id===source.id} image={image} view={view} raster={rasters.get(track.id)!.raster} cursor={cursor} across={across}/>)(pictured.get(track.id)!)}
        {track.curves.map((curve,_,all)=>{
          // Curves of two calculations have one name, so each says whose it is.
          const alike=({id}:typeof curve)=>all.some(other=>other.id!==id&&legends.get(other.id)!.own.name===legends.get(id)!.own.name);
          const {from,own,rule,outside,nonpositive}=legends.get(curve.id)!;
          const depths=depthsOf(curve),shifts=tiesOf(match,curve).map(tieShift),shifted=depths!==from.logs.depthsM,at=cursor===null?-1:nearestSample(depths,cursor),value=at<0?NaN:applyRule(own.values[at],rule);
          const quantity=from.quantities[curve.position],hidden=hiddenNote(outside,nonpositive);
          return <div key={curve.id} className="track-legend" style={{borderColor:curve.color}} title={[from.id!==source.id&&from.name,own.description,baseQuantity(quantity)==='neutron_porosity_fraction'&&t('Matrix not stated')].filter(Boolean).join(' · ')}>
            <span className="track-name">{taking?<ReadingHeading tools={tools} name={own.name} column={findColumn(tools.readings,curve)} full={columnsFull} start={()=>readCurves([curveColumn(curve.logId,curve.position)])}/>:matching?<MatchHeading tools={tools.matching} name={own.name} curve={curve}/>:<strong>{own.name}</strong>}{from.id!==source.id&&(alike(curve)?<small className="track-chain"> {from.chain??from.name}</small>:<small> {from.name}</small>)}</span>
            <output>{at<0?'—':Number.isNaN(value)?t('no value'):number(value)}{at>=0&&<small title={shifted?t('Depth in the file')+': '+depthText(from.logs.depthsM[at]):undefined}> @ {depthText(depths[at])}</small>}</output>
            {!track.spectrum&&scaleText(curve.scale,unitLabel(curve.unit||own.unit)||'—')}{(shifted||matching)&&<small className="note match-note">{shifted?shiftNote(shifts):'\u00a0'}</small>}{hidden&&<small className="note">{hidden}</small>}
          </div>;
        })}
        {track.core.map(item=>{
          const field=fields.find(entry=>entry.ref===item.field)!,data=points.get(item.field),place=trackPosition(item.scale);
          const positions=data?.points.map(point=>place(applyRule(point.value,item.shown.rule)))??[],nonpositive=positions.filter(Number.isNaN).length,outside=positions.filter(x=>x<-1e-9||x>1+1e-9).length;
          const beyond=data?.points.filter(point=>point.depth<full.from||point.depth>full.to).length;
          const notes=[fillMessage(t('{count} core points'),{count:data?.points.length??0}),hiddenNote(outside,nonpositive),
            beyond&&fillMessage(t('{count} deeper or shallower than the logs'),{count:beyond}),
            data?.repeated&&fillMessage(t('{count} samples with several values are left out'),{count:data.repeated})].filter(Boolean).join(' · ');
          return <div key={item.id} className="track-legend track-core" style={{borderColor:item.color}} title={field.name}>
            <span className="track-name">{taking?<ReadingHeading tools={tools} name={t('Core')+': '+field.name} column={findColumn(tools.readings,{core:{...link!,field:item.field}})} full={columnsFull} start={()=>readCurves([coreColumn(field)])}/>:matching?<CoreMatchHeading tools={tools.matching} name={t('Core')+': '+field.name} field={item.field}/>:<strong>{t('Core')}: {field.name}</strong>}</span>{scaleText(item.scale,unitLabel(item.shown.unit))}<small className="note">{notes}</small></div>;
        })}
        {!track.curves.length&&!track.core.length&&!track.spectrum&&!track.image&&<span className="note">{t('Empty track. Add a curve in the chart settings.')}</span>}
      </div>)}
    </div>
    {tracks.length?<TrackChart language={language} tracks={drawing.drawn} interval={interval} full={full} cursor={cursor} setInterval={setInterval} setCursor={setCursor} across={across} setAcross={setAcross}
      moveAcross={by=>{const points=[...pictured.values()][0]?.image.parts.manifest.points??1;setAcross((Math.min(points-1,Math.max(0,Math.floor(across*points)+by))+.5)/points);}} onHeight={setHeight}
      selected={selection?.selected} selectedDepths={chosenDepths} onPoint={ref=>selection?.toggleRow(ref)}
      label={label+'. '+t('Arrows move the cursor, Page Up and Page Down move the interval, plus and minus zoom, Home shows the whole well.')+(tools.mode==='boundaries'?' '+t('Enter adds a boundary at the cursor, arrows move the chosen one, Delete removes it.'):taking?' '+t('Left and right arrows move the chosen reading, Delete returns the value from samples.'):matching?' '+t('Enter adds a tie at the cursor, arrows move the chosen tie or core interval, Delete removes the tie.'):dating?' '+t('Enter puts the top of the chosen horizon at the cursor, arrows move it, Delete removes it.'):'')} columns={side} onKey={onKey}>
      {tools.readingsShown&&<ReadingLayer tools={tools} tracks={tracks} sources={sources} interval={interval} margin={plotMargin} axis={depthAxisWidth+side} gap={trackGap}/>}
      {matching&&<MatchLayer tools={tools} tracks={tracks} sources={sources} points={samples} interval={interval} full={full} setInterval={setInterval} margin={plotMargin} axis={depthAxisWidth+side} gap={trackGap}/>}
      <PickingOverlay tools={tools} linked={linked} interval={interval} full={full} setInterval={setInterval} margin={plotMargin} axis={depthAxisWidth+aged} editRocks={editRocks}/>
      {aged>0&&<StrataLayer tools={tools} interval={interval} full={full} setInterval={setInterval} margin={plotMargin} axis={depthAxisWidth}/>}</TrackChart>
      :<p className="note">{t('No curves are shown. Add a track in the chart settings.')}</p>}
    {matching?<MatchTable tools={tools}/>:dating?<StrataTable tools={tools}/>:(tools.layering||tools.mode!=='view')&&<BedTable tools={tools}/>}
    {(matching||movesAnything(match))&&(colored.size>0||pictured.size>0)&&<p className="note">{t('Spectra and borehole images stay at the depths of their files.')}</p>}
    {[...colored].map(([id,{from,spectrum,view}])=><SpectrumTable key={id} source={from} spectrum={spectrum} view={view} cursor={cursor}/>)}
    <p className="note tracks-status" role="status">{drawing.decimated?t('Each pixel shows the lowest and highest sample. Zoom in to see every sample.'):[...rasters.values()].every(({raster})=>raster.averaged<=1)&&t('Every sample is drawn.')} {drawing.highest&&t('Each pixel of a spectrum shows the highest value of each bin.')+' '}{drawing.thinned&&t('Not every depth has room for its spectrum. Each interval shows a typical recorded one, with the median sum. Zoom in or switch to the color map to find thin beds.')+' '}{t(tools.mode==='view'?'Drag to choose an interval. Scroll to move, Ctrl and scroll to zoom.':'Scroll to move, Ctrl and scroll to zoom.')}</p>
  </div>;
}
