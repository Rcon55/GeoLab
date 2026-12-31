// Runs a Core model file in Python, away from the interface thread. Data never leave the browser:
// the only requests are downloads of the pinned Pyodide files.
export type ModelRequest = {source: string; input: string};
/** Steps of a long calculation, for models that count them. */
export type ModelProgress = {done: number; count: number};
export type ModelReply = {output: string} | {failed: true} | {progress: ModelProgress};

const runtimeBase = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
// A Core model refuses unsuitable input with ValueError. Any other error is a failure.
const bridge = `
import json, types

_geolab_models = {}

def _geolab_run(source, data, report):
    if source not in _geolab_models:
        module = types.ModuleType("geolab_model")
        exec(compile(source, "geolab_model.py", "exec"), module.__dict__)
        _geolab_models[source] = module
    data = json.loads(data)
    try:
        return json.dumps({"result": _geolab_models[source].run(data, report)}, allow_nan=False)
    except ValueError as error:
        return json.dumps({"message": str(error)})
`;

type Run = (source: string, input: string, report: (done: number, count: number) => void) => string;
let runtime: Promise<Run> | undefined;

async function load(): Promise<Run> {
  const module = await import(/* @vite-ignore */ `${runtimeBase}pyodide.mjs`);
  const python = await module.loadPyodide({indexURL: runtimeBase});
  python.runPython(bridge);
  return python.globals.get('_geolab_run') as Run;
}

self.onmessage = async ({data}: MessageEvent<ModelRequest>) => {
  let reply: ModelReply;
  try {
    reply = {output: (await (runtime ??= load()))(data.source, data.input, (done, count) => self.postMessage({progress: {done, count}}))};
  } catch {
    reply = {failed: true};
  }
  self.postMessage(reply);
};
