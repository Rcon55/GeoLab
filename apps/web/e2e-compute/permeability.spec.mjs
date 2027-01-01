import {readFileSync} from 'node:fs';
import {expect, test} from '@playwright/test';

const {cases} = JSON.parse(readFileSync(new URL('../../../tests/fixtures/core_permeability_cases.json', import.meta.url), 'utf8'));
const calculate = (page, {task, ...input}) => page.evaluate(async ([task, input]) => {
  const {calculatePermeability, calculatePermeabilityCurve, presetPermeability} = await import('/src/adapters/compute/corePermeability.ts');
  const start = performance.now(), reply = await ({preset: presetPermeability, curve: calculatePermeabilityCurve}[task] ?? calculatePermeability)(input);
  return {...reply, time: Math.round(performance.now() - start)};
}, [task, input]);
/** Numbers agree to twelve digits, everything else is equal. */
const rounded = value => JSON.parse(JSON.stringify(value, (_, item) => typeof item === 'number' ? Number(item.toPrecision(12)) : item));

test('permeability by classes in the browser agrees with native Core', async ({page}) => {
  await page.goto('/');
  for (const {input, result} of cases) {
    const reply = await calculate(page, input);
    expect(reply.status).toBe('success');
    expect(rounded(reply.result)).toEqual(rounded(result));
  }
  expect((await calculate(page, {...cases[0].input, limits: [2, 1]})).status).toBe('invalid-input');
  const {rows} = cases[0].input, long = column => Array.from({length: 20000}, (_, index) => column[index % 48]);
  const reply = await calculate(page, {limits: cases[0].input.limits, condition: '800 psi',
    rows: {sample: long(rows.sample).map((_, index) => 'S' + index), porosity: long(rows.porosity), permeability: long(rows.permeability), condition: long(rows.condition)}});
  expect(reply.status).toBe('success');
  console.log('20,000 rows, ms:', reply.time);
  expect(reply.time).toBeLessThan(4000);
});
