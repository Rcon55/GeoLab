import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkFile, checkSheets, declaredUnits, draftParsing, draftTable, listIssues, missingUnits, previewChart, problemIssue, reviewColumns,
  sheetDraft, textDraft} from '../src/import/draft.ts';
import {firstChart} from '../src/visualization/firstChart.ts';
import {canonicalMapping, defaultWorkspace, withMappedAxes} from '../src/project/contract.ts';

const core = readFileSync(new URL('../e2e/fixtures/core-24.csv', import.meta.url));
const draft = (text, choice) => textDraft('a.csv', Buffer.from(text), 'hash', choice);
const review = value => ({...draftTable(value), units: value.units});

test('header hints fill the draft and a quantity without a unit stays open', () => {
  const value = textDraft('core.csv', core, 'hash');
  assert.deepEqual(value.units, {
    2: {quantity: 'depth_m', unit: 'm', origin: 'header'},
    3: {quantity: 'porosity_fraction', unit: '%', origin: 'header'},
    4: {quantity: 'absolute_permeability_m2', unit: '', origin: 'header'},
  });
  assert.deepEqual(missingUnits(value.units), [4]);
  const {table, decimal, units} = review(value);
  assert.equal(previewChart(table, decimal, units), null);
  const complete = {...units, 4: {...units[4], unit: 'mD', origin: 'user'}};
  assert.deepEqual(declaredUnits(complete)[4], {quantity: 'absolute_permeability_m2', unit: 'mD'});
  const {chart, counts} = previewChart(table, decimal, complete);
  assert.deepEqual(chart, {x: 3, y: 4, logY: true});
  assert.deepEqual([counts.eligible, counts.missing, counts.invalid], [22, 1, 1]);
  const issues = listIssues(table, decimal, complete, reviewColumns(table, decimal, complete));
  assert.deepEqual(issues.map(({row, column, issue, value}) => [row, column, issue, value]), [[3, 3, 'empty', ''], [5, 4, 'text', 'н/д']]);
});

test('range and log-axis exclusions keep the source values', () => {
  const value = draft('phi (fraction);k_md\n23.4;10\n0.2;0\n0.1;5');
  const {table, decimal, units} = review(value);
  assert.equal(reviewColumns(table, decimal, units)[0].outside, 1);
  const {counts} = previewChart(table, decimal, units);
  assert.deepEqual([counts.eligible, counts.physical, counts.nonpositive], [1, 1, 1]);
  assert.deepEqual(table.rows[1], ['0.2', '0']);
});

test('another format is a new revision of the same bytes', () => {
  const value = draft('a;b\n1,234;x');
  assert.equal(draftTable(value), null);
  const next = textDraft(value.name, value.bytes, value.checksum, {decimal: ','});
  assert.notEqual(next.id, value.id);
  assert.equal(next.checksum, 'hash');
  assert.equal(draftTable(next).decimal, ',');
  assert.deepEqual(draftParsing(next), {kind: 'delimited', encoding: 'utf-8', delimiter: ';', decimal: ','});
  const uneven = draft('a;b\n1');
  assert.deepEqual(problemIssue(uneven.recognition.problem, 'utf-8').values, {record: 1, encoding: 'utf-8'});
});

test('sheets keep their selection when a header is invalid', () => {
  const sheets = [{sheet: 'A', data: [['Depth, m', 'x'], [1, 2]]}, {sheet: 'B', data: [['a', 'a'], [1, 2]]}];
  assert.equal(sheetDraft('b.xlsx', sheets, 'h').units[0].unit, 'm');
  const invalid = sheetDraft('b.xlsx', sheets, 'h', 1);
  assert.equal(draftTable(invalid), null);
  assert.match(invalid.issue.text, /own name/);
  assert.throws(() => checkSheets([]), /1 to 30 sheets/);
  assert.throws(() => checkSheets([{sheet: 'A', data: [Array(201).fill('')]}]), /200 columns/);
  assert.throws(() => checkFile({name: 'well.pdf', size: 1}), /CSV, TSV, XLSX or LAS/);
  assert.throws(() => checkFile({name: 'a.csv', size: 5 * 1024 * 1024 + 1}), /5 MiB/);
});

test('the first chart prefers porosity and permeability and otherwise follows column order', () => {
  const [phi, k] = ['porosity_fraction', 'absolute_permeability_m2'];
  assert.deepEqual(firstChart(['depth_m', k, phi, phi, k]), {x: 2, y: 1, logY: true});
  assert.deepEqual(firstChart([undefined, 'depth_m', null, k]), {x: 1, y: 3, logY: false});
  assert.equal(firstChart([undefined, phi]), null);
});

test('a new project uses the first chart and a saved pair stays', () => {
  const column = (quantity, unit) => ({name: quantity, reportedUnit: null, mapping: canonicalMapping(quantity, unit)});
  const source = {kind: 'local', id: 'a', name: 'a', decimal: '.', observations: false,
    columns: [column('depth_m', 'm'), column('porosity_fraction', '%'), column('absolute_permeability_m2', 'mD')]};
  const axes = workspace => [workspace.panels[0].settings.x, workspace.panels[0].settings.y];
  assert.deepEqual(axes(withMappedAxes(defaultWorkspace(), source, true)), [1, 2]);
  assert.deepEqual(axes(withMappedAxes(defaultWorkspace(), source)), [0, 1]);
});
