import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {expect} from '@playwright/test';

const require = createRequire(import.meta.url);
const core = name => readFileSync(new URL('../../../src/geolab/project_io/' + name, import.meta.url), 'utf8');
const contract = JSON.parse(core('v1.json'));
const quantities = JSON.parse(readFileSync(new URL('../../../src/geolab/units/units-v1.json', import.meta.url), 'utf8'));
let engine, files = 0;

async function connect() {
  const duckdb = require('@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs');
  const module = join(dirname(require.resolve('@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs')), 'duckdb-base.wasm');
  const database = await duckdb.createDuckDB({base: {mainModule: module}}, new duckdb.VoidLogger(), duckdb.NODE_RUNTIME);
  await database.instantiate(() => {});
  database.open({});
  return {database, connection: database.connect()};
}

/**
 * Studio no longer writes version 1 from a table, but opens files that people already have.
 * `text` is a table with semicolons. `units` gives the quantity and unit of a column.
 */
export async function v1File({name = 'core.csv', text, units = {}, decimal = '.', release, previous = false, more = [], copies = 0}) {
  const rows = text?.trim().split('\n').map(line => line.split(';')), headers = rows?.shift();
  const unitsOf = quantity => quantities.quantities[quantity];
  const source = release ? {kind: 'public', datasetId: release[0], version: release[1]} : {kind: 'local', id: 'v1-' + name, name, decimal, observations: false,
    columns: headers.map(name => {
      const [quantity, inputUnit] = units[name] ?? [];
      return {name, reportedUnit: null, mapping: quantity ? {quantity, inputUnit, analysisUnit: Object.keys(unitsOf(quantity))[0]} : null};
    })};
  const at = quantity => source.columns?.findIndex(column => column.mapping?.quantity === quantity) ?? -1;
  const known = at('porosity_fraction') >= 0 && at('absolute_permeability_m2') >= 0;
  const settings = {x: known ? at('porosity_fraction') : 0, y: known ? at('absolute_permeability_m2') : 1, field: 0, min: '', max: '', bins: 20,
    experiment: '', xSeries: '', ySeries: '', xMethod: '', yMethod: '', replicates: 'unique', page: 0};
  // Screens have no counterpart for a unit without a quantity, or for a histogram of a release.
  if (previous && !release) source.columns.find(column => !column.mapping).reportedUnit = 'text';
  const panels = [{id: 'project-first', kind: 'crossplot', settings}, ...more.map(([kind, change], index) => ({id: 'project-more-' + index, kind, settings: {...settings, ...change}})), ...previous && release ? [{id: 'project-second', kind: 'histogram', settings}] : []];
  const workspace = {panels, active: 'project-first', height: null};
  engine ??= connect();
  const {database, connection} = await engine, path = `js_buffer://v1-${++files}.duckdb`;
  const run = (sql, ...values) => {const statement = connection.prepare(sql); try {statement.query(...values);} finally {statement.close();}};
  connection.query(`ATTACH '${path}' AS project (STORAGE_VERSION 'v1.4.0')`);
  connection.query('USE project');
  connection.query(core('v1.sql'));
  run('INSERT INTO studio_project VALUES (?, ?, ?, ?)', contract.format, contract.version, JSON.stringify(source), JSON.stringify(workspace));
  for (const [index, cells] of rows?.entries() ?? []) run(`INSERT INTO studio_rows VALUES (?, [${cells.map(() => '?').join()}])`, index + 1, ...cells);
  if (copies) connection.query(`INSERT INTO studio_rows SELECT 1000 + i, (SELECT cells FROM studio_rows LIMIT 1) FROM range(${copies}) copies(i)`);
  for (const [index, {mapping}] of source.columns?.entries() ?? []) {
    if (mapping) run(core('v1-typed-field.sql'), index + 1, decimal, unitsOf(mapping.quantity)[mapping.inputUnit] / unitsOf(mapping.quantity)[mapping.analysisUnit], index);
  }
  connection.query('CHECKPOINT project');
  const bytes = database.copyFileToBuffer(path);
  connection.query('USE memory');
  connection.query('DETACH project');
  return {name: 'version-1.geolab.duckdb', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes)};
}

/** The synthetic table of the import page. */
export const demo = {name: 'Synthetic core sample', decimal: ',', text: readFileSync(new URL('../../../datasets/synthetic/explorer.csv', import.meta.url), 'utf8'),
  units: {porosity_pct: ['porosity_fraction', '%'], k_md: ['absolute_permeability_m2', 'mD'], pc_kpa: ['capillary_pressure_pa', 'kPa'], sw_pct: ['water_saturation_fraction', '%']}};
/** Opens a version 1 project in the previous window. */
export async function openV1(page, table) {
  await expect(page.getByRole('button', {name: /^(Open project|Открыть проект)$/})).toBeEnabled({timeout: 30000});
  await page.getByTestId('project-file-input').setInputFiles(await v1File({...table, previous: true}));
  await expect(page.getByTestId('project-dock')).toBeVisible({timeout: 30000});
  await page.evaluate(() => {
    if (!String(window.showSaveFilePicker).includes('[native code]')) return;
    window.showSaveFilePicker = async () => (await navigator.storage.getDirectory()).getFileHandle('version-1.geolab.duckdb', {create: true});
  });
  await expect(page.locator('.project-area > [role=status]')).toHaveText('');
}
