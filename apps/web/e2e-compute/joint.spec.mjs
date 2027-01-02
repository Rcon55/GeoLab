import {readFileSync} from 'node:fs';
import {expect, test} from '@playwright/test';

const {cases} = JSON.parse(readFileSync(new URL('../../../tests/fixtures/joint_log_model_cases.json', import.meta.url), 'utf8'));
const calculate = (page, input) => page.evaluate(async input => {
  const {calculateJointLogModel} = await import('/src/adapters/compute/jointLogModel.ts');
  const start = performance.now(), reply = await calculateJointLogModel(input);
  return {...reply, time: Math.round(performance.now() - start)};
}, input);
/** Numbers agree to twelve digits, everything else is equal. */
const rounded = value => JSON.parse(JSON.stringify(value, (_, item) => typeof item === 'number' ? Number(item.toPrecision(12)) : item));

test('the joint log model in the browser agrees with native Core', async ({page}) => {
  await page.goto('/');
  for (const {input, result} of cases) {
    const reply = await calculate(page, input);
    expect(reply.status).toBe('success');
    expect(rounded(reply.result)).toEqual(rounded(result));
  }
  const {input} = cases[1], same = {...input.properties, shale: input.properties.rock};
  expect((await calculate(page, {...input, properties: same})).status).toBe('invalid-input');
  // A long well. The limit of saturation is the slowest way.
  const long = values => Array.from({length: 40000}, (_, row) => values[row % values.length]);
  for (const [limit, check] of [[false, false], [true, false], [false, true]]) {
    const logs = Object.fromEntries(Object.entries(input.logs).map(([name, {values, uncertainty}]) => [name, {values: long(values), uncertainty}]));
    const reply = await calculate(page, {...input, logs, check, resistivity: {...input.resistivity, values: long(input.resistivity.values), limit}});
    expect(reply.status).toBe('success');
    console.log(`40,000 depths, limit ${limit}, check ${check}, ms:`, reply.time);
    expect(reply.time).toBeLessThan(limit || check ? 15000 : 5000);
  }
});
