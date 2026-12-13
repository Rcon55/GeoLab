import assert from 'node:assert/strict';
import {test} from 'node:test';
import {canonicalMapping, defaultPanelSettings, readSource, readWorkspace} from '../src/project/contract.ts';

const source = {
  kind: 'local', id: 'synthetic-test', name: 'Test', decimal: ',', observations: false,
  columns: [
    {name: 'Sample', reportedUnit: null, mapping: null},
    {name: 'Pressure [bar]', reportedUnit: 'bar', mapping: canonicalMapping('pressure_pa', 'bar')},
  ],
};
const panel = {id:'project-1', kind:'table', settings:{...defaultPanelSettings, field:1, min:'0', max:'150000'}};

test('project metadata keeps reported units distinct from the analytical mapping', () => {
  const restored = readSource(source);
  assert.equal(restored.decimal, ',');
  assert.equal(restored.columns[1].reportedUnit, 'bar');
  assert.deepEqual(restored.columns[1].mapping, {
    quantity: 'pressure_pa', inputUnit: 'bar', analysisUnit: 'Pa', conversion: 'geolab-units-v1',
  });
  assert.throws(() => canonicalMapping('pressure_pa', ''), /unit/);
  assert.deepEqual(readWorkspace({panels:[panel], active:panel.id, height:560}, restored),
    {panels:[panel], active:panel.id, height:560});
});

test('project metadata rejects conflicting panel references and accepts an empty workspace', () => {
  const restored = readSource(source);
  assert.throws(() => readWorkspace({panels:[panel, panel], active:panel.id, height:null}, restored), /panel ID/);
  assert.throws(() => readWorkspace({panels:[panel], active:'project-2', height:null}, restored), /active tab/);
  assert.throws(() => readWorkspace({panels:[{...panel, kind:'curve'}], active:panel.id, height:null}, restored), /Unsupported/);
  assert.deepEqual(readWorkspace({panels:[], active:null, height:null}, restored), {panels:[], active:null, height:null});
});
