import {readFileSync} from 'node:fs';
import {expect, test} from '@playwright/test';

const {cases} = JSON.parse(readFileSync(new URL('../../../tests/fixtures/nmr_permeability_cases.json', import.meta.url), 'utf8'));
const calculate = (page, input) => page.evaluate(async input => {
  const {calculateNmrPermeability} = await import('/src/adapters/compute/nmrPermeability.ts');
  const start = performance.now(), reply = await calculateNmrPermeability(input);
  return {...reply, time: Math.round(performance.now() - start)};
}, input);
/** Numbers agree to twelve digits, everything else is equal. */
const rounded = value => JSON.parse(JSON.stringify(value, (_, item) => typeof item === 'number' ? Number(item.toPrecision(12)) : item));

test('permeability by NMR in the browser agrees with native Core', async ({page}) => {
  await page.goto('/');
  for (const {input, result} of cases) {
    const reply = await calculate(page, input);
    expect(reply.status).toBe('success');
    expect(rounded(reply.result)).toEqual(rounded(result));
  }
  const {input} = cases[1], {spectrum} = input;
  expect((await calculate(page, {...input, spectrum: {...spectrum, cutoff: 1e9}})).status).toBe('invalid-input');
  // A long well with thirty bins.
  const columns = Array.from({length: 30}, (_, bin) => Array.from({length: 20000}, (_, row) => .01 * (1 + Math.sin(row / 50 + bin))));
  const reply = await calculate(page, {...input, spectrum: {columns, edges: Array.from({length: 31}, (_, i) => .3 * 1.4 ** i), cutoff: 33}});
  expect(reply.status).toBe('success');
  console.log('20,000 depths of 30 bins, ms:', reply.time);
  expect(reply.time).toBeLessThan(8000);
});
