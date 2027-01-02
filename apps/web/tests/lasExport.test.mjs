import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lasNames, writeLas} from '../../../src/geolab/las_export.ts';
import {parseLas} from '../../../src/geolab/well_logs.ts';

const {files} = JSON.parse(readFileSync(new URL('../../../tests/fixtures/las_export.json', import.meta.url), 'utf8'));
const logsOf = ({curves, depthsM, ...rest}) => ({...rest, depthsM: Float64Array.from(depthsM),
  curves: curves.map(([name, unit, description, values]) => ({name, unit, description, values: Float64Array.from(values, value => value ?? NaN)}))});
const textOf = (...options) => [...writeLas(...options)].join('');

for (const file of files) test('LAS export: ' + file.name, () => {
  const text = textOf(logsOf(file), file.depthUnit, file.notes);
  assert.deepEqual(text.split('\r\n'), file.lines);
  assert.deepEqual(parseLas(text).curves.map(({values}) => Array.from(values, value => Number.isNaN(value) ? null : value)), file.curves.map(curve => curve[3]));
});

test('a long LAS file is written in parts and keeps its step and every sample', () => {
  const depthsM = Float64Array.from({length: 50000}, (_, i) => Number((1000 + i * .0762).toFixed(3)));
  const parts = [...writeLas({...logsOf(files[0]), depthsM, curves: [{name: 'GR', unit: '', description: '', values: depthsM}]})];
  assert.ok(parts.length > 1);
  const text = parts.join('');
  assert.match(text, / STEP\.M 0\.0762 :/);
  assert.deepEqual(parseLas(text).curves[0].values, depthsM);
});

test('LAS export refuses what the format cannot hold', () => {
  const logs = logsOf(files[0]), curve = values => ({...logs, curves: [{name: 'GR', unit: '', description: '', values: Float64Array.from(values)}]});
  for (const wrong of [{...logs, curves: []}, curve([1]), curve([1, Infinity, 2])]) assert.throws(() => textOf(wrong), /LAS/);
  assert.deepEqual(lasNames('DEPTH', ['A', 'A_2', 'a']), ['DEPTH', 'A', 'A_2', 'a_3']);
});
