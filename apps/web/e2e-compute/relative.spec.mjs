import {readFileSync} from 'node:fs';
import {expect, test} from '@playwright/test';

const {cases} = JSON.parse(readFileSync(new URL('../../../tests/fixtures/relative_permeability_cases.json', import.meta.url), 'utf8'));
const calculate = (page, input) => page.evaluate(async input => {
  const {calculateRelative} = await import('/src/adapters/compute/relativePermeability.ts');
  const start = performance.now(), reply = await calculateRelative(input);
  return {...reply, time: Math.round(performance.now() - start)};
}, input);
/** The search for a minimum is flat at its bottom, so numbers agree to seven digits. */
const same = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(b))
  : a && b && typeof a === 'object' ? Object.keys(b).length === Object.keys(a).length && Object.keys(b).every(key => same(a[key], b[key])) : a === b;

test('relative permeability in the browser agrees with native Core', async ({page}) => {
  await page.goto('/');
  for (const {input, result} of cases) {
    const reply = await calculate(page, input);
    expect(reply.status).toBe('success');
    expect(same(reply.result, result)).toBe(true);
  }
  expect((await calculate(page, {...cases[2].input, ends: {...cases[2].input.ends, s1r: 0.9}})).status).toBe('invalid-input');
  // Two hundred samples with two branches, fitted by values.
  const {rows} = cases[1].input, long = (column, name) => Array.from({length: 11200}, (_, index) => name ? 'S' + Math.floor(index / 56) + column[index % 56] : column[index % 56]);
  const reply = await calculate(page, {...cases[1].input, rows: Object.fromEntries(Object.entries(rows).map(([key, column]) => [key, long(column, key === 'sample')]))});
  expect(reply.status).toBe('success');
  console.log('1,600 curves, ms:', reply.time);
  expect(reply.time).toBeLessThan(20000);
  // A hundred samples by LET, which searches for three parameters and fits Corey too.
  const core = cases[3].input.rows, many = Object.fromEntries(Object.entries(core).map(([key, column]) => [key, Array.from({length: 800}, (_, index) => key === 'sample' ? 'S' + Math.floor(index / 16) + column[index % 16] : column[index % 16])]));
  const second = await calculate(page, {...cases[3].input, rows: many});
  expect(second.status).toBe('success');
  console.log(second.result.curves.length, 'curves by LET, ms:', second.time);
  expect(second.time).toBeLessThan(15000);
});
