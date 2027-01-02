import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {maxBytes, parseLas, readLas, suggestLogQuantity} from '../../../src/geolab/well_logs.ts';
import {logUnitFactor} from '../../../src/geolab/units/dictionary.ts';

const fixture = JSON.parse(readFileSync(new URL('../../../tests/fixtures/well_logs.json', import.meta.url), 'utf8'));

for (const {name, text, expect} of fixture.files) test('LAS: ' + name, () => {
  const logs = parseLas(text);
  for (const [key, expected] of Object.entries(expect)) {
    if (key === 'curves') assert.deepEqual(logs.curves.map(c =>
      [c.name, c.unit, c.description, Array.from(c.values, v => Number.isNaN(v) ? null : v)]), expected);
    else if (key === 'depthsM') {
      assert.equal(logs.depthsM.length, expected.length);
      expected.forEach((depth, i) => assert.ok(Math.abs(logs.depthsM[i] - depth) < 1e-9));
    } else assert.equal(logs[key], expected);
  }
  assert.equal(logs.depthKind, 'unknown');
  assert.ok(logs.curves.every((c, i) => c.origin === 'unknown' && c.shape[0] === 1 && c.position === i + 1));
});

for (const {name, text, code, line} of fixture.problems) test('LAS stops: ' + name, () => {
  assert.throws(() => parseLas(text), error => error.code === code && (error.line ?? null) === line);
});

for (const {name, base64, encoding, well, code} of fixture.encodings) test('LAS encoding: ' + name, () => {
  const bytes = new Uint8Array(Buffer.from(base64, 'base64'));
  if (code) assert.throws(() => readLas(bytes), {code});
  else assert.equal(readLas(bytes, encoding).well, well);
});

test('a log quantity needs a matching name and unit', () => {
  for (const [name, unit, quantity, factor] of fixture.suggestions) {
    assert.equal(suggestLogQuantity(name, unit), quantity);
    if (quantity) assert.equal(logUnitFactor(quantity, unit), factor);
  }
  assert.equal(logUnitFactor('gamma_ray_gapi', 'mV'), undefined);
});

test('an oversized LAS file is refused before decoding', () => {
  assert.throws(() => readLas({length: maxBytes + 1}), {code: 'size'});
});

test('LAS columns longer than the first buffer keep every sample', () => {
  const header = fixture.files[0].text.split('10 50')[0];
  const logs = parseLas(header + Array.from({length: 5000}, (_, i) => `${i} ${i * 2} 1`).join('\n'));
  assert.equal(logs.depthsM.length, 5000);
  assert.equal(logs.curves[0].values[4999], 9998);
});
