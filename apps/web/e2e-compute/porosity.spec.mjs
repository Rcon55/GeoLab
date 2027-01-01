import {readFileSync} from 'node:fs';
import {expect, test} from '@playwright/test';

const {cases} = JSON.parse(readFileSync(new URL('../../../tests/fixtures/log_porosity_cases.json', import.meta.url), 'utf8'));
const calculate = (page, input) => page.evaluate(async input => {
  const {calculateLogPorosity} = await import('/src/adapters/compute/logPorosity.ts');
  const start = performance.now(), reply = await calculateLogPorosity(input);
  return {...reply, time: Math.round(performance.now() - start)};
}, input);

test('porosity in the browser agrees with native Core and takes long curves', async ({page}) => {
  await page.goto('/');
  for (const {input, result} of cases) {
    const reply = await calculate(page, input);
    expect(reply.status).toBe('success');
    for (const kind of ['total', 'effective']) {
      expect(reply.result[kind].length).toBe(result[kind].length);
      reply.result[kind].forEach((value, index) => result[kind][index] === null ? expect(value).toBeNull() : expect(value).toBeCloseTo(result[kind][index], 12));
    }
    expect([reply.result.used, reply.result.excludedCounts]).toEqual([result.used, result.excludedCounts]);
  }
  expect((await calculate(page, {...cases[0].input, method: 'other'})).status).toBe('invalid-input');
  const long = curve => Array.from({length: 40000}, (_, index) => curve[index % curve.length]), {input} = cases.at(-1);
  const reply = await calculate(page, {...input, density: long(input.density), neutron: long(input.neutron), shaleVolume: long(input.shaleVolume)});
  expect(reply.status).toBe('success');
  console.log('40,000 depths, ms:', reply.time);
  expect(reply.time).toBeLessThan(2000);
});
