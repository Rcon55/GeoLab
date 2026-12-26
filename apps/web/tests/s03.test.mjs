import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { localSourceRef, rowRef } from '../../../src/geolab/identity.ts';
import { fieldsFor, queryTable } from '../../../src/geolab/table_query.ts';
import {
  initialHistory,
  prepareCorrection,
  effectivePatches,
  undo,
  redo,
  reset,
} from '../../../src/geolab/corrections.ts';
import { createQuery } from '../src/workspace/tableAdapter.ts';
import { delimited } from '../src/workspace/tableExport.ts';
const fixture = JSON.parse(
  readFileSync(new URL('../../../tests/fixtures/s03_table.json', import.meta.url), 'utf8'),
);
const source = localSourceRef('s03'),
  fields = fieldsFor(source, fixture.headers),
  schema = { source, revision: 'original', decimal: ',', fields };
fields[2] = { ...fields[2], quantity: 'pressure_pa', unit: 'bar', analysisUnit: 'Pa' };
fields[3] = { ...fields[3], quantity: 'water_saturation_fraction', unit: '%', analysisUnit: '1' };
const rows = fixture.rows.map((cells, i) => ({
  cells,
  ordinal: fixture.ordinals[i],
  ref: rowRef(source, fixture.ordinals[i]),
}));
test('stable query preserves cells, normalization, statuses and ordinal', () => {
  const result = queryTable(schema, rows, createQuery(schema));
  assert.equal(result.rows[0].cells[2].value, 150000);
  assert.equal(result.rows[1].cells[2].value, 0);
  assert.equal(result.rows[2].cells[2].status, 'missing');
  assert.equal(result.rows[3].cells[2].status, 'invalid');
  assert.equal(result.rows[2].ordinal, '9007199254740993');
  const q = createQuery(schema, [
    {
      field: fields[2].ref,
      operator: 'gte',
      value: '1',
      upper: '',
      categories: [],
      lowerClosed: true,
      upperClosed: true,
    },
  ]);
  assert.deepEqual(
    queryTable(schema, rows, q).rows.map((r) => r.ordinal),
    ['11'],
  );
  assert.throws(() => queryTable(schema, rows, { ...q, revision: 'stale' }));
});
test('correction history keeps original values, undo redo and reset atomic', () => {
  const request = { row: rows[0].ref, field: fields[2].ref, value: '1,25' };
  const h = prepareCorrection(
    schema,
    rows,
    initialHistory(),
    [request],
    new Set(),
    'local',
    'test',
    'r1',
    'now',
  );
  assert.equal([...effectivePatches(h).values()][0].newValue, '1,25');
  assert.equal(rows[0].cells[2], '1,5');
  assert.equal(undo(h).current, 'original');
  assert.equal(redo(undo(h)).current, 'r1');
  assert.equal(effectivePatches(reset(h, source, 'r2', 'now')).size, 0);
  assert.equal(undo(reset(h, source, 'r2', 'now')).current, 'r1');
  assert.throws(() =>
    prepareCorrection(
      schema,
      rows,
      initialHistory(),
      [request, { ...request, value: 'bad' }],
      new Set(),
      'local',
      'test',
      'r2',
      'now',
    ),
  );
  assert.throws(() =>
    prepareCorrection(
      schema,
      rows,
      initialHistory(),
      [request],
      new Set([request.field]),
      'local',
      'test',
      'r2',
      'now',
    ),
  );
});
test('TSV preserves zero, blanks, separators and quotes', () =>
  assert.equal(delimited(['0', '', 'a\tb', 'x"y'], '\t'), '0\t\t"a\tb"\t"x""y"'));

test('multi-field sorting, exact text domains and full count before a page', () => {
  const sorted = queryTable(
    schema,
    rows,
    createQuery(
      schema,
      [],
      [
        { field: fields[1].ref, direction: 'ascending', domain: 'text' },
        { field: fields[2].ref, direction: 'descending' },
      ],
    ),
  );
  assert.deepEqual(
    sorted.rows.map((r) => r.ordinal),
    fixture.expected.textSort,
  );
  const f = {
    field: fields[1].ref,
    operator: 'exact',
    value: '001',
    upper: '',
    categories: [],
    lowerClosed: true,
    upperClosed: true,
  };
  assert.equal(queryTable(schema, rows, createQuery(schema, [f])).matched, 1);
  const src = localSourceRef('page'),
    pageSchema = {
      source: src,
      revision: 'original',
      decimal: ',',
      fields: fieldsFor(src, fixture.pageHeaders),
    },
    data = fixture.pageRows.map((cells, i) => ({ ordinal: String(i + 1), cells }));
  assert.equal(queryTable(pageSchema, data, createQuery(pageSchema, [], [], 100, 20)).matched, 125);
  assert.equal(
    queryTable(pageSchema, data, createQuery(pageSchema, [], [], 0, 20)).rows[1].cells[1].raw,
    fixture.expected.exactPressure,
  );
});
