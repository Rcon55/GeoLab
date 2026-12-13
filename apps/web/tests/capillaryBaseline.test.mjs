import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {buildCurves, curveAxes} from '../src/curveModel.ts';

const fixture = JSON.parse(readFileSync(
  new URL('../../../datasets/fixtures/synthetic-capillary-curves.json', import.meta.url),
  'utf8',
));

const reasons = {
  'missing axis value': 'missing_axis',
  'condition mismatch': 'condition_mismatch',
  'quality excluded': 'quality_excluded',
};

test('Studio curve assembly matches the shared synthetic Core compatibility fixture', () => {
  const original = fixture.expected;
  const input = {
    results: fixture.releaseRows,
    samples: [{sample_id: original.sample}],
    experiments: [{experiment_id: original.experiment, sample_id: original.sample}],
    conditions: [],
    fluids: [],
  };
  const axes = curveAxes(input);
  const pressure = axes.find(axis => axis.property === 'capillary_pressure');
  const saturation = axes.find(axis => axis.property === 'saturation');
  const {curves} = buildCurves(input, saturation.key, pressure.key);
  assert.equal(curves.length, 1);
  const [curve] = curves;
  assert.deepEqual({
    dataset: curve.datasetId,
    version: curve.version,
    sample: curve.sampleId,
    experiment: curve.experiment,
    branch: curve.branch,
    cycle: Number(curve.cycle),
    replicate: Number(curve.replicate),
    pressureSeries: curve.ySeries,
    saturationSeries: curve.xSeries,
    steps: curve.points.map(point => [
      point.index,
      point.y?.value ?? null,
      point.x?.value ?? null,
      point.reason === null ? null : (reasons[point.reason] ?? point.reason),
    ]),
  }, original);
});
