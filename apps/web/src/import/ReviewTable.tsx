import {useEffect,useMemo,useRef,useState} from 'react';
import type {RefObject} from 'react';
import {fillMessage,useTranslation} from '../i18n';
import {unitEntries} from '../../../../src/geolab/units/dictionary.ts';
import {suggestColumn} from '../dictionary/set';
import {useActiveSet,useDictionary,useQuantities} from '../dictionary/quantities';
import {canRemember} from '../dictionary/store';
import type {Decimal,Table} from '../data';
import {cellIssue} from './draft';
import type {CellIssue,ColumnReview,DraftUnits} from './draft';

const pageSize=50;
const format=(value:number)=>Number(value.toPrecision(6)).toString();
export const issueLabels:Record<CellIssue,string>={empty:'empty',text:'not a number',outside:'outside the range'};

export default function ReviewTable({table,decimal,units,columns,update,target,region}:{
  table:Table;decimal:Decimal;units:DraftUnits;columns:ColumnReview[];update:(units:DraftUnits)=>void;
  /** A row requested from the issue list. A new object asks again for the same row. */
  target:{row:number}|null;region:RefObject<HTMLDivElement|null>;
}){
  const t=useTranslation(),{nameOf,choices}=useQuantities(),set=useActiveSet()?.set,ready=canRemember(useDictionary());
  const suggestions=useMemo(()=>table.headers.map(header=>suggestColumn(set,header)),[table,set]);
  const [offset,setOffset]=useState(0);
  const targetRow=useRef<HTMLTableRowElement>(null);
  useEffect(()=>{if(target)setOffset(Math.floor(target.row/pageSize)*pageSize);},[target]);
  useEffect(()=>{targetRow.current?.scrollIntoView({block:'center',inline:'nearest'});},[target,offset]);
  const rows=table.rows.slice(offset,offset+pageSize);
  function choose(index:number,quantity:string){
    const next={...units};
    if(quantity)next[index]={quantity,unit:'',origin:'user'};
    else delete next[index];
    update(next);
  }
  return <>
    <div className="import-review" ref={region} tabIndex={0} role="region" aria-label={t('Imported columns')}>
      <table><thead><tr><th scope="col" className="import-row-number">{t('Row')}</th>{table.headers.map((header,index)=>{
        const mapping=units[index],column=columns[index];
        const suggestion=suggestions[index];
        return <th scope="col" key={index}><div className="import-column">
          <strong title={header}>{header}</strong>
          <select aria-label={header+t(' quantity')} value={mapping?.quantity??''} onChange={event=>choose(index,event.target.value)}>
            <option value="">{t('No quantity')}</option>
            {choices.map(({id,label})=><option key={id} value={id}>{label}</option>)}
          </select>
          {mapping?<select aria-label={header+t(' source unit')} data-unit-column={index} aria-invalid={!mapping.unit} value={mapping.unit}
            onChange={event=>update({...units,[index]:{...mapping,unit:event.target.value,origin:'user'}})}>
            <option value="">{t('Choose unit')}</option>
            {unitEntries(mapping.quantity).map(([unit])=><option key={unit} value={unit}>{unit}</option>)}
          </select>:<span className="import-no-unit">{t('no unit')}</span>}
          <small className="import-origin">{mapping&&t(!mapping.unit?'unit is needed':mapping.origin==='header'?'from the header':mapping.origin==='set'?'from the set':'set by you')}</small>
          {!mapping&&suggestion?.several&&<small>{t('Several')}: {suggestion.several.map(nameOf).join(', ')}</small>}
          {mapping?.origin==='user'&&mapping.quantity!==suggestion?.quantity&&<label className="import-remember"><input type="checkbox" checked={!!mapping.remember} disabled={!ready}
            aria-label={fillMessage(t('Remember {name}'),{name:header})} onChange={event=>update({...units,[index]:{...mapping,remember:event.target.checked}})}/>{t('remember')}</label>}
          <small>{[
            column.min!==null&&column.max!==null&&(column.min===column.max?format(column.min):format(column.min)+' … '+format(column.max)),
            column.measured&&column.missing>0&&t('empty')+': '+column.missing,
            column.measured&&column.nonnumeric>0&&t('not a number')+': '+column.nonnumeric,
            !column.measured&&t('text'),
          ].filter(Boolean).join(' · ')}</small>
          {column.outside>0&&<small role="note" className="import-warning">{fillMessage(t('Outside the physical range: {count}. Check the unit.'),{count:column.outside})}</small>}
        </div></th>;
      })}</tr></thead>
      <tbody>{rows.map((cells,position)=>{
        const row=offset+position,current=target?.row===row;
        return <tr key={row} ref={current?targetRow:undefined} className={current?'import-target':undefined}>
          <th scope="row" className="import-row-number">{row+1}</th>
          {cells.map((raw,index)=>{
            const issue=columns[index].measured?cellIssue(raw,decimal,units,index):null;
            return <td key={index} className={columns[index].measured?'import-number':undefined}>
              {raw}{issue?<span className="import-mark">{t(issueLabels[issue])}</span>:raw?null:'—'}
            </td>;
          })}
        </tr>;
      })}</tbody></table>
    </div>
    {table.rows.length>pageSize&&<div className="dock-controls import-pages">
      <button type="button" className="secondary" disabled={!offset} onClick={()=>setOffset(offset-pageSize)}>{t('Previous page')}</button>
      <span>{offset+1}–{offset+rows.length} / {table.rows.length}</span>
      <button type="button" className="secondary" disabled={offset+pageSize>=table.rows.length} onClick={()=>setOffset(offset+pageSize)}>{t('Next page')}</button>
    </div>}
  </>;
}
