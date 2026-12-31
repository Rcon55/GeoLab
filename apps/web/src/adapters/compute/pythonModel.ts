import type {ModelProgress, ModelReply, ModelRequest} from './pythonModel.worker';

export type ModelOutcome<Result> =
  | {status: 'success'; result: Result}
  | {status: 'invalid-input'; message: string}
  | {status: 'runtime-error'}
  | {status: 'cancelled'};

export type ModelWorker = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;

type Task = {request: ModelRequest; done: (outcome: ModelOutcome<unknown>) => void; progress?: (progress: ModelProgress) => void};

// Calculations run one after another in one worker. Python cannot be interrupted, so cancelling a
// running calculation stops the worker, and the next one starts in a new worker.
export function createModelCompute(create: () => ModelWorker) {
  let worker: ModelWorker | undefined;
  let active: Task | undefined;
  const queue: Task[] = [];

  const stop = () => {
    worker?.terminate();
    worker = undefined;
  };
  const finish = (outcome: ModelOutcome<unknown>) => {
    const task = active;
    active = undefined;
    task?.done(outcome);
    next();
  };
  const fail = () => {
    stop();
    finish({status: 'runtime-error'});
  };
  const next = () => {
    if (active || !queue.length) return;
    active = queue.shift()!;
    try {
      if (!worker) {
        worker = create();
        worker.onerror = fail;
        worker.onmessage = ({data}: MessageEvent<ModelReply>) => {
          if ('failed' in data) return fail();
          if ('progress' in data) return active?.progress?.(data.progress);
          const output = JSON.parse(data.output) as {result: unknown} | {message: string};
          finish('message' in output
            ? {status: 'invalid-input', message: output.message}
            : {status: 'success', result: output.result});
        };
      }
      worker.postMessage(active.request);
    } catch {
      fail();
    }
  };

  return <Result>(source: string, input: unknown, signal?: AbortSignal, progress?: Task['progress']): Promise<ModelOutcome<Result>> =>
    new Promise(resolve => {
      if (signal?.aborted) return resolve({status: 'cancelled'});
      const cancel = () => {
        if (active === task) {
          stop();
          finish({status: 'cancelled'});
        } else {
          queue.splice(queue.indexOf(task), 1);
          task.done({status: 'cancelled'});
        }
      };
      const task: Task = {
        request: {source, input: JSON.stringify(input)},
        progress,
        done: outcome => {
          signal?.removeEventListener('abort', cancel);
          resolve(outcome as ModelOutcome<Result>);
        },
      };
      signal?.addEventListener('abort', cancel);
      queue.push(task);
      next();
    });
}

export const runModel = createModelCompute(
  () => new Worker(new URL('./pythonModel.worker.ts', import.meta.url), {type: 'module'}),
);
