import {parseNumber} from '../../../../src/geolab/table_query.ts';
import type {Decimal} from '../../../../src/geolab/table_query.ts';
import type {Delimiter} from '../../../../src/geolab/table_import.ts';
import {logUnit} from '../../../../src/geolab/units/dictionary.ts';
import {headerInUnit} from './unitSystem.ts';

export type CsvFormat={delimiter:Delimiter;decimal:Decimal};
/** What a spreadsheet of this language opens without questions. */
export const defaultCsv=(language:string):CsvFormat=>language==='ru'?{delimiter:';',decimal:','}:{delimiter:',',decimal:'.'};
/** One mark cannot separate both fields and fractions, so the last choice wins. */
export function changeCsv(format:CsvFormat,change:Partial<CsvFormat>):CsvFormat{
  const next={...format,...change};
  return next.delimiter!==next.decimal?next:change.decimal?{...next,delimiter:';'}:{...next,decimal:'.'};
}
/** Excel reads UTF-8 only with this mark. Import skips it. */
export const csvStart='\uFEFF';
export const csvRow=(values:readonly string[],delimiter:string)=>values.map(value=>value.includes(delimiter)||/[\r\n"]/.test(value)?'"'+value.replaceAll('"','""')+'"':value).join(delimiter)+'\r\n';
/** Changes the decimal mark of a number. Other text stays as it is. */
export const csvCell=(text:string,from:Decimal,to:Decimal)=>from!==to&&parseNumber(text,from)!==null?text.replace(from,to):text;
/** The unit stands in the header, so the file explains itself and import recognizes it. The text of a log file stays when it means the same unit. */
export function csvHeader(name:string,unit?:string|null,quantity?:string){
  const written=/ \[([^[\]]*)\]$/.exec(name)?.[1];
  return !unit||quantity&&written!==undefined&&logUnit(quantity,written)===unit?name:headerInUnit(name,unit,unit);
}
/** Name of a file without marks that systems forbid and without the extension of the source. */
export const exportName=(name:string,extension:string)=>(name.replace(/\.(csv|tsv|xlsx|las)$/i,'').replace(/[\\/:*?"<>|\x00-\x1f]+/g,'_').replace(/^[. ]+|[. ]+$/g,'')||'geolab')+'.'+extension;
