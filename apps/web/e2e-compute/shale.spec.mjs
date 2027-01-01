import {readFileSync} from 'node:fs';
import {expect, test} from '@playwright/test';

const {cases} = JSON.parse(readFileSync(new URL('../../../tests/fixtures/shale_volume_cases.json', import.meta.url), 'utf8'));
const calculate = (page, input) => page.evaluate(async input => {
  const {calculateShaleVolume} = await import('/src/adapters/compute/shaleVolume.ts');
  const start = performance.now(), reply = await calculateShaleVolume(input);
  return {...reply, time: Math.round(performance.now() - start)};
}, input);

test('shale volume in the browser agrees with native Core and takes a long curve', async ({page}) => {
  await page.goto('/');
  for (const {input, result} of cases) {
    const reply = await calculate(page, input);
    expect(reply.status).toBe('success');
    expect(reply.result.shaleVolume.length).toBe(result.shaleVolume.length);
    reply.result.shaleVolume.forEach((value, index) => result.shaleVolume[index] === null ? expect(value).toBeNull() : expect(value).toBeCloseTo(result.shaleVolume[index], 12));
    expect({...reply.result, shaleVolume: null, summary: null}).toEqual({...result, shaleVolume: null, summary: null});
  }
  expect((await calculate(page, {...cases[0].input, shale: cases[0].input.clean})).status).toBe('invalid-input');
  const long = await calculate(page, {gammaRay: Array.from({length: 40000}, (_, i) => 80 + 60 * Math.sin(i / 90)), clean: 30, shale: 120, relation: 'clavier'});
  expect(long.result.used).toBe(40000);
  console.log('40,000 readings, ms:', long.time);
  expect(long.time).toBeLessThan(2000);
});
