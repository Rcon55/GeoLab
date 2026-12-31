import {fieldRef,localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import {projectV2} from '../../../../src/geolab/project_io/session.ts';
import {numberCell} from '../data.ts';
import {sourceIdentity} from '../explorerData.ts';
import type {TableSource} from '../explorerData.ts';
import type {PublicSource} from '../publicData.ts';
import {propertyQuantity} from '../subsets.ts';
import {isPorosityPermeability} from '../visualization/firstChart.ts';
import {emptyLayout} from '../workspace/layout.ts';
import {createChart,createScreen,noCharts,noScreens} from '../workspace/screens.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import type {LocalProjectSource,PanelSettings,ProjectWorkspace} from './contract.ts';
import {pairsBySample} from './scalarPairs.ts';
import type {ScalarPairs} from './scalarPairs.ts';
import {emptySession} from './snapshot.ts';
import type {SessionSnapshot,StoredTable} from './snapshot.ts';

/** Why a version 1 project stays in the previous window. The text is shown to the user. */
export class KeepsPreviousWindow extends Error {}
const stay=(reason:string):never=>{throw new KeepsPreviousWindow(reason);};

/** Notes of a table can be long, and screens hold every cell in memory. */
const maxCellChars=32*1024*1024;
const known=(value:string)=>value.trim()?numberCell(value,'.'):undefined;

/** Refuses what screens cannot show in the same way. It needs no rows, so a large file is not read. */
export function checkLocal(source:LocalProjectSource,workspace:ProjectWorkspace,size:{rows:number;chars:number}){
  if(size.rows>projectV2.maxRows||size.chars>maxCellChars)stay('The table is larger than screens can hold.');
  if(source.observations||source.observationMapping)stay('The table describes experiments and their series.');
  if(source.columns.some(column=>column.reportedUnit&&!column.mapping))stay('A field has a unit and no quantity.');
  for(const {kind,settings:{min,max,field}} of workspace.panels){
    if(kind==='crossplot'||!min.trim()&&!max.trim())continue;
    const [lower,upper]=[known(min),known(max)];
    if(kind!=='table')stay('A histogram has limits of values.');
    if(!source.columns[field].mapping||lower===null||upper===null||lower!==undefined&&upper!==undefined&&lower>upper)stay('A filter of a table cannot be applied.');
  }
}

type Panels={dataset:string;workspace:ProjectWorkspace;settings:(kind:ProjectWorkspace['panels'][number]['kind'],settings:PanelSettings)=>[string,unknown][]};
/** Every panel becomes a chart, and their tabs keep the order on one screen. */
function onScreen({dataset,workspace,settings}:Panels):Pick<SessionSnapshot,'charts'|'screens'|'memory'|'active'>{
  const id='screen-'+crypto.randomUUID();
  let charts=noCharts;
  const tabs=new Map<string,string>();
  for(const panel of workspace.panels){
    const chart='chart-'+crypto.randomUUID(),kept:KeptSettings=new Map(settings(panel.kind,panel.settings));
    charts=createChart(charts,{id:chart,kind:panel.kind,sourceId:dataset,screen:id,settings:kept});
    tabs.set(panel.id,chart);
  }
  const active=workspace.active===null?undefined:tabs.get(workspace.active);
  return {charts,active:id,memory:new Map([[id,{height:workspace.height,axisLinks:new Map()}]]),
    screens:createScreen(noScreens,{id,dataset,layout:tabs.size?{tree:{tabs:[...tabs.values()],active},active}:emptyLayout})};
}

/** Row numbers, units, axes, filters and the order of tabs stay as they were. */
export function convertLocal(source:LocalProjectSource,workspace:ProjectWorkspace,{ordinals,rows}:StoredTable):SessionSnapshot{
  checkLocal(source,workspace,{rows:rows.length,chars:0});
  const {id,name,decimal,columns}=source,table={headers:columns.map(column=>column.name),rows},origin=localSourceRef(id);
  const units=Object.fromEntries(columns.flatMap(({mapping},index)=>mapping?[[index,{quantity:mapping.quantity,unit:mapping.inputUnit}]]:[]));
  const dataset:TableSource={id,name,table,decimal,units,identity:{...sourceIdentity(id,{...table,rows:[]}),ordinals,rows:ordinals.map(ordinal=>rowRef(origin,ordinal))}};
  const field=(index:number)=>({field:fieldRef(origin,index),name:columns[index].name});
  return {...emptySession,datasets:[dataset],...onScreen({dataset:id,workspace,settings:(kind,settings)=>{
    if(kind==='histogram')return [['column',field(settings.field)],['bins',settings.bins]];
    if(kind==='table'){
      const filters=([['gte',settings.min],['lte',settings.max]] as const).filter(([,value])=>value.trim()).map(([operator,value])=>
        ({...field(settings.field),id:crypto.randomUUID(),operator,value:String(known(value)),upper:'',categories:[],lowerClosed:true,upperClosed:true,domain:'normalized'}));
      return filters.length?[['filters',filters]]:[];
    }
    const x=columns[settings.x].mapping,y=columns[settings.y].mapping;
    if(!x||!y)return [];
    return [['axes',{x:field(settings.x).field,y:field(settings.y).field,logX:false,logY:isPorosityPermeability(x.quantity,y.quantity)}],
      ['axisNames',[field(settings.x),field(settings.y)]],['xUnit',x.analysisUnit],['yUnit',y.analysisUnit]];
  }})};
}

/** A release opens on screens when every panel is a crossplot of two measurement groups. */
export function convertRelease(release:PublicSource,workspace:ProjectWorkspace,pairs:ScalarPairs,columns:LocalProjectSource['columns']):SessionSnapshot{
  return {...emptySession,publicDatasets:[release],...onScreen({dataset:release.id,workspace,settings:(kind,settings)=>{
    if(kind!=='crossplot')stay('A table, histogram or curve plot shows separate measurements of a published dataset.');
    const chosen=pairs.resolve(settings),x=pairs.group(chosen.xSeries),y=pairs.group(chosen.ySeries);
    if(!pairsBySample(chosen)||!x||!y||[settings.xSeries,settings.ySeries].some(series=>series&&!pairs.group(series)))return stay('A crossplot pairs measurements that screens cannot find.');
    const unit=(axis:'xUnit'|'yUnit',property:string,field:number):[string,unknown][]=>{
      const mapping=columns[field].mapping;
      return mapping&&propertyQuantity(property)===mapping.quantity?[[axis,mapping.analysisUnit]]:[];
    };
    return [['pair',{x:x.key,y:y.key}],['axes',{x:x.key,y:y.key,logX:false,logY:y.property.includes('permeability')}],
      ['axisNames',[{field:x.key,name:x.label},{field:y.key,name:y.label}]],...unit('xUnit',x.property,x.field),...unit('yUnit',y.property,y.field)];
  }})};
}
