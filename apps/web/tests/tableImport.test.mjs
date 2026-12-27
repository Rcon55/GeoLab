import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recognizeTable, suggestQuantity} from '../../../src/geolab/table_import.ts';

const fixture = JSON.parse(readFileSync(new URL('../../../tests/fixtures/table_import.json', import.meta.url), 'utf8'));

for (const {name, base64, choice, expect} of fixture.tables) test('recognizes ' + name, () => {
  const result = recognizeTable(Buffer.from(base64, 'base64'), choice);
  const actual = {...result, delimiters: result.readings.map(reading => reading.delimiter)};
  assert.deepEqual(Object.fromEntries(Object.keys(expect).map(key => [key, actual[key]])), expect);
});

test('suggests quantities only for exact headers and compatible written units', () => {
  for (const {header, expect} of fixture.headers) assert.deepEqual(suggestQuantity(header), expect, header);
});

test('limits stop an oversized table', () => {
  const header = Array.from({length: 201}, (_, index) => 'c' + index).join(';');
  assert.equal(recognizeTable(Buffer.from(header + '\n1')).problem.code, 'columns');
  assert.equal(recognizeTable(Buffer.from('a;b\n' + '1;2\n'.repeat(50001))).problem.code, 'rows');
});
