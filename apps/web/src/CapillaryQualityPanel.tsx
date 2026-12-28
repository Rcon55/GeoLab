import {useState} from 'react';
import {auditCurves,capillaryInput,qualityChecks} from './capillaryQuality';
import type {QualityReport} from './capillaryQuality';
import type {QueryInput} from './scientificQuery';
import {useTranslation} from './i18n';

// The segment key keeps the experiment in the fourth place.
const relatedExperiment=(segment:string)=>String(JSON.parse(segment)[3]);

export default function CapillaryQuality({data,onComplete}:{
  data:QueryInput;
  onComplete?:(report:QualityReport)=>void;
}){
  const t=useTranslation();
  const [report,setReport]=useState<QualityReport|null>(null);
  const [page,setPage]=useState(0);
  const pageSize=20;

  function check(){
    const result=auditCurves(capillaryInput(data).results);
    setReport(result);
    setPage(0);
    onComplete?.(result);
  }

  return <div className="explorer-block" aria-label={t('Capillary quality check')}>
    <button type="button" onClick={check}>{t(report?'Run check again':'Run quality check')}</button>
    {report&&<>
      <dl className="db-detail" role="status" aria-label={t('Quality check results')}>
        <div><dt>{t('Checked steps')}</dt><dd>{report.checkedSteps}</dd></div>
        <div><dt>{t('Usable pairs')}</dt><dd>{report.usablePairs}</dd></div>
        <div><dt>{t('Errors')}</dt><dd>{report.errors}</dd></div>
        <div><dt>{t('Warnings')}</dt><dd>{report.warnings}</dd></div>
        <div><dt>{t('Monotonicity comparisons')}</dt><dd>{report.monotonicComparisons}</dd></div>
      </dl>
      {!report.monotonicComparisons&&<p className="note">{t('Monotonicity was not assessed. This check requires adjacent MICP drainage steps with an explicitly identified mercury phase and matching recorded conditions.')}</p>}
      {report.issues.length>0&&<details>
        <summary>{t('Quality issues')} ({report.issues.length})</summary>
        <div className="table-scroll" tabIndex={0}><table>
          <thead><tr>{['Severity','Check','Experiment','Step','Source cells'].map(column=><th key={column}>{t(column)}</th>)}</tr></thead>
          <tbody>{report.issues.slice(page*pageSize,(page+1)*pageSize).map((issue,index)=><tr key={page*pageSize+index}>
            <td>{t(issue.severity==='error'?'Error':'Warning')}</td>
            <td>{t(qualityChecks[issue.code])}{issue.related&&<> · {t('Second curve')}: {relatedExperiment(issue.related)} · {t('Shared steps')}: {issue.matched}</>}</td>
            <td>{issue.experiment||'—'}</td><td>{issue.step??'—'}</td>
            <td>{issue.sourceLocators.join(', ')||'—'}</td>
          </tr>)}</tbody>
        </table></div>
        {report.issues.length>pageSize&&<div className="explorer-controls">
          <button type="button" className="secondary" disabled={page===0} onClick={()=>setPage(page-1)}>{t('Previous page')}</button>
          <span>{page+1} / {Math.ceil(report.issues.length/pageSize)}</span>
          <button type="button" className="secondary" disabled={(page+1)*pageSize>=report.issues.length} onClick={()=>setPage(page+1)}>{t('Next page')}</button>
        </div>}
      </details>}
    </>}
  </div>;
}
