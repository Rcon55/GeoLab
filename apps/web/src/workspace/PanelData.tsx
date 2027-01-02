import {applyRule} from '../../../../src/geolab/units/dictionary.ts';
import {createContext,useContext,useMemo,useState} from 'react';
import type {ComponentProps,ReactNode} from 'react';
import {Button} from '@blueprintjs/core';
import {useLanguage,useTranslation,countLabel,fillMessage} from '../i18n';
import {quantityOf} from '../../../../src/geolab/units/dictionary.ts';
import {useQuantities} from '../dictionary/quantities';
import {axisOptions,compareSeries,matchAxis,sameQuantity} from '../comparison';
import type {AxisMatch,AxisOption,Comparison,ComparisonSeries} from '../comparison';
import {sourceGroups,subsetMembers,subsetScope} from '../subsets';
import type {AnalysisSource,Subset,SubsetFilter,SubsetMembers} from '../subsets';
import {selectRows} from '../visualization/model';
import {fieldCodec,forgetAxes,missingFields} from './chartSettings';
import type {KeptSettings} from './chartSettings';
import MissingFields from '../visualization/MissingFields';
import {useKept} from '../visualization/useKept';
import {MAX_SERIES,addedSeries,attach,detach,isDetached,nextColor,restoreOwn,seriesOf,viewOf} from './viewSets';
import type {SeriesChoice,ViewTarget} from './viewSets';
import {useSession} from './dataSession';
import Crossplot from '../visualization/Crossplot';
import HistogramEditor from '../visualization/HistogramEditor';
import {isPorosityPermeability} from '../visualization/firstChart';
import type {Decimal,Table} from '../data';
import {numberCell} from '../data';
import type {ValueLine} from '../models/shaleModel';
import {useWorkspaceSelection} from './WorkspaceSelection';
import {localOrigins,observationOrigins} from './OriginDialog';
import type {OriginRecord} from './OriginDialog';
import {WorkspaceUnitsContext,displayRule,headerInUnit} from './unitSystem';

export type AnalysisSources=readonly AnalysisSource[];
/** Datasets that a chart can compare, and the way to describe a new subset. */
export const PanelDataContext=createContext<{sources:AnalysisSources;createSubset:(sourceId:string,filters?:SubsetFilter[],panel?:string)=>void}|null>(null);
/** Column of a chart, or the key of a measurement group, on each axis. */
export type AxisKeys={x:string;y:string;logX:boolean;logY:boolean};

/** Series that the checkboxes of the tree and the additions of this tab give. */
export function usePanelSeries(target:ViewTarget,sourceId:string){
  const {subsets,views}=useSession();
  const checked=viewOf(views,target).subsets,added=addedSeries(views,target);
  // A category changes the set of the tab but not its series, and they must stay the same objects.
  return useMemo(()=>seriesOf(checked,added,sourceId,subsets),[checked,added,sourceId,subsets]);
}

export function readMembers(source:Pick<AnalysisSource,'local'|'scientific'>|undefined,subset:Subset|undefined):{members?:SubsetMembers;error?:string}{
  const scope=source&&subset&&subsetScope(source);
  if(!scope)return {};
  try{return {members:subsetMembers(scope,subset.filters)};}
  catch(error){return {error:error instanceof Error?error.message:String(error)};}
}

/** Says which rows the tab shows and whose checkboxes choose them. */
export function PanelDataBar({target,sourceId,series,shown,total,union,addable,children}:{
  target:ViewTarget;sourceId:string;series:readonly SeriesChoice[];shown:number;total:number;/** Rows of several subsets are joined. */union:boolean;addable:boolean;children?:ReactNode;
}){
  const {t,language}=useLanguage();
  const {sources,createSubset}=useContext(PanelDataContext)!;
  const {subsets,views,setViews}=useSession();
  const detached=isDetached(views,target);
  const used=new Set(series.map(item=>JSON.stringify([item.sourceId,item.subsetId])));
  // Subsets of this dataset are checked in the tree. Other rows are added to one chart by hand.
  const candidates=sources.map(source=>({source,items:[{subsetId:'',name:t('All rows')},
    ...source.id===sourceId?[]:subsets.filter(subset=>subset.sourceId===source.id).map(subset=>({subsetId:subset.id,name:subset.name}))]
    .filter(item=>!used.has(JSON.stringify([source.id,item.subsetId])))})).filter(entry=>entry.items.length)
    .sort((a,b)=>Number(b.source.id===sourceId)-Number(a.source.id===sourceId));
  function add(value:string){
    const [source,subsetId]=JSON.parse(value) as [string,string];
    setViews(previous=>{
      const added=addedSeries(previous,target);
      const color=subsets.find(subset=>subset.id===subsetId)?.color??nextColor([...subsets,...added].map(item=>item.color));
      return detach(previous,target,[...added,{id:crypto.randomUUID(),sourceId:source,subsetId,color}]);
    });
  }
  return <div className="panel-data" role="group" aria-label={t('Chart data')}>
    <span className="note" role="status">{fillMessage(t('{matched} of {total}'),{matched:shown.toLocaleString(language),total:total.toLocaleString(language)})} {countLabel(language,'records',total)}
      {union&&<> · {t('all checked subsets together, each row once')}</>}</span>
    <Button small active={detached} aria-pressed={detached} icon={detached?'unlink':'link'}
      title={t(detached?'Follow the checkboxes of the whole screen again':'Choose data for this tab only')}
      onClick={()=>setViews(previous=>detached?attach(previous,target):restoreOwn(previous,target))}>{t('Own set')}</Button>
    {addable&&candidates.length>0&&<select aria-label={t('Add series')} value="" disabled={series.length>=MAX_SERIES} onChange={event=>add(event.target.value)}>
      <option value="">{series.length>=MAX_SERIES?t('Series limit reached'):t('Add series…')}</option>
      {candidates.map(({source,items})=><optgroup key={source.id} label={source.name}>
        {items.map(item=><option key={item.subsetId} value={JSON.stringify([source.id,item.subsetId])}>{item.name}</option>)}
      </optgroup>)}
    </select>}
    <Button small minimal icon="filter" onClick={()=>createSubset(sourceId,undefined,target.panel)}>{t('New subset')}</Button>
    <span className="panel-data-spacer"/>
    {children}
  </div>;
}

type Resolved={choice:SeriesChoice;name:string;color:string;source:AnalysisSource;x:AxisMatch;y:AxisMatch;members?:SubsetMembers;error?:string};
/** Every row of a dataset. Subsets never take this color. */
const ROWS_COLOR='#176b62';
/** One crossplot of several subsets or datasets. */
export function ComparisonPanel({target,panel,label,settingsTarget,kept,source,choices,axes,setAxes,onOrigins}:{
  target:ViewTarget;panel:string;label:string;settingsTarget:HTMLElement;kept:KeptSettings;source:AnalysisSource;choices:SeriesChoice[];
  axes:AxisKeys;setAxes:(axes:AxisKeys)=>void;onOrigins:(records:OriginRecord[])=>void;
}){
  const t=useTranslation();
  const {sources}=useContext(PanelDataContext)!;
  const {subsets,setViews}=useSession();
  // Only series added by hand choose their own fields or leave the chart here.
  const changeAdded=(update:(series:readonly SeriesChoice[])=>readonly SeriesChoice[])=>setViews(previous=>detach(previous,target,update(addedSeries(previous,target))));
  const others=choices.some(item=>item.sourceId!==source.id);
  const options=useMemo(()=>axisOptions(source),[source]);
  const x=options.find(option=>option.key===axes.x)??options[0],y=options.find(option=>option.key===axes.y)??options[1]??options[0];
  // A new measurement starts a new view. Swapping the axes keeps the current one.
  const [view,setView]=useState({revision:0,logX:axes.logX,logY:axes.logY});
  const single=choices.every(item=>item.sourceId===source.id);
  const resolved=useMemo<Resolved[]>(()=>choices.map(choice=>{
    const own=choice.sourceId===source.id,from=own?source:sources.find(item=>item.id===choice.sourceId)!;
    const subset=subsets.find(item=>item.id===choice.subsetId);
    const fields=own?[]:axisOptions(from);
    return {choice,source:from,color:choice.color??subset?.color??ROWS_COLOR,name:subset?.name||(single?t('All rows'):from.name),...readMembers(from,subset),
      x:own?{option:x}:matchAxis(x,fields,choice.x),y:own?{option:y}:matchAxis(y,fields,choice.y)};
  }),[choices,source,sources,subsets,x,y,single,t]);
  const {nameOf}=useQuantities();
  const comparison=useMemo<Comparison>(()=>{
    const series=resolved.flatMap<ComparisonSeries>(({choice,name,source,x,y,members,error})=>'option' in x&&'option' in y&&!error?
      [{id:choice.id,name,source,members:members?.ids,x:x.option,y:y.option}]:[]);
    const axisName=(option:AxisOption)=>{
      return !option.quantity||!quantityOf(option.quantity)||single&&!option.group?option.name:nameOf(option.quantity);
    };
    return compareSeries(series,{x,y},axisName);
  },[resolved,x,y,single,nameOf]);
  const colors=useMemo(()=>new Map(resolved.map(({choice,color})=>[choice.id,color])),[resolved]);
  const input=useMemo(()=>({schema:comparison.schema,records:comparison.records,labels:comparison.labels,excluded:comparison.excluded,
    inspectExcluded:(rows:Parameters<typeof observationOrigins>[0])=>onOrigins(observationOrigins(rows)),pairing:{kind:'wide' as const}}),[comparison,onOrigins]);
  const selection=useWorkspaceSelection(comparison.rowIds)!;
  const origins=(index:number):OriginRecord[]=>{
    const origin=comparison.origins[index];
    if(!origin)return [];
    if(origin.measurements)return observationOrigins(origin.measurements);
    const local=origin.source.original??origin.source.local!;
    // The original table keeps every row, so the position is found by identity.
    return localOrigins(local,local.identity.rows.indexOf(comparison.rowIds[index]),[...new Set(origin.columns)]);
  };
  const setAxis=(role:'x'|'y',key:string)=>{
    const other=role==='x'?'y':'x',swap=!!source.scientific&&!source.local&&key===axes[other];
    const next={...axes,[role]:key,...(swap?{[other]:axes[role]}:{})};
    const quantity=(value:string)=>options.find(option=>option.key===value)?.quantity;
    const logY=isPorosityPermeability(quantity(next.x),quantity(next.y));
    forgetAxes(kept);
    setAxes({...next,logX:false,logY});
    setView(previous=>({revision:previous.revision+1,logX:false,logY}));
    // Field choices of other sources were made for the previous quantity.
    if(others)changeAdded(series=>series.map(({x,y,...item})=>swap?item:role==='x'?{...item,y}:{...item,x}));
  };
  const update=(id:string,patch:Partial<SeriesChoice>)=>changeAdded(series=>series.map(item=>item.id===id?{...item,...patch}:item));
  const axisSelect=(role:'x'|'y',name:string,value:AxisOption)=><label>{t(name)}<select value={value.key} title={value.label} onChange={event=>setAxis(role,event.target.value)}>
    {options.map(option=><option key={option.key} value={option.key}>{option.label}</option>)}</select></label>;
  const field=(entry:Resolved,role:'x'|'y')=>{
    const match=entry[role],primary=role==='x'?x:y;
    if('option' in match&&entry.choice.sourceId===source.id)return null;
    const candidates='option' in match?sameQuantity(primary,axisOptions(entry.source)):match.options;
    if('problem' in match&&match.problem!=='choose')return <span role="alert">{role.toUpperCase()}: {match.problem==='undeclared'?
      fillMessage(t(source.local?'The unit of “{field}” is not declared, so other datasets cannot join this axis.':'“{field}” has no unit shared between datasets. Choose another measurement.'),{field:primary.name}):
      fillMessage(t('No field with the quantity of “{field}”. Declare its unit or choose another axis.'),{field:primary.name})} {(source.local||entry.source.local)&&<a href="/import">{t('Quantities and units')}</a>}</span>;
    const only='option' in match&&candidates.length===1;
    const title='option' in match?match.option.label:undefined;
    return only?<span className="note" title={title}>{role.toUpperCase()}: {title}</span>:
      <label>{role.toUpperCase()}<select aria-label={fillMessage(t(role==='x'?'X field of {name}':'Y field of {name}'),{name:entry.name})} title={title} value={'option' in match?match.option.key:''}
        onChange={event=>update(entry.choice.id,{[role]:event.target.value})}>
        {!('option' in match)&&<option value="">{t('Choose field')}</option>}
        {candidates.map(option=><option key={option.key} value={option.key}>{option.label}</option>)}
      </select></label>;
  };
  return <>
    <ul className="panel-series" aria-label={t('Compared series')}>{resolved.map(entry=><li key={entry.choice.id}>
        <span className="category-color" aria-hidden style={{backgroundColor:entry.color}}/><strong>{entry.name}</strong>{!(single||entry.name===entry.source.name)&&<span className="note">{entry.source.name}</span>}
        {entry.error?<span role="alert">{t(entry.error)}</span>:<>
          {field(entry,'x')}{field(entry,'y')}
          <span className="note">{t('points:')} {comparison.points.get(entry.choice.id)??0}</span></>}
        {entry.choice.id!=='all'&&entry.choice.id!==entry.choice.subsetId&&<Button small minimal icon="cross" aria-label={fillMessage(t('Remove series {name}'),{name:entry.name})}
          onClick={()=>changeAdded(series=>series.filter(item=>item.id!==entry.choice.id))}/>}
      </li>)}</ul>
      {!single&&<p className="note">{t('Series share a quantity and units. This does not prove that their methods and conditions are comparable.')}</p>}
    <Crossplot key={view.revision} kept={kept} overlayColors={colors} input={input} table={comparison.table} decimal="." overlay={comparison.overlay} settingsTarget={settingsTarget}
      initialX={0} initialY={1} initialLogX={view.logX} initialLogY={view.logY} anchors={selection.anchors} selected={selection.selected} setSelected={selection.setSelected}
      rowCategories={selection.categoriesByRow} onTogglePoint={selection.toggleRow} onInspect={index=>onOrigins(origins(index))}
      axisSource={{id:panel,label,fields:comparison.schema.fields}}
      onSwapOverlay={()=>{setAxes({x:axes.y,y:axes.x,logX:axes.logY,logY:axes.logX});if(others)changeAdded(series=>series.map(item=>({...item,x:item.y,y:item.x})));}}
      onAxes={useAxisScales(axes,setAxes)} pairControls={()=><>{axisSelect('x','X axis',x)}{axisSelect('y','Y axis',y)}</>}
      exportSource={resolved.every(item=>item.source.local)?{source:JSON.stringify([...new Set(resolved.map(item=>item.source.local!.identity.source))]),revision:'original',
        fields:comparison.schema.fields.map(item=>item.ref),rowRefs:comparison.rowIds,origins}:undefined}/>
  </>;
}
/** Remembers the scales, so that one series continues with them when the others are removed. */
function useAxisScales(axes:AxisKeys,setAxes:(axes:AxisKeys)=>void){
  return ({logX,logY}:{logX:boolean;logY:boolean})=>{if(logX!==axes.logX||logY!==axes.logY)setAxes({...axes,logX,logY});};
}

type Column={quantity?:string;unit?:string};
/** Histogram of the rows in a panel, or of the rows selected among them. */
export function HistogramPanel({marks,kept,table,decimal,columns,fields,rowIds,repeated,...editor}:{
  kept:KeptSettings;/** Identities of the columns. */fields:readonly string[];table:Table;decimal:Decimal;columns:readonly Column[];rowIds:readonly string[];repeated?:(column:number)=>number;
}&Pick<ComponentProps<typeof HistogramEditor>,'settingsTarget'|'initialColumn'>&{/** Constants of a model, by column. */marks?:readonly ValueLine[]}){
  const {t,language}=useLanguage();
  const system=useContext(WorkspaceUnitsContext);
  const [linked,setLinked]=useKept(kept,'follow',false);
  const names=fields.map((ref,index)=>({ref,name:table.headers[index]}));
  const [missing]=useState(()=>missingFields(kept,['column','groupColumn'],names));
  const [column,setColumn]=useKept(kept,'column',editor.initialColumn??0,fieldCodec(names));
  const selected=useWorkspaceSelection(rowIds)?.selected??null;
  const shown=useMemo<Table>(()=>{
    const factors=columns.map(({quantity,unit})=>displayRule(system,quantity,unit));
    // A declared unit is always named, whether or not the values are converted.
    const headers=table.headers.map((name,index)=>{
      const unit=factors[index]?.unit??columns[index]?.unit;
      return unit?headerInUnit(name,columns[index].unit,unit):name;
    });
    if(factors.every(factor=>!factor))return {headers,rows:table.rows};
    return {headers,
      rows:table.rows.map(row=>row.map((raw,index)=>{
        const factor=factors[index],value=factor?numberCell(raw,decimal):null;
        return factor&&value!==null?String(Number((applyRule(value,factor.rule)).toPrecision(12))).replace('.',decimal):raw;
      }))};
  },[table,columns,system,decimal]);
  const scope=useMemo(()=>selectRows(shown,linked?selected:null),[shown,linked,selected]);
  const several=repeated?.(column)??0;
  return <>
    <div className="dock-controls">
      <label className="check"><input type="checkbox" checked={linked} onChange={event=>setLinked(event.target.checked)}/>{t('Follow selection')}</label>
      <span className="note" role="status" data-testid="histogram-scope">{t(linked&&selected?'Selected rows:':'All rows of this panel:')} {scope.rows.length}</span>
      {several>0&&<span className="note">{several} {countLabel(language,'repeatedSamples',several)}</span>}
    </div>
    <MissingFields names={missing}/>
    <HistogramEditor {...editor} lines={marks} kept={kept} fields={fields} initialColumn={column} table={scope} decimal={decimal} showStatistics onColumn={setColumn}/>
  </>;
}

/** Every scalar measurement of a published dataset by sample, for panels that need no pair. */
export function scientificColumns(source:Pick<AnalysisSource,'scientific'>){
  const scope=subsetScope(source);
  if(!scope||!source.scientific||!sourceGroups(source.scientific).length)return undefined;
  return scope;
}
