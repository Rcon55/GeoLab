import {readFileSync} from 'node:fs';
import {expect, test} from '@playwright/test';

const {cases} = JSON.parse(readFileSync(new URL('../../../tests/fixtures/water_saturation_cases.json', import.meta.url), 'utf8'));
const calculate = (page, {task, ...input}) => page.evaluate(async ([task, input]) => {
  const {calculateWaterSaturation, suggestWaterResistivity} = await import('/src/adapters/compute/waterSaturation.ts');
  const start = performance.now(), reply = await (task ? suggestWaterResistivity : calculateWaterSaturation)(input);
  return {...reply, time: Math.round(performance.now() - start)};
}, [task, input]);

test('water saturation in the browser agrees with native Core and takes long curves', async ({page}) => {
  await page.goto('/');
  for (const {input, result} of cases) {
    const reply = await calculate(page, input);
    expect(reply.status).toBe('success');
    reply.result.saturation?.forEach((value, index) => result.saturation[index] === null ? expect(value).toBeNull() : expect(value).toBeCloseTo(result.saturation[index], 10));
    expect(reply.result.summary.median).toBeCloseTo(result.summary.median, 10);
    expect({...reply.result, saturation: null, summary: null}).toEqual({...result, saturation: null, summary: null});
  }
  expect((await calculate(page, {...cases[0].input, equation: 'other'})).status).toBe('invalid-input');
  // The root of an exponent other than 2 is found step by step, which is the slowest way.
  const long = curve => Array.from({length: 40000}, (_, index) => curve[index % curve.length]), {input} = cases[2];
  const reply = await calculate(page, {...input, resistivity: long(input.resistivity), porosity: long(input.porosity), shaleVolume: long(input.shaleVolume)});
  expect(reply.status).toBe('success');
  console.log('40,000 depths, ms:', reply.time);
  expect(reply.time).toBeLessThan(4000);
});
