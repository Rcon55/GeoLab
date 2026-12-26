import {useTranslation} from "./i18n";
import {useMemo,useState} from 'react';
import type {TableSource,Filter} from './explorerData';
import {operators} from './explorerData';

type FilterSource=Pick<TableSource,'table'|'decimal'|'units'>&{manualCategories?:boolean;domains?:readonly (string|undefined)[]};

function FilterEditor({source,filter,update,remove}:{source:FilterSource;filter:Filter;update:(filter:Filter)=>void;remove:()=>void}){
 const t=useTranslation();
  const {column,operator}=filter;
  const [search,setSearch]=useState('');
  const options=useMemo(()=>operator==='category'?[...new Set(source.table.rows.map(row=>row[column]).filter(value=>value.trim()))].sort():[],[source.table,column,operator]);
  const visible=options.filter(value=>value.toLowerCase().includes(search.toLowerCase())).slice(0,200);
  const displayed=[...new Set([...visible,...filter.categories])];
  const set=(patch:Partial<Filter>)=>update({...filter,...patch});
  const numeric=operator==='gte'||operator==='lte'||operator==='range';
  return <div className="explorer-controls">
    <label>{t("Filter field")}<select value={column} onChange={e=>{setSearch('');set({column:Number(e.target.value),categories:[]});}}>
      {source.table.headers.map((header,index)=><option key={index} value={index}>{header}{source.units?.[index]?.unit?' ['+source.units[index].unit+']':''}</option>)}
    </select></label>
    <label>{t("Operator")}<select value={operator} onChange={e=>set({operator:e.target.value as Filter['operator']})}>
      {Object.entries(operators).map(([key,label])=><option key={key} value={key}>{t(label)}</option>)}
    </select></label>
    {numeric&&source.domains?.[column]&&<label>{t('Filter value domain')}<select value={filter.domain??'raw'} onChange={e=>set({domain:e.target.value as 'raw'|'normalized',value:'',upper:''})}><option value="raw">{t('Original units')}</option><option value="normalized">{t('Normalized values')} [{source.domains[column]}]</option></select></label>}
    {operator==='category'&&source.manualCategories&&<label>{t('Category values, one per line')}<textarea value={filter.categories.join('\n')} onChange={e=>set({categories:e.target.value.split('\n')})}/></label>}
    {operator==='category'&&!source.manualCategories&&<>
      {options.length>200&&<label>{t("Search category values")}<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>}
      <label>{t("Values (select one or more)")}<select multiple size={Math.min(5,Math.max(2,displayed.length))} value={filter.categories} onChange={e=>set({categories:Array.from(e.target.selectedOptions,o=>o.value)})}>
        {displayed.map(option=><option key={option} value={option}>{option}</option>)}
      </select></label>
    </>}
    {(numeric||operator==='exact'||operator==='contains')&&<label>{operator==='range'?t("Lower bound"):numeric?t("Number"):t("Text")}<input inputMode={numeric?'decimal':undefined} value={filter.value} onChange={e=>set({value:e.target.value})}/></label>}
    {operator==='range'&&<>
      <label>{t("Upper bound")}<input inputMode="decimal" value={filter.upper} onChange={e=>set({upper:e.target.value})}/></label>
      <label className="check"><input type="checkbox" checked={filter.lowerClosed} onChange={e=>set({lowerClosed:e.target.checked})}/>{t(" Include lower bound")}</label>
      <label className="check"><input type="checkbox" checked={filter.upperClosed} onChange={e=>set({upperClosed:e.target.checked})}/>{t(" Include upper bound")}</label>
    </>}
    <button type="button" className="secondary" onClick={remove}>{t("Remove filter")}</button>
  </div>;
}

export default function SelectionFilters({source,filters,update}:{source:FilterSource;filters:Filter[];update:(filters:Filter[])=>void}){
 const t=useTranslation();
  return <fieldset className="selection-filters"><legend>{t("Filters (all conditions must match)")}</legend>
    <p className="note">{t("Numeric conditions use source units and decimal separator “")}{source.decimal}{t("”.")}</p>
    {filters.map(filter=><FilterEditor key={filter.id} source={source} filter={filter}
      update={next=>update(filters.map(f=>f.id===next.id?next:f))}
      remove={()=>update(filters.filter(f=>f.id!==filter.id))}/>)}
    <button type="button" className="secondary" onClick={()=>update([...filters,{id:crypto.randomUUID(),column:0,operator:'filled',value:'',upper:'',categories:[],lowerClosed:true,upperClosed:false}])}>{t("Add filter")}</button>
  </fieldset>;
}
