import {createContext,useContext,useMemo,useRef} from 'react';
import {useTranslation} from '../i18n';
import {checkedRows} from '../subsets';
import type {AnalysisSource,CheckedRows} from '../subsets';
import {chartName,findChart,isModel,readModelSource} from '../workspace/screens';
import type {DataSession} from '../workspace/dataSession';
import {localOrigins} from '../workspace/OriginDialog';
import type {SessionTables} from '../workspace/sessionTables';
import type {PanelSource} from '../workspace/DockWorkspace';
import {viewOf} from '../workspace/viewSets';
import {defaultSettings,prepareModel,readRows} from './leverettModel';
import type {LeverettSettings,ModelResult,ModelRows,ModelSource,Prepared} from './leverettModel';
import {modelTable} from './modelTables';
import type {ModelPart} from './modelTables';

export type ModelState={data?:ModelSource;settings:LeverettSettings;prepared:Prepared;checked?:CheckedRows;/** Last complete calculation. */stored?:ModelResult;/** The data or the settings have changed after it. */outdated:boolean};
export type Models={/** Tables and published datasets that a model can read. */sources:readonly AnalysisSource[];dataOf:(sourceId:string)=>ModelSource|undefined;stateOf:(id:string)=>ModelState|undefined;sourceOf:(id:string)=>PanelSource|undefined};
export const ModelsContext=createContext<Models|null>(null);
export const useModelContext=()=>useContext(ModelsContext)!;

/** Models read the same tables as charts, and their results are sources of other charts. */
export function useModels(session:DataSession,tables:SessionTables):Models{
  const t=useTranslation();
  const {charts,subsets,views,results}=session,{analysisSources,activeRelation}=tables;
  // An input is built again only when something it is made of has changed.
  const cache=useRef(new Map<string,{parts:unknown[];state:ModelState}>());
  // Reading a large release takes longer than typing a number, so rows are kept while only conditions change.
  const read=useRef(new Map<string,{parts:unknown[];rows:ModelRows;checked?:CheckedRows}>());
  return useMemo(()=>{
    const drawn=new Map<string,PanelSource|undefined>();
    function dataOf(sourceId:string):ModelSource|undefined{
      const source=analysisSources.find(item=>item.id===sourceId),linked=activeRelation&&[activeRelation.leftId,activeRelation.rightId];
      const table=linked?.includes(sourceId)?analysisSources.find(item=>item.id===linked.find(id=>id!==sourceId))?.local:undefined;
      return source&&{source,...table&&{related:{table,relation:activeRelation!}}};
    }
    function stateOf(id:string):ModelState|undefined{
      const chart=findChart(charts,id);
      if(!chart||!isModel(chart))return undefined;
      const data=dataOf(chart.sourceId),source=data?.source;
      const view=viewOf(views,{screen:chart.screen??'',panel:id});
      const chosen=subsets.filter(subset=>subset.sourceId===chart.sourceId&&view.subsets.includes(subset.id));
      const parts=[chart.model,source?.local,source?.scientific,data?.related?.table,data?.related&&activeRelation,results.get(id),...chosen.map(subset=>subset.filters)];
      const known=cache.current.get(id);
      if(known&&known.parts.length===parts.length&&known.parts.every((part,index)=>part===parts[index]))return known.state;
      const settings=chart.model??defaultSettings;
      const inputs=[settings.roles,...parts.slice(1,5),...chosen.map(subset=>subset.filters)];
      let kept=read.current.get(id);
      if(!kept||kept.parts.length!==inputs.length||kept.parts.some((part,index)=>part!==inputs[index])){
        const checked=checkedRows(source,chosen);
        kept={parts:inputs,checked,rows:data?readRows(data,settings,checked?.ids):{steps:{sample:[],pressure:[],saturation:[],porosity:[],permeability:[],branch:[]},refs:[],branches:[]}};
        read.current.set(id,kept);
      }
      const {checked,rows}=kept,prepared=prepareModel(data,settings,checked?.ids,()=>rows);
      // A copy of a model, or a model that is as it was before, needs no new calculation.
      const own=results.get(id),same=own?.fingerprint===prepared.fingerprint?own:prepared.fingerprint&&[...results.values()].find(item=>item.fingerprint===prepared.fingerprint);
      const stored=same||own,state={data,settings,prepared,checked,stored,outdated:!!stored&&stored.fingerprint!==prepared.fingerprint};
      cache.current.set(id,{parts,state});
      return state;
    }
    function sourceOf(id:string):PanelSource|undefined{
      const found=readModelSource(id);
      if(!found)return tables.sourceOf(id);
      if(drawn.has(id))return drawn.get(id);
      const model=findChart(charts,found.model),state=stateOf(found.model);
      let source:PanelSource|undefined;
      if(model&&state){
        const {stored,data,settings}=state,name=chartName(model,t);
        const made=stored&&modelTable(model.id,name,found.part as ModelPart,stored,t),table=made?.table,base=data?.source.local;
        source={id,name,table:table?.table??null,decimal:'.',rowIds:table?.identity.rows??[],local:table,
          model:{id:model.id,outdated:state.outdated,lines:made?.lines??[],
            describe:stored&&{model:'leverett',formulas:stored.result.version,conditions:settings,forms:stored.result.forms.map(({form,parameters,flags})=>({form,parameters,flags})),outdated:state.outdated},
            // Calculated values lead to the measurements they were made from.
            ...base&&{origins:row=>{
              const at=base.identity.rows.indexOf(table!.identity.rows[row]),original=data.source.original??base;
              const columns=['pressure','saturation','porosity','permeability'].map(role=>base.identity.fields.indexOf(settings.roles[role as keyof LeverettSettings['roles']])).filter(column=>column>=0);
              return localOrigins(original,at,columns);
            }}}};
      }
      drawn.set(id,source);
      return source;
    }
    return {sources:analysisSources,dataOf,stateOf,sourceOf};
  },[charts,subsets,views,results,analysisSources,activeRelation,tables.sourceOf,t]);
}
