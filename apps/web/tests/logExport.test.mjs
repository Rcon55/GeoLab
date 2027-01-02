import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exportCurves, exportLogs, fileUnit, firstChosen, logText} from '../src/logs/logExport.ts';
import {changeCsv, csvCell, csvHeader, defaultCsv, exportName} from '../src/workspace/csvFormat.ts';
import {parseLas} from '../../../src/geolab/well_logs.ts';
import {parseDelimited} from '../../../src/geolab/table_import.ts';

const curve = (position, name, unit, values, description = '') => ({position, name, unit, description, values: Float64Array.from(values), shape: [1], origin: 'unknown'});
const own = {version: '2.0', well: 'A-1', depthName: 'DEPT', depthUnit: 'FT', depthKind: 'measured', direction: 'down', depthsM: Float64Array.from([304.8, 305.1048, 305.4096])};
const source = {id: 'log:1', name: 'A-1', fileName: 'a.las', checksum: 'ab', quantities: {}, spectra: [], images: [],
  logs: {...own, curves: [curve(1, 'GR', 'GAPI', [50.123456789, NaN, 0]), curve(2, 'EMPTY', '', [NaN, NaN, NaN]), curve(3, 'ARRAY', '', [1, 2])]}};
const model = (id, name, outdated) => ({outdated, log: {...source, id, name, logs: {...own, curves: [curve(1, 'Vsh', 'v/v', [1 / 3, NaN, 1], 'Shale volume')]}}});
const curves = exportCurves(source, [model('model:1:log', 'Larionov', false), model('model:2:log', 'Linear', true)]);

test('calculated curves are offered with those of the file, and doubtful ones wait', () => {
  assert.deepEqual(curves.map(({curve, model, count}) => [curve.name, model, count]), [['GR', undefined, 2], ['EMPTY', undefined, 0], ['Vsh', 'Larionov', 2], ['Vsh', 'Linear', 2]]);
  assert.deepEqual([...firstChosen(curves)], ['file:1', 'model:1:log:1']);
  assert.equal(fileUnit(source), 'ft');
  const chained = model('model:3:log', 'Larionov', false);
  assert.equal(exportCurves(source, [{...chained, log: {...chained.log, chain: 'Variant 2'}}]).at(-1).model, 'Larionov (Variant 2)');
});

test('an exported LAS reads back with the samples of the interval and says where they come from', () => {
  const logs = exportLogs(source, curves, 305, 306), text = [...logText('las', source, logs, curves, 'ft', defaultCsv('en'))].join(''), again = parseLas(text);
  assert.deepEqual(Array.from(again.depthsM), [305.1048, 305.4096]);
  assert.deepEqual(again.curves.map(({name}) => name), ['GR', 'EMPTY', 'Vsh', 'Vsh_2']);
  assert.equal(again.curves[2].description, 'Shale volume · Larionov');
  assert.deepEqual(Array.from(again.curves[0].values), [NaN, 0]);
  for (const line of ['Source file: a.las', 'SHA-256 of the source file: ab', 'Calculated curves: Larionov; Linear']) assert.ok(text.includes(line));
  assert.equal(exportLogs(source, curves, 400, 500), undefined);
});

test('an exported CSV keeps values of the file exactly and leaves gaps empty', () => {
  const logs = exportLogs(source, [curves[0], curves[2]], 0, 1000);
  const text = [...logText('csv', source, logs, [], 'm', {delimiter: ';', decimal: ','})].join('');
  assert.deepEqual(parseDelimited(text, ';'), {headers: ['DEPT [m]', 'GR [GAPI]', 'Vsh [v/v]'], rows: [['304,8', '50,123456789', '0,3333333'], ['305,1048', '', ''], ['305,4096', '0', '1']]});
});

test('one mark never separates both fields and fractions', () => {
  assert.deepEqual(changeCsv({delimiter: ',', decimal: '.'}, {decimal: ','}), {delimiter: ';', decimal: ','});
  assert.deepEqual(changeCsv({delimiter: ';', decimal: ','}, {delimiter: ','}), {delimiter: ',', decimal: '.'});
  assert.deepEqual(defaultCsv('ru'), {delimiter: ';', decimal: ','});
  assert.deepEqual(['1.50', 'A.1', '1.2.3', ''].map(text => csvCell(text, '.', ',')), ['1,50', 'A.1', '1.2.3', '']);
  assert.deepEqual([csvHeader('k', 'mD'), csvHeader('k [mD]', 'mD'), csvHeader('k')], ['k [mD]', 'k [mD]', 'k']);
  // A log file writes units in its own way. The text stays while it means the same unit.
  assert.deepEqual([csvHeader('GR [GAPI]', 'gAPI', 'gamma_ray_gapi'), csvHeader('P [psi]', 'bar', 'pressure_pa'), csvHeader('P [KGF]', 'kgf/cm² = 98066.5 Pa', 'pressure_pa')], ['GR [GAPI]', 'P [bar]', 'P [kgf/cm²]']);
  assert.deepEqual([exportName('core.csv', 'csv'), exportName('a/b: 1', 'las'), exportName('..', 'csv')], ['core.csv', 'a_b_ 1.las', 'geolab.csv']);
});
