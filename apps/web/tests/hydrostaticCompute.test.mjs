import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHydrostaticCompute} from '../src/adapters/compute/hydrostatic.ts';

const firstInput = {heightM: 10, densityContrastKgM3: 200};
const secondInput = {heightM: 100, densityContrastKgM3: 50};

test('hydrostatic runtime loads lazily and concurrent callers keep distinct inputs', async () => {
  const loads = [];
  const received = [];
  const {promise, resolve} = Promise.withResolvers();
  const calculate = createHydrostaticCompute(attempt => {
    loads.push(attempt);
    return promise;
  });
  assert.deepEqual(loads, []);
  const first = calculate(firstInput);
  const second = calculate(secondInput);
  await Promise.resolve();
  assert.deepEqual(loads, [1]);
  resolve((height, density) => {received.push([height, density]); return received.length;});
  assert.deepEqual(await Promise.all([first, second]), [
    {status: 'success', pressurePa: 1}, {status: 'success', pressurePa: 2},
  ]);
  assert.deepEqual(await calculate(firstInput), {status: 'success', pressurePa: 3});
  assert.deepEqual(received, [[10, 200], [100, 50], [10, 200]]);
  assert.deepEqual(loads, [1]);
});

test('hydrostatic runtime retries failed initialization and stays warm after a model error', async () => {
  const loads = [];
  const calculate = createHydrostaticCompute(async attempt => {
    loads.push(attempt);
    if (attempt < 3) throw new Error('Test runtime load failure.');
    return height => height < 0 ? 'Invalid height.' : 0;
  });
  assert.deepEqual(await calculate(firstInput), {status: 'runtime-error'});
  assert.deepEqual(await calculate(firstInput), {status: 'runtime-error'});
  assert.deepEqual(await calculate({heightM: -1, densityContrastKgM3: 1}),
    {status: 'invalid-input', message: 'Invalid height.'});
  assert.deepEqual(await calculate(firstInput), {status: 'success', pressurePa: 0});
  assert.deepEqual(loads, [1, 2, 3]);
});
