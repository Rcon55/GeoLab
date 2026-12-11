export const MAX_BYTES = 5 * 1024 * 1024;
export type Delimiter = ',' | ';' | '\t';
export type Decimal = '.' | ',';
export type Table = { headers: string[]; rows: string[][] };

export function parseCsv(input: string, delimiter: Delimiter): Table {
  if (![',', ';', '\t'].includes(delimiter)) throw new Error('Invalid separator.');
  const text = input.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [], field = '', state: 'plain' | 'quoted' | 'closed' = 'plain';
  let cells = 0;
  const pushField = () => {
    row.push(field); field = ''; state = 'plain';
    if (row.length > 200 || ++cells > 1000000) throw new Error('Table exceeds 200 columns or 1 million cells.');
  };
  const pushRecord = () => {
    pushField();
    if (row.length !== 1 || row[0] !== '') records.push(row);
    row = [];
    if (records.length > 50001) throw new Error('Table exceeds 50,000 data rows.');
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (state === 'quoted') {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else state = 'closed';
      } else field += ch;
    } else if (ch === delimiter) pushField();
    else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      pushRecord();
    } else if (state === 'closed') throw new Error('Unexpected text after closing quote at record ' + (records.length + 1));
    else if (ch === '"') {
      if (field !== '') throw new Error('Unexpected quote at record ' + (records.length + 1));
      state = 'quoted';
    } else field += ch;
  }
  if (state === 'quoted') throw new Error('Unclosed quoted field.');
  if (row.length || field !== '' || state === 'closed') pushRecord();
  if (records.length < 2) throw new Error('Expected a header and at least one data row.');
  const headers = records[0].map(x => x.trim());
  if (headers.some(x => !x) || new Set(headers).size !== headers.length) throw new Error('Column names must be unique and nonempty.');
  const rows = records.slice(1);
  const bad = rows.findIndex(r => r.length !== headers.length);
  if (bad !== -1) throw new Error('Data record ' + (bad + 1) + ' has a different number of columns. Check the separator.');
  return {headers, rows};
}

export function numberCell(raw: string, decimal: Decimal): number | null {
  const value = raw.trim();
  const pattern = decimal === '.' ? /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/ : /^[+-]?(?:\d+(?:,\d*)?|,\d+)(?:[eE][+-]?\d+)?$/;
  if (!pattern.test(value)) return null;
  const n = Number(decimal === ',' ? value.replace(',', '.') : value);
  return Number.isFinite(n) ? n : null;
}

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

export const fields = [
  {key:'porosity_fraction', label:'Porosity', units:[['fraction',1],['%',0.01]], min:0,max:1},
  {key:'absolute_permeability_m2', label:'Absolute permeability', units:[['m²',1],['mD',9.869233e-16],['D',9.869233e-13]], min:0,max:Infinity},
  {key:'capillary_pressure_pa', label:'Capillary pressure (nonwetting − wetting)', units:[['Pa',1],['kPa',1000],['MPa',1000000],['bar',100000]], min:-Infinity,max:Infinity},
  {key:'water_saturation_fraction', label:'Water saturation (not mercury saturation)', units:[['fraction',1],['%',0.01]], min:0,max:1},
  {key:'resistivity_ohm_m', label:'Electrical resistivity', units:[['Ω·m',1]], min:0,max:Infinity},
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
