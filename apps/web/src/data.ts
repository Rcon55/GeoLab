import {parseNumber as numberCell} from '../../../src/geolab/table_query.ts';
import type {Decimal} from '../../../src/geolab/table_query.ts';
import {parseDelimited} from '../../../src/geolab/table_import.ts';
import type {Delimiter,Table} from '../../../src/geolab/table_import.ts';
import {unitCodes,unitFactor} from '../../../src/geolab/units/dictionary.ts';

export const MAX_BYTES = 5 * 1024 * 1024;
export type {Delimiter,Table} from '../../../src/geolab/table_import.ts';
export type {Decimal} from '../../../src/geolab/table_query.ts';
export const parseCsv = (input: string, delimiter: Delimiter): Table => parseDelimited(input, delimiter);

export {parseNumber as numberCell} from '../../../src/geolab/table_query.ts';

export function summarize(table: Table, decimal: Decimal) {
  return table.headers.map((name, i) => {
    let missing = 0, numeric = 0, nonnumeric = 0, min = Infinity, max = -Infinity, mean = 0;
    for (const row of table.rows) {
      const raw = row[i];
      if (!raw.trim()) { missing++; continue; }
      const n = numberCell(raw, decimal);
      if (n === null) { nonnumeric++; continue; }
      numeric++; min = Math.min(min,n); max = Math.max(max,n);
      mean = mean * ((numeric - 1) / numeric) + n / numeric;
    }
    return {name, missing, numeric, nonnumeric, min: numeric ? min : null, max: numeric ? max : null, mean: numeric && Number.isFinite(mean) ? mean : null};
  });
}

export function pairs(table: Table, x: number, y: number, decimal: Decimal, logY: boolean) {
  const result: [number, number][] = [];
  for (const row of table.rows) {
    const a = numberCell(row[x] ?? '', decimal), b = numberCell(row[y] ?? '', decimal);
    if (a === null || b === null || (logY && b <= 0)) continue;
    result.push([a,logY ? Math.log10(b) : b]);
  }
  return result;
}

const unitEntries=(quantity:string):[string,number][]=>unitCodes(quantity).map(unit=>[unit,unitFactor(quantity,unit)!]);
export const fields = [
  {key:'porosity_fraction', label:'Porosity', units:unitEntries('porosity_fraction'), min:0,max:1},
  {key:'absolute_permeability_m2', label:'Absolute permeability', units:unitEntries('absolute_permeability_m2'), min:0,max:Infinity},
  {key:'capillary_pressure_pa', label:'Capillary pressure (nonwetting − wetting)', units:unitEntries('capillary_pressure_pa').filter(([unit])=>['Pa','kPa','MPa','bar'].includes(unit)), min:-Infinity,max:Infinity},
  {key:'water_saturation_fraction', label:'Water saturation (not mercury saturation)', units:unitEntries('water_saturation_fraction'), min:0,max:1},
  {key:'resistivity_ohm_m', label:'Electrical resistivity', units:unitEntries('resistivity_ohm_m'), min:0,max:Infinity},
] as const;
export type Mapping = {key: string; column: number; unit: string};

export function prepareNumericSubset(table: Table, mappings: Mapping[], sampleColumn: number | null, decimal: Decimal): Table {
  if (!mappings.length) throw new Error('Select at least one measurement.');
  const cols = mappings.map(m => m.column);
  const validColumn = (i: number) => Number.isInteger(i) && i >= 0 && i < table.headers.length;
  if (!cols.every(validColumn) || new Set(cols).size !== cols.length || new Set(mappings.map(m=>m.key)).size !== mappings.length) throw new Error('Map each source column and target field at most once.');
  if (sampleColumn !== null && (!validColumn(sampleColumn) || cols.includes(sampleColumn))) throw new Error('Sample ID must be a separate column.');
  const definitions = mappings.map(m => {
    const field = fields.find(f=>f.key===m.key);
    const unit = field?.units.find(u=>u[0]===m.unit);
    if (!field || !unit) throw new Error('Unknown field or unit.');
    return {field, factor:unit[1], column:m.column};
  });
  const ids = new Map<string,string>();
  let count = 0;
  const rows = table.rows.map((row,i) => {
    const out: string[] = [];
    if (sampleColumn !== null) {
      const original = row[sampleColumn].trim();
      if (!original) throw new Error('Missing sample ID in data record ' + (i+1));
      if (!ids.has(original)) ids.set(original,'sample-' + (ids.size+1));
      out.push(ids.get(original)!);
    }
    for (const d of definitions) {
      const raw = row[d.column];
      if (!raw.trim()) {out.push(''); continue;}
      const n = numberCell(raw,decimal);
      const converted = n === null ? NaN : n*d.factor;
      if (!Number.isFinite(converted) || converted < d.field.min || converted > d.field.max)
        throw new Error('Invalid ' + d.field.key + ' in data record ' + (i+1));
      out.push(String(converted)); count++;
    }
    return out;
  });
  if (!count) throw new Error('No valid measurements.');
  return {headers:[...(sampleColumn===null?[]:['sample_id']), ...definitions.map(d=>d.field.key)], rows};
}
export function subsetCsv(table: Table): string {
  // Only call with the allow-listed numeric subset and generated sample IDs.
  return [table.headers, ...table.rows].map(r => r.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
}

export function sheetTable(data: unknown[][], headerRow: number): Table {
  if (!Number.isInteger(headerRow)||headerRow<1||headerRow>=data.length) throw new Error('Choose a header row that has data rows below it.');
  const selected=data.slice(headerRow-1);
  const width=selected.reduce((n,r)=>Math.max(n,r.length),0);
  if(width>200||selected.length>50001||width*selected.length>1000000)throw new Error('The sheet has more than 50,000 data rows, 200 columns or 1 million cells. Keep only the data you need.');
  const cell=(v:unknown):string=>v==null?'':v instanceof Date?v.toISOString():String(v);
  const headers=Array.from({length:width},(_,i)=>cell(selected[0][i]).trim());
  if(headers.some(h=>!h)||new Set(headers).size!==headers.length)throw new Error('Every column needs its own name in the header row. Choose another header row or fix the names in the file.');
  const rows=selected.slice(1).map(r=>Array.from({length:width},(_,i)=>cell(r[i]))).filter(r=>r.some(v=>v.trim()));
  if(!rows.length)throw new Error('There are no data rows below the header. Choose another sheet or header row.');
  return {headers,rows};
}

export function distribution(table:Table,column:number,decimal:Decimal,binCount:number) {
  if(!Number.isInteger(binCount)||binCount<1||binCount>100)throw new Error('Invalid bin count.');
  const values=table.rows.map(r=>numberCell(r[column]??'',decimal)).filter((n):n is number=>n!==null).sort((a,b)=>a-b);
  const count=values.length;
  if(!count)return {count,quantiles:[],bins:[]};
  const quantiles=[.05,.25,.5,.75,.95].map(p=>{const x=(count-1)*p,i=Math.floor(x),w=x-i;return values[i]*(1-w)+values[Math.min(i+1,count-1)]*w;});
  const lo=values[0],hi=values[count-1];
  if(lo===hi)return {count,quantiles,bins:[{lower:lo,upper:hi,count}]};
  const scale=Math.max(Math.abs(lo),Math.abs(hi));
  const a=lo/scale,b=hi/scale;
  const bins=Array.from({length:binCount},(_,i)=>({lower:lo*(1-i/binCount)+hi*i/binCount,upper:lo*(1-(i+1)/binCount)+hi*(i+1)/binCount,count:0}));
  for(const v of values){const fraction=(v/scale-a)/(b-a);const i=Math.min(binCount-1,Math.max(0,Math.floor((Number.isFinite(fraction)?fraction:(v===hi?1:0))*binCount)));bins[i].count++;}
  return {count,quantiles,bins};
}
