import {useMemo,useRef,useState} from 'react';
import {fillMessage,useTranslation} from '../i18n';
import {useQuantities} from '../dictionary/quantities';
import type {Decimal,Table} from '../data';
import {exclusionLabels} from '../visualization/PairBrowser';
import type {Exclusion} from '../../../../src/geolab/crossplot_query';
import ReviewTable,{issueLabels} from './ReviewTable';
import {listIssues,missingUnits,previewChart,reviewColumns} from './draft';
import type {DraftUnits} from './draft';

/** Columns, problems and the expected chart of one draft revision. */
export default function ImportReview({table,decimal,units,update,registered,confirm}:{
  table:Table;decimal:Decimal;units:DraftUnits;update:(units:DraftUnits)=>void;
  registered:boolean;confirm:(destination:'registry'|'workspace')=>void;
}){
  const t=useTranslation();
  const region=useRef<HTMLDivElement>(null);
  const [target,setTarget]=useState<{row:number}|null>(null);
  const columns=useMemo(()=>reviewColumns(table,decimal,units),[table,decimal,units]);
  const issues=useMemo(()=>listIssues(table,decimal,units,columns),[table,decimal,units,columns]);
  const preview=useMemo(()=>previewChart(table,decimal,units),[table,decimal,units]);
  const total=columns.reduce((sum,column)=>sum+(column.measured?column.missing+column.nonnumeric+column.outside:0),0);
  const missing=missingUnits(units);
  const {nameOf}=useQuantities(),quantityName=(index:number)=>nameOf(units[index].quantity);
  const excluded=preview?(Object.keys(exclusionLabels) as Exclusion[]).filter(key=>preview.counts[key]):[];
  function focusUnit(index:number){
    const select=region.current?.querySelector<HTMLSelectElement>('[data-unit-column="'+index+'"]');
    select?.scrollIntoView({block:'nearest',inline:'center'});
    select?.focus();
  }
  return <>
    <ReviewTable table={table} decimal={decimal} units={units} columns={columns} update={update} target={target} region={region}/>
    {total>0&&<details className="import-issues"><summary>{t('Cells to check')}: {total}</summary><ul>
      {issues.map(({row,column,issue,value})=><li key={row+':'+column}><button type="button" className="secondary" onClick={()=>setTarget({row})}>
        {fillMessage(t('Row {row}'),{row:row+1})} · {table.headers[column]}
      </button> {value.trim()&&'“'+value+'” · '}{t(issueLabels[issue])}</li>)}
    </ul>{total>issues.length&&<p className="note">{fillMessage(t('Showing the first {count}.'),{count:issues.length})}</p>}
    <p className="note">{t('The source values stay unchanged. Rows without a number are left out of the chart.')}</p></details>}
    <div className="import-confirm">
      <div className="import-outcome" role="status">
        {missing.length>0?<>
          <strong>{t('Choose a unit or remove the quantity:')}</strong>{' '}
          {missing.map(index=><button key={index} type="button" className="secondary" onClick={()=>focusUnit(index)}>{table.headers[index]}</button>)}
        </>:preview?<>
          <strong>{fillMessage(t('Points on the chart: {count} of {total}'),{count:preview.counts.eligible,total:table.rows.length})}</strong>
          <span>{quantityName(preview.chart.x)} × {quantityName(preview.chart.y)}{preview.chart.logY&&' · '+t('log scale')}</span>
          {excluded.length>0&&<span>{t('Left out')}: {excluded.map(key=>t(exclusionLabels[key])+' — '+preview.counts[key]).join(', ')}</span>}
        </>:<><strong>{t('No chart axes yet')}</strong><span>{t('Set quantities for two columns, or choose the axes in the workspace.')}</span></>}
      </div>
      {registered&&<span className="note">{t('This preview is available in the session.')}</span>}
      <button type="button" className="secondary" disabled={registered||missing.length>0} onClick={()=>confirm('registry')}>{t('Add table only')}</button>
      <button type="button" disabled={missing.length>0} onClick={()=>confirm('workspace')}>{t('Confirm and build chart')}</button>
    </div>
  </>;
}
