import assert from 'node:assert/strict';
import {test} from 'node:test';
import {hasSampleTable, sampleOrigins, sampleTable} from '../src/logs/sampleTable.ts';
import {localSourceRef, rowRef} from '../../../src/geolab/identity.ts';

const curve = (position, name, unit, values, shape = [1]) => ({position, name, unit, values: Float64Array.from(values), shape, description: name + ' tool', origin: 'file'});
const source = curves => ({id: 'well', name: 'Well', fileName: 'well.las', checksum: 'abc', quantities: {1: 'gamma_ray_gapi'}, spectra: [], images: [],
  logs: {depthsM: Float64Array.from([1000, 1000.1524, 1000.3048]), curves}});

test('a row stands for a depth and a column for a curve, and gaps stay empty', () => {
  const log = source([curve(1, 'GR', 'GAPI', [50, NaN, 0]), curve(2, 'T2', 'ms', [1, 2, 3, 4, 5, 6], [2]), curve(3, 'RT', 'OHMM', [1.5, 20, 300]), curve(4, 'RT', '', [1, 2, 3])]);
  const table = sampleTable(log, 'Depth');
  assert.deepEqual(table.table.headers, ['Depth [m]', 'GR [GAPI]', 'RT #3 [OHMM]', 'RT #4']);
  assert.deepEqual(table.table.rows, [['1000', '50', '1.5', '1'], ['1000.1524', '', '20', '2'], ['1000.3048', '0', '300', '3']]);
  assert.equal(new Set(table.identity.fields).size, 4);
  // Tables of models name the same depth in the same way.
  assert.equal(table.identity.rows[1], rowRef(localSourceRef('well'), '2'));
  const [gamma] = sampleOrigins(log, table, 1);
  assert.equal(gamma.value, null);
  assert.match(gamma.locator, /^1000\.1524 m/);
});

test('a file with arrays only has no table', () => {
  assert.equal(hasSampleTable(source([curve(1, 'T2', 'ms', [1, 2, 3, 4, 5, 6], [2])])), false);
});
