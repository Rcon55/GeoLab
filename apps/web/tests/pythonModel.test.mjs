import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createModelCompute} from '../src/adapters/compute/pythonModel.ts';

function workers() {
  const created = [];
  const run = createModelCompute(() => {
    const worker = {sent: [], stopped: false, postMessage(data) {this.sent.push(data);}, terminate() {this.stopped = true;}};
    created.push(worker);
    return worker;
  });
  return {created, run, reply: (index, output) => created[index].onmessage({data: {output: JSON.stringify(output)}})};
}

test('a model runs one calculation at a time in one lazy worker', async () => {
  const {created, run, reply} = workers();
  assert.equal(created.length, 0);
  const first = run('code', {value: 1});
  const second = run('code', {value: NaN});
  assert.deepEqual(created[0].sent, [{source: 'code', input: '{"value":1}'}]);
  reply(0, {result: 10});
  assert.deepEqual(await first, {status: 'success', result: 10});
  assert.equal(created[0].sent[1].input, '{"value":null}');
  reply(0, {message: 'Refused.'});
  assert.deepEqual(await second, {status: 'invalid-input', message: 'Refused.'});
  assert.equal(created.length, 1);
});

test('cancelling stops only the chosen calculation', async () => {
  const {created, run, reply} = workers();
  const [running, waiting] = [new AbortController(), new AbortController()];
  const first = run('code', 1, running.signal);
  const second = run('code', 2, waiting.signal);
  const third = run('code', 3);
  waiting.abort();
  assert.deepEqual(await second, {status: 'cancelled'});
  assert.equal(created[0].stopped, false);
  running.abort();
  assert.deepEqual(await first, {status: 'cancelled'});
  assert.equal(created[0].stopped, true);
  assert.deepEqual(created[1].sent.map(item => item.input), ['3']);
  reply(1, {result: 30});
  assert.deepEqual(await third, {status: 'success', result: 30});
  // A late cancel of a finished calculation leaves the worker alone.
  running.abort();
  assert.equal(created[1].stopped, false);
  assert.deepEqual(await run('code', 4, running.signal), {status: 'cancelled'});
});

test('a failed worker is replaced for the next calculation', async () => {
  const {created, run, reply} = workers();
  const first = run('code', 1);
  created[0].onmessage({data: {failed: true}});
  assert.deepEqual(await first, {status: 'runtime-error'});
  assert.equal(created[0].stopped, true);
  const second = run('code', 2);
  created[1].onerror({});
  assert.deepEqual(await second, {status: 'runtime-error'});
  const third = run('code', 3);
  reply(2, {result: 1});
  assert.deepEqual(await third, {status: 'success', result: 1});
});
