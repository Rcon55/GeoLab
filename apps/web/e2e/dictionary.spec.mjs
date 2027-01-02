import {execFile} from 'node:child_process';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {expect, test} from '@playwright/test';
import {chosenFile, object, openFile, openImport, openObject, openSettings, projectStatus, replaceDialog, saveSession, sessionDock} from './studio.mjs';

const nativePython = process.env.GEOLAB_PROJECT_PYTHON;
const driver = fileURLToPath(new URL('./project_interchange.py', import.meta.url));
const file = (name, text) => ({name, mimeType: 'application/octet-stream', buffer: Buffer.from(text)});
const rows = Array.from({length: 40}, (_, i) => `${1000 + i} ${(10 ** (i % 4)).toFixed(1)} 0.05 2650`);
const las = ['~Version', 'VERS. 2.0 : version', 'WRAP. NO : one line', '~Well', 'NULL. -999.25 : null', 'WELL. Synthetic K : well',
  '~Curve', 'DEPT.M : Depth', 'PERM.MD : Permeability', 'RWA.OHMM : Apparent water resistivity', 'RHO.K/M3 : Density', '~A', ...rows].join('\n');
const core = 'Sample;Bulk density (g/cm3);Density\nA;2.65;2.7\nB;2.5;2.71\nC;;2.69';

test('permeability of a log and density of a table survive the file and keep their units', async ({page}) => {
  await page.goto('/import');
  const source = page.locator('#local-import'), chosen = source.locator('input[type=file]'), review = page.getByTestId('las-import');
  await chosen.setInputFiles(file('k.las', las));
  const quantity = name => review.getByRole('row').filter({has: page.getByRole('rowheader', {name, exact: true})}).getByRole('combobox');
  await expect(quantity('PERM')).toHaveValue('absolute_permeability_m2');
  // Resistivity of rock and of its water have the same unit, so the person chooses.
  await expect(quantity('RWA')).toHaveValue('');
  await quantity('RWA').selectOption({label: 'Formation water resistivity'});
  await quantity('RHO').selectOption({label: 'Bulk density'});
  await review.getByRole('button', {name: 'Add and open the logs'}).click();
  await expect(object(page, 'Synthetic K')).toBeVisible();

  await openImport(page);
  await chosen.setInputFiles(file('core.csv', core));
  await expect(source.getByLabel('Bulk density (g/cm3) quantity')).toHaveValue('bulk_density_kg_m3');
  await expect(source.getByLabel('Bulk density (g/cm3) source unit')).toHaveValue('g/cm³');
  await source.getByLabel('Density quantity', {exact: true}).selectOption('grain_density_kg_m3');
  await source.getByLabel('Density source unit', {exact: true}).selectOption('g/cm³');
  await source.getByRole('button', {name: 'Confirm and build chart'}).click();
  await expect(sessionDock(page).getByTestId('dock-panel-crossplot')).toBeVisible();

  await replaceDialog(page);
  await saveSession(page);
  const saved = await chosenFile(page);
  if (nativePython) {
    const directory = await mkdtemp(join(tmpdir(), 'geolab-dictionary-'));
    try {
      const path = join(directory, 'session.geolab.duckdb');
      await writeFile(path, saved.buffer);
      const {stdout} = await promisify(execFile)(nativePython, [driver, 'describe', path]);
      const read = JSON.parse(stdout);
      expect(read.version).toBe(3);
      expect(read.curves).toEqual({PERM: 'absolute_permeability_m2', RWA: 'water_resistivity_ohm_m', RHO: 'bulk_density_kg_m3'});
      expect(read.values).toEqual([[2650, 2700], [2500, 2710], [null, 2690]]);
    } finally {await rm(directory, {recursive: true, force: true});}
  }
  await openFile(page, saved);
  await expect(projectStatus(page)).toHaveText('', {timeout: 60000});
  await expect(page.locator('.project-area > [role=alert]')).toHaveCount(0);
  await openObject(page, 'Depth tracks 1');
  const tracks = sessionDock(page).getByTestId('dock-panel-tracks').filter({visible: true});
  await expect(tracks.getByRole('application')).toBeVisible();
  const settings = await openSettings(tracks);
  await settings.getByLabel('Add to track 1').selectOption(await settings.getByLabel('Add to track 1').getByRole('option', {name: 'PERM'}).getAttribute('value'));
  // 0.1–1000 mD is the customary scale, and only the display changes with the unit.
  await expect(settings.getByLabel('Left edge: PERM')).toHaveValue('0.1');
  await settings.getByLabel('Unit: PERM').selectOption('D');
  await expect(settings.getByLabel('Right edge: PERM')).toHaveValue('1');
});
