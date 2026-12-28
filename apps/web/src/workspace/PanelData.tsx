import {createContext,useContext,useMemo,useState} from 'react';
import type {ComponentProps,Dispatch,ReactNode,SetStateAction} from 'react';
import {Button} from '@blueprintjs/core';
import {useLanguage,useTranslation,countLabel,fillMessage} from '../i18n';
import {quantities} from '../explorerData';
import {axisOptions,compareSeries,matchAxis} from '../comparison';
import type {AxisMatch,AxisOption,Comparison,ComparisonSeries} from '../comparison';
import {sourceGroups,subsetMembers,subsetScope} from '../subsets';
import type {AnalysisSource,Subset,SubsetFilter,SubsetMembers} from '../subsets';
import {MAX_GROUPS,selectRows} from '../visualization/model';
import Crossplot from '../visualization/Crossplot';
import HistogramEditor from '../visualization/HistogramEditor';
import {isPorosityPermeability} from '../visualization/firstChart';
import type {Decimal,Table} from '../data';
import {numberCell} from '../data';
import {useWorkspaceSelection} from './WorkspaceSelection';
import {localOrigins,observationOrigins} from './OriginDialog';
import type {OriginRecord} from './OriginDialog';
import {WorkspaceUnitsContext,displayFactor,headerInUnit} from './unitSystem';

/** Data of a panel. An empty subset means every row of the source. */
export type SeriesChoice={id:string;sourceId:string;subsetId:string;x?:string;y?:string};
export type AnalysisSession={subsets:Subset[];setSubsets:Dispatch<SetStateAction<Subset[]>>;sources:AnalysisSource[]};
type PanelData=AnalysisSession&{
  choices:Readonly<Record<string,SeriesChoice[]>>;
  choose:(panel:string,series:SeriesChoice[])=>void;
  /** Opens the editor with a new subset. The panel, if given, shows the subset once it is created. */
  editSubset:(sourceId:string,filters?:SubsetFilter[],panel?:string)=>void;
};
export const PanelDataContext=createContext<PanelData|null>(null);
/** Column of a chart, or the key of a measurement group, on each axis. */
export type AxisKeys={x:string;y:string;logX:boolean;logY:boolean};

export function usePanelChoices(panel:string,sourceId:string):SeriesChoice[]{
  const data=useContext(PanelDataContext);
  const stored=data?.choices[panel];
  const sources=data?.sources,subsets=data?.subsets;
  return useMemo(()=>{
    const known=(stored??[]).filter(item=>(item.sourceId===sourceId||sources?.some(source=>source.id===item.sourceId))&&
      (!item.subsetId||subsets?.some(subset=>subset.id===item.subsetId)));
    // The first series always belongs to the dataset of the panel.
    return known[0]?.sourceId===sourceId?known:[{id:'base',sourceId,subsetId:''},...known];
  },[stored,sources,subsets,sourceId]);
}

export function readMembers(source:Pick<AnalysisSource,'local'|'scientific'>|undefined,subset:Subset|undefined):{members?:SubsetMembers;error?:string}{
  const scope=source&&subset&&subsetScope(source);
  if(!scope)return {};
  try{return {members:subsetMembers(scope,subset.filters)};}
  catch(error){return {error:error instanceof Error?error.message:String(error)};}
}

/** Chooses all rows or one subset, and adds further series where the panel can compare them. */
export function DataControls({panel,sourceId,choices,members,addable=false,children}:{
  panel:string;sourceId:string;choices:SeriesChoice[];members?:SubsetMembers;addable?:boolean;children?:ReactNode;
}){
  const {t,language}=useLanguage();
  const data=useContext(PanelDataContext);
  if(!data)return null;
  const base=choices[0];
  const used=new Set(choices.map(item=>JSON.stringify([item.sourceId,item.subsetId])));
  const own=data.subsets.filter(subset=>subset.sourceId===sourceId);
  const candidates=data.sources.map(source=>({source,items:[
    {subsetId:'',name:t('All rows')},...data.subsets.filter(subset=>subset.sourceId===source.id).map(subset=>({subsetId:subset.id,name:subset.name})),
  ].filter(item=>!used.has(JSON.stringify([source.id,item.subsetId])))})).filter(entry=>entry.items.length)
    .sort((a,b)=>Number(b.source.id===sourceId)-Number(a.source.id===sourceId));
  return <div className="panel-data" role="group" aria-label={t('Chart data')}>
    <div className="dock-controls">
      <label>{t('Data')}<select aria-label={t('Data')} value={base.subsetId} onChange={event=>{
        if(event.target.value==='new')data.editSubset(sourceId,undefined,panel);
        else data.choose(panel,[{...base,subsetId:event.target.value},...choices.slice(1)]);
      }}>
        <option value="">{t('All rows')}</option>
        {own.map(subset=><option key={subset.id} value={subset.id}>{subset.name}</option>)}
        <option value="new">{t('New subset…')}</option>
      </select></label>
      {members&&<span className="note" role="status">{fillMessage(t('{matched} of {total}'),{matched:members.matched,total:members.total})} {countLabel(language,'records',members.total)}</span>}
      {addable&&candidates.length>0&&<label>{t('Compare')}<select aria-label={t('Add series')} value="" disabled={choices.length>=MAX_GROUPS} onChange={event=>{
        const [source,subsetId]=JSON.parse(event.target.value) as [string,string];
        data.choose(panel,[...choices,{id:crypto.randomUUID(),sourceId:source,subsetId}]);
      }}>
        <option value="">{choices.length>=MAX_GROUPS?t('Series limit reached'):t('Add series…')}</option>
        {candidates.map(({source,items})=><optgroup key={source.id} label={source.name}>
          {items.map(item=><option key={item.subsetId} value={JSON.stringify([source.id,item.subsetId])}>{item.name}</option>)}
        </optgroup>)}
      </select></label>}
    </div>
    {children}
  </div>;
}

type Resolved={choice:SeriesChoice;name:string;source:AnalysisSource;x:AxisMatch;y:AxisMatch;members?:SubsetMembers;error?:string};
/** One crossplot of several subsets or datasets. */
export function ComparisonPanel({panel,label,settingsTarget,source,choices,axes,setAxes,onOrigins}:{
  panel:string;label:string;settingsTarget:HTMLElement;source:AnalysisSource;choices:SeriesChoice[];
  axes:AxisKeys;setAxes:(axes:AxisKeys)=>void;onOrigins:(records:OriginRecord[])=>void;
}){
  const t=useTranslation();
  const data=useContext(PanelDataContext)!;
  const {sources,subsets,choose}=data;
  const options=useMemo(()=>axisOptions(source),[source]);
  const x=options.find(option=>option.key===axes.x)??options[0],y=options.find(option=>option.key===axes.y)??options[1]??options[0];
  // A new measurement starts a new view. Swapping the axes keeps the current one.
  const [view,setView]=useState({revision:0,logX:axes.logX,logY:axes.logY});
  const single=choices.every(item=>item.sourceId===source.id);
  const resolved=useMemo<Resolved[]>(()=>choices.map(choice=>{
    const own=choice.sourceId===source.id,from=own?source:sources.find(item=>item.id===choice.sourceId)!;
    const subset=subsets.find(item=>item.id===choice.subsetId);
    const fields=own?[]:axisOptions(from);
    return {choice,source:from,name:subset?.name||(single?t('All rows'):from.name),...readMembers(from,subset),
      x:own?{option:x}:matchAxis(x,fields,choice.x),y:own?{option:y}:matchAxis(y,fields,choice.y)};
  }),[choices,source,sources,subsets,x,y,single,t]);
  const comparison=useMemo<Comparison>(()=>{
    const series=resolved.flatMap<ComparisonSeries>(({choice,name,source,x,y,members,error})=>'option' in x&&'option' in y&&!error?
      [{id:choice.id,name,source,members:members?.ids,x:x.option,y:y.option}]:[]);
    const axisName=(option:AxisOption)=>{
      const quantity=quantities.find(item=>item.key===option.quantity);
      return !quantity||single&&!option.group?option.name:t(quantity.label);
    };
    return compareSeries(series,{x,y},axisName);
  },[resolved,x,y,single,t]);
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
    setAxes({...next,logX:false,logY});
    setView(previous=>({revision:previous.revision+1,logX:false,logY}));
    // Field choices of other sources were made for the previous quantity.
    choose(panel,choices.map(({x,y,...item})=>swap?item:role==='x'?{...item,y}:{...item,x}));
  };
  const update=(id:string,patch:Partial<SeriesChoice>)=>choose(panel,choices.map(item=>item.id===id?{...item,...patch}:item));
  const axisSelect=(role:'x'|'y',name:string,value:AxisOption)=><label>{t(name)}<select value={value.key} title={value.label} onChange={event=>setAxis(role,event.target.value)}>
    {options.map(option=><option key={option.key} value={option.key}>{option.label}</option>)}</select></label>;
  const field=(entry:Resolved,role:'x'|'y')=>{
    const match=entry[role],primary=role==='x'?x:y;
    if('option' in match&&entry.choice.sourceId===source.id)return null;
    const candidates='option' in match?axisOptions(entry.source).filter(option=>option.quantity===match.option.quantity):match.options;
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
    <DataControls panel={panel} sourceId={source.id} choices={choices} members={resolved[0].members} addable>
      <ul className="panel-series" aria-label={t('Compared series')}>{resolved.map(entry=><li key={entry.choice.id}>
        <strong>{entry.name}</strong>{!(single||entry.name===entry.source.name)&&<span className="note">{entry.source.name}</span>}
        {entry.error?<span role="alert">{t(entry.error)}</span>:<>
          {field(entry,'x')}{field(entry,'y')}
          <span className="note">{t('points:')} {comparison.points.get(entry.choice.id)??0}</span></>}
        {entry.choice!==choices[0]&&<Button small minimal icon="cross" aria-label={fillMessage(t('Remove series {name}'),{name:entry.name})}
          onClick={()=>choose(panel,choices.filter(item=>item.id!==entry.choice.id))}/>}
      </li>)}</ul>
      {!single&&<p className="note">{t('Series share a quantity and units. This does not prove that their methods and conditions are comparable.')}</p>}
    </DataControls>
    <Crossplot key={view.revision} input={input} table={comparison.table} decimal="." overlay={comparison.overlay} settingsTarget={settingsTarget}
      initialX={0} initialY={1} initialLogX={view.logX} initialLogY={view.logY} anchors={selection.anchors} selected={selection.selected} setSelected={selection.setSelected}
      rowCategories={selection.categoriesByRow} onTogglePoint={selection.toggleRow} onInspect={index=>onOrigins(origins(index))}
      axisSource={{id:panel,label,fields:comparison.schema.fields}}
      onSwapOverlay={()=>{setAxes({x:axes.y,y:axes.x,logX:axes.logY,logY:axes.logX});choose(panel,choices.map(item=>({...item,x:item.y,y:item.x})));}}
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
export function HistogramPanel({table,decimal,columns,rowIds,repeated,...editor}:{
  table:Table;decimal:Decimal;columns:readonly Column[];rowIds:readonly string[];repeated?:(column:number)=>number;
}&Pick<ComponentProps<typeof HistogramEditor>,'settingsTarget'|'initialColumn'>){
  const {t,language}=useLanguage();
  const system=useContext(WorkspaceUnitsContext);
  const [linked,setLinked]=useState(false);
  const [column,setColumn]=useState(editor.initialColumn??0);
  const selected=useWorkspaceSelection(rowIds)?.selected??null;
  const shown=useMemo<Table>(()=>{
    const factors=columns.map(({quantity,unit})=>displayFactor(system,quantity,unit));
    // A declared unit is always named, whether or not the values are converted.
    const headers=table.headers.map((name,index)=>{
      const unit=factors[index]?.unit??columns[index]?.unit;
      return unit?headerInUnit(name,columns[index].unit,unit):name;
    });
    if(factors.every(factor=>!factor))return {headers,rows:table.rows};
    return {headers,
      rows:table.rows.map(row=>row.map((raw,index)=>{
        const factor=factors[index],value=factor?numberCell(raw,decimal):null;
        return factor&&value!==null?String(Number((value*factor.factor).toPrecision(12))).replace('.',decimal):raw;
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
    <HistogramEditor {...editor} table={scope} decimal={decimal} showStatistics onColumn={setColumn}/>
  </>;
}

/** Every scalar measurement of a published dataset by sample, for panels that need no pair. */
export function scientificColumns(source:Pick<AnalysisSource,'scientific'>){
  const scope=subsetScope(source);
  if(!scope||!source.scientific||!sourceGroups(source.scientific).length)return undefined;
  return scope;
}
