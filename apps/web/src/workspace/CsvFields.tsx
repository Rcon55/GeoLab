import {useTranslation} from '../i18n';
import {delimiters} from '../../../../src/geolab/table_import';
import type {Delimiter} from '../../../../src/geolab/table_import';
import type {Decimal} from '../../../../src/geolab/table_query';
import {changeCsv} from './csvFormat';
import type {CsvFormat} from './csvFormat';

const delimiterNames:Record<Delimiter,string>={',':'Comma (,)',';':'Semicolon (;)','\t':'Tab'},decimalNames:Record<Decimal,string>={'.':'Dot (.)',',':'Comma (,)'};
export default function CsvFields({format,setFormat}:{format:CsvFormat;setFormat:(format:CsvFormat)=>void}){
  const t=useTranslation();
  return <>
    <label>{t('Field separator')}<select value={format.delimiter} onChange={event=>setFormat(changeCsv(format,{delimiter:event.target.value as Delimiter}))}>
      {delimiters.map(value=><option key={value} value={value}>{t(delimiterNames[value])}</option>)}</select></label>
    <label>{t('Decimal separator')}<select value={format.decimal} onChange={event=>setFormat(changeCsv(format,{decimal:event.target.value as Decimal}))}>
      {(['.',','] as const).map(value=><option key={value} value={value}>{t(decimalNames[value])}</option>)}</select></label>
  </>;
}
