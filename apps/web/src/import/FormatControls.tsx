import {Button,Callout} from '@blueprintjs/core';
import {fillMessage,useTranslation} from '../i18n';
import {Preview} from '../ExplorerCharts';
import {numberCell} from '../data';
import type {Decimal,Delimiter} from '../data';
import {encodings,decodeText,delimiters} from '../../../../src/geolab/table_import';
import type {Encoding,FormatChoice} from '../../../../src/geolab/table_import';
import type {SheetDraft,TextDraft} from './draft';

const encodingNames:Record<Encoding,string>={
  'utf-8':'UTF-8','windows-1251':'Windows-1251','windows-1252':'Windows-1252','utf-16le':'UTF-16 LE','utf-16be':'UTF-16 BE',
};
const delimiterNames:Record<Delimiter,string>={',':'Comma (,)',';':'Semicolon (;)','\t':'Tab'};
const decimalNames:Record<Decimal,string>={'.':'Dot (.)',',':'Comma (,)'};

export function TextFormat({draft,change}:{draft:TextDraft;change:(choice:FormatChoice)=>void}){
  const t=useTranslation();
  const {encoding,delimiter,decimal,assumed,dot,comma,table,needs}=draft.recognition;
  // An answer about the text itself makes the later answers obsolete.
  return <div className="import-format">
    <label>{t('Encoding')}<select value={encoding??''} onChange={event=>change({encoding:event.target.value as Encoding})}>
      {!encoding&&<option value="">{t('Choose')}</option>}
      {encodings.map(value=><option key={value} value={value}>{encodingNames[value]}</option>)}
    </select></label>
    <label>{t('Field separator')}<select value={delimiter??draft.choice.delimiter??''} onChange={event=>
      change({encoding:draft.choice.encoding,delimiter:event.target.value as Delimiter})}>
      {!delimiter&&!draft.choice.delimiter&&<option value="">{t('Choose')}</option>}
      {delimiters.map(value=><option key={value} value={value}>{t(delimiterNames[value])}</option>)}
    </select></label>
    <label>{t('Decimal separator')}<select value={decimal??''} disabled={!table} onChange={event=>
      change({...draft.choice,decimal:event.target.value as Decimal})}>
      {!decimal&&<option value="">{t('Choose')}</option>}
      {(['.',','] as const).map(value=><option key={value} value={value}>{t(decimalNames[value])}</option>)}
    </select></label>
    {assumed&&encoding&&<span className="import-assumed">{fillMessage(t('{encoding} is an assumption. Check that the text is readable.'),{encoding:encodingNames[encoding]})}</span>}
    {table&&!needs&&!draft.choice.decimal&&dot===null&&comma===null&&<span className="note">{t('No decimal fractions in the file.')}</span>}
  </div>;
}

const sampleText=(draft:TextDraft,encoding:Encoding)=>{
  try{return decodeText(draft.bytes.slice(0,400),encoding).text.split(/\r?\n/).slice(0,2).join(' ⏎ ').slice(0,120);}catch{return null;}
};

/** Shown while the file has more than one valid reading. */
export function FormatQuestion({draft,change}:{draft:TextDraft;change:(choice:FormatChoice)=>void}){
  const t=useTranslation();
  const {needs,readings,problem,dot,comma}=draft.recognition;
  if(needs==='encoding')return <Callout intent="warning" title={t('Choose the encoding in which the text is readable')}>
    <ul className="import-options">{encodings.map(encoding=>{
      const sample=sampleText(draft,encoding);
      return sample!==null&&<li key={encoding}><Button onClick={()=>change({encoding})}>{encodingNames[encoding]}</Button><code>{sample}</code></li>;
    })}</ul>
  </Callout>;
  if(needs==='delimiter')return <Callout intent="warning" title={t(problem?'Only one column was found. Check the field separator.':'The file can be split into columns in several ways. Choose the correct table.')}>
    <ul className="import-options">{(readings.length?readings.map(reading=>reading.delimiter):delimiters).map(delimiter=>{
      const table=readings.find(reading=>reading.delimiter===delimiter)?.table;
      return <li key={delimiter}><Button onClick={()=>change({encoding:draft.choice.encoding,delimiter})}>{t(delimiterNames[delimiter])}</Button>
        {table&&<Preview table={table} limit={3}/>}</li>;
    })}</ul>
  </Callout>;
  if(needs==='decimal')return <Callout intent="warning" title={t('Choose the decimal separator')}>
    <ul className="import-options">{(['.',','] as const).map(decimal=><li key={decimal}>
      <Button onClick={()=>change({...draft.choice,decimal})}>{t(decimalNames[decimal])}</Button>
      <span>{[dot,comma].filter(sample=>sample!==null).map(sample=>{
        const value=numberCell(sample,decimal);
        return value===null?fillMessage(t('“{value}” stays text'),{value:sample}):fillMessage(t('“{value}” is the number {number}'),{value:sample,number:value});
      }).join(' · ')}</span>
    </li>)}</ul>
  </Callout>;
  return null;
}

export function SheetFormat({draft,change}:{draft:SheetDraft;change:(sheet:number,headerRow:number)=>void}){
  const t=useTranslation();
  return <div className="import-format">
    <label>{t('Excel sheet')}<select value={draft.sheet} onChange={event=>change(Number(event.target.value),1)}>
      {draft.sheets.map((item,index)=><option key={index} value={index}>{item.sheet}</option>)}
    </select></label>
    <label>{t('Header row (1-based)')}<input type="number" min="1" max={Math.max(1,draft.sheets[draft.sheet].data.length-1)}
      value={draft.headerRow} onChange={event=>change(draft.sheet,Number(event.target.value))}/></label>
    <span className="note">{t('Native Excel numbers use a decimal dot; comma-decimal text remains text. Percent formatting is not a unit declaration.')}</span>
  </div>;
}
