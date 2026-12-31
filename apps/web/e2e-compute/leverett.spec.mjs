import {readFileSync} from 'node:fs';
import {expect, test} from '@playwright/test';

const fixture = JSON.parse(readFileSync(new URL('../../../tests/fixtures/leverett_cases.json', import.meta.url), 'utf8'));

function compare(actual, expected, path = 'result') {
  if (typeof expected === 'number') {
    const tolerance = fixture.tolerance * Math.max(1, Math.abs(expected));
    expect(Math.abs(actual - expected), path).toBeLessThanOrEqual(tolerance);
  } else if (expected && typeof expected === 'object') {
    expect(Object.keys(actual), path).toEqual(Object.keys(expected));
    for (const key of Object.keys(expected)) compare(actual[key], expected[key], `${path}.${key}`);
  } else expect(actual, path).toBe(expected);
}

const calculate = (page, input, cancelAfter) => page.evaluate(async ([input, cancelAfter]) => {
  const {calculateLeverett} = await import('/src/adapters/compute/leverett.ts');
  const controller = new AbortController();
  if (cancelAfter !== undefined) setTimeout(() => controller.abort(), cancelAfter);
  return calculateLeverett(input, controller.signal);
}, [input, cancelAfter]);

test('the browser worker agrees with native Core, refuses, cancels and starts again', async ({page}) => {
  await page.goto('/');
  const first = await calculate(page, fixture.data);
  expect(first.status).toBe('success');
  compare(first.result, fixture.result);
  expect(await calculate(page, {...fixture.data, conditions:{tension:0.072, angle:90}})).toEqual({
    status:'invalid-input', message:'Contact angle through the wetting phase must be at least 0 and below 90 degrees.',
  });
  expect(await calculate(page, fixture.data, 0)).toEqual({status:'cancelled'});
  expect((await calculate(page, fixture.data)).status).toBe('success');
});

test('the prediction agrees with native Core and counts the repeated fits', async ({page}) => {
  await page.goto('/');
  const {reply, steps} = await page.evaluate(async input => {
    const {calculateLeverett} = await import('/src/adapters/compute/leverett.ts');
    const steps = [];
    return {reply: await calculateLeverett(input, undefined, progress => steps.push(progress)), steps};
  }, {...fixture.data, leaveOut: 'sample'});
  expect(reply.status).toBe('success');
  compare(reply.result.prediction, fixture.prediction, 'prediction');
  expect(steps).toEqual([1, 2, 3, 4, 5].map(done => ({done, count: 5})));
});

test('a failed download of Python can be repeated', async ({page}) => {
  await page.context().route('**/pyodide.mjs', route => route.abort());
  await page.goto('/');
  expect(await calculate(page, fixture.data)).toEqual({status:'runtime-error'});
  await page.context().unroute('**/pyodide.mjs');
  expect((await calculate(page, fixture.data)).status).toBe('success');
});

test('measure 400 curves of 30 steps', async ({page}) => {
  test.skip(!process.env.GEOLAB_MEASURE_COMPUTE, 'Set GEOLAB_MEASURE_COMPUTE=1 to measure.');
  const steps = {sample:[], pressure:[], saturation:[], porosity:[], permeability:[]};
  for (let sample = 0; sample < 400; sample++) for (let step = 0; step < 30; step++) {
    const noise = Math.sin(sample * 7.3 + step * 2.1);
    const j = 10 ** (-1.7 + 3.5 * step / 29 + 0.05 * noise);
    const porosity = 0.05 + 0.25 * ((sample * 37) % 400) / 400;
    const permeability = 9.869233e-16 * 10 ** (4 * sample / 400 - 1);
    steps.sample.push(`S${sample}`);
    steps.pressure.push(j * 0.072 * Math.sqrt(porosity / permeability));
    steps.saturation.push(Math.min(1, 0.1 + 0.88 * Math.min(1, (0.15 / j) ** 0.7) + 0.02 * noise));
    steps.porosity.push(porosity);
    steps.permeability.push(permeability);
  }
  await page.goto('/');
  await calculate(page, fixture.data);
  const measured = await page.evaluate(async input => {
    const {calculateLeverett} = await import('/src/adapters/compute/leverett.ts');
    const times = [];
    let last = performance.now(), gap = 0;
    const timer = setInterval(() => {gap = Math.max(gap, performance.now() - last); last = performance.now();}, 16);
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      const {status, result} = await calculateLeverett(input);
      times.push([status, result.rows.length, Math.round(performance.now() - start)]);
    }
    clearInterval(timer);
    return {times, gap:Math.round(gap)};
  }, {...fixture.data, steps});
  console.log(JSON.stringify(measured));
  for (const [status, , time] of measured.times) {
    expect(status).toBe('success');
    expect(time).toBeLessThan(5000);
  }
});
