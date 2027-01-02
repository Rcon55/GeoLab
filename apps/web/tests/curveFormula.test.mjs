import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {calculateCurves, readFormula} from '../../../src/geolab/curve_formula.ts';

const {tolerance, cases} = JSON.parse(readFileSync(new URL('../../../tests/fixtures/curve_formula.json', import.meta.url), 'utf8'));
const numbers = values => Float64Array.from(values, value => value ?? NaN);

for (const [title, {text, inputs, depths, results, errors, names, beds}] of Object.entries(cases)) test(`formula: ${title}`, () => {
  const formula = readFormula(text);
  assert.deepEqual(formula.errors.map(({line, column, code, name}) => [line, column, code, name]), errors);
  if (names) assert.deepEqual(formula.inputs, names);
  const found = calculateCurves(formula, new Map(Object.entries(inputs).map(([name, values]) => [name, numbers(values)])), numbers(depths),
    beds && {...beds, moved: new Map(Object.entries(beds.moved ?? {}).map(([name, places]) => [name, numbers(places)]))});
  assert.deepEqual(found.map(({name, missing, failed, outside}) => ({name, missing, failed, outside})), results.map(({name, missing, failed, outside = 0}) => ({name, missing, failed, outside})));
  found.forEach(({values}, index) => results[index].values.forEach((expected, row) => {
    if (expected === null) assert.ok(Number.isNaN(values[row]));
    else assert.ok(Math.abs(values[row] - expected) <= Math.max(1e-15, tolerance * Math.abs(expected)), `${values[row]} is not ${expected}`);
  }));
});

test('limits of a formula', () => {
  for (const [text, code] of [['a = ' + '('.repeat(101) + '1' + ')'.repeat(101), 'nesting'], ['a = ' + '-'.repeat(101) + '1', 'nesting'],
    ['a = 1' + '^1'.repeat(101), 'nesting'], ['\n'.repeat(200), 'size'], ['#'.repeat(20_001), 'size']])
    assert.deepEqual(readFormula(text).errors.map(error => error.code), [code]);
  assert.equal(calculateCurves(readFormula('a = 1' + '+1'.repeat(9000)), new Map(), numbers([1]))[0].values[0], 9001);
  assert.throws(() => calculateCurves(readFormula('a = x'), new Map([['x', numbers([1])]]), numbers([1, 2])));
});

test('inputs are never changed', () => {
  const values = numbers([-1, 2]);
  calculateCurves(readFormula('a = -x\nb = x\nc = b + 1'), new Map([['x', values]]), numbers([1, 2]));
  assert.deepEqual([...values], [-1, 2]);
});
