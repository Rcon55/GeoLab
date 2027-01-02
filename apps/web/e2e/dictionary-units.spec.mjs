import {expect, test} from '@playwright/test';
import {chosenFile, describeInPython, object, openFile, openImport, openObject, openSettings, panel, projectStatus, replaceDialog, saveSession, sessionDock} from './studio.mjs';

const file = (name, text) => ({name, mimeType: 'application/octet-stream', buffer: Buffer.from(text)});
// Pressure grows by one unit, temperature from 20 to 59 °C.
const rows = Array.from({length: 40}, (_, i) => `${1000 + i} ${100 + i} ${20 + i} 2500`);
const las = ['~Version', 'VERS. 2.0 : version', 'WRAP. NO : one line', '~Well', 'NULL. -999.25 : null', 'WELL. Synthetic U : well',
  '~Curve', 'DEPT.M : Depth', 'PF.KGF/CM2 : Formation pressure', 'TEMP.DEGC : Temperature', 'RHOB.K/M3 : Density', '~A', ...rows].join('\n');
const core = 'Sample;PF (kgf/cm2);Temperature (°C)\nA;100;20\nB;200;100\nC;;0';
const dictionary = page => page.locator('.dictionary'), units = page => page.locator('.dictionary-units');
const row = (scope, name) => scope.getByRole('row').filter({has: scope.page().getByRole('rowheader', {name, exact: true})});

async function createUnit(page) {
  await dictionary(page).locator('.dictionary-head').getByRole('button', {name: 'New set'}).click();
  await page.getByRole('dialog').getByLabel('Name of the set').fill('Company');
  await page.getByRole('dialog').getByRole('button', {name: 'Save'}).click();
  await units(page).getByRole('button', {name: 'New unit'}).click();
  await expect(units(page).getByLabel('Symbol')).toBeFocused();
  await units(page).getByLabel('Symbol').fill('bar');
  await units(page).getByLabel('Factor', {exact: false}).fill('98066,5');
  await units(page).getByRole('button', {name: 'Save', exact: true}).click();
  await expect(dictionary(page).getByRole('alert')).toContainText('The symbol “bar” already means a unit of this dimension.');
  await units(page).getByLabel('Symbol').fill('kgf/cm²');
  await units(page).getByLabel('Other spellings', {exact: false}).fill('кгс/см2');
  await units(page).getByRole('button', {name: 'Save', exact: true}).click();
  await expect(row(units(page), 'Pressure')).toContainText('1 kgf/cm² = 98,066.5 Pa · кгс/см2');
}
const tracksOf = page => sessionDock(page).getByTestId('dock-panel-tracks').filter({visible: true});
const legend = (page, name) => tracksOf(page).locator('.track-legend').filter({hasText: name});
const system = page => page.getByLabel('Unit system').filter({visible: true});

test('an own unit and an own display system reach curves, tables and axes, and the project needs no set', async ({page, browser}) => {
  await page.goto('/dictionary');
  await createUnit(page);
  await units(page).getByLabel('Show in: Temperature').selectOption('°F');
  await units(page).getByLabel('Show in: Density').selectOption('g/cm³');
  // A quantity goes before its dimension.
  await dictionary(page).getByRole('button', {name: 'Pressure', exact: true}).click();
  await dictionary(page).getByLabel('Name in files').fill('PF');
  await dictionary(page).getByRole('button', {name: 'Add', exact: true}).click();
  await units(page).getByLabel('Show in: Pressure').selectOption('MPa');
  await dictionary(page).getByLabel('Show in', {exact: true}).selectOption('bar');

  await openImport(page);
  const source = page.locator('#local-import'), chosen = source.locator('input[type=file]').first(), review = page.getByTestId('las-import');
  await chosen.setInputFiles(file('u.las', las));
  await expect(row(review, 'PF').getByRole('combobox')).toHaveValue('pressure_pa');
  await expect(row(review, 'TEMP').getByRole('combobox')).toHaveValue('temperature_k');
  await review.getByRole('button', {name: 'Add and open the logs'}).click();
  await expect(tracksOf(page).getByRole('application')).toBeVisible();

  // The workspace starts in the units of the source.
  await expect(legend(page, 'RHOB')).toContainText('K/M3');
  const settings = await openSettings(tracksOf(page));
  const add = settings.getByLabel('Add to track 1');
  for (const name of ['PF [KGF/CM2]', 'TEMP [DEGC]']) await add.selectOption(await add.getByRole('option', {name}).getAttribute('value'));
  await expect(settings.getByLabel('Left edge: TEMP')).toHaveValue('0');
  await expect(settings.getByLabel('Right edge: TEMP')).toHaveValue('150');
  await system(page).selectOption({label: 'Own system'});
  await expect(legend(page, 'RHOB')).toContainText('1.95g/cm³2.95');
  await expect(legend(page, 'TEMP')).toContainText('32°F302');
  await expect(legend(page, 'PF')).toContainText('bar');
  await expect(settings.getByLabel('Unit: TEMP').locator('option:checked')).toHaveText('By the unit system: °F');
  // A scale is typed in the unit that is shown, and a chosen unit goes before the system.
  await settings.getByLabel('Right edge: TEMP').fill('212');
  await settings.getByLabel('Unit: PF').selectOption({label: 'kgf/cm²'});
  await expect(legend(page, 'PF')).toContainText('kgf/cm²');
  await tracksOf(page).getByRole('application').focus();
  await page.keyboard.press('ArrowDown');
  await expect(legend(page, 'TEMP').locator('output')).toHaveText('104 @ 1,020');
  await system(page).selectOption({label: 'As in the source'});
  await expect(legend(page, 'TEMP')).toContainText('0DEGC100');
  await expect(legend(page, 'PF')).toContainText('kgf/cm²');
  await system(page).selectOption({label: 'Own system'});

  await openImport(page);
  await chosen.setInputFiles(file('core.csv', core));
  await expect(source.getByLabel('PF (kgf/cm2) source unit').locator('option:checked')).toHaveText('kgf/cm²');
  await expect(source.getByLabel('Temperature (°C) source unit')).toHaveValue('°C');
  await source.getByRole('button', {name: 'Confirm and build chart'}).click();
  const crossplot = sessionDock(page).getByTestId('dock-panel-crossplot');
  await expect(crossplot).toBeVisible();
  await expect(crossplot).toContainText('PF (kgf/cm2) [bar] / Temperature (°C) [°F]');

  // A used unit keeps its factor. A new one in its place leaves open data as they were.
  await openObject(page, 'Dictionaries');
  await units(page).getByRole('button', {name: 'Change the unit kgf/cm²'}).click();
  await expect(units(page).getByLabel('Factor', {exact: false})).toBeDisabled();
  await units(page).getByRole('button', {name: 'Make a new unit instead'}).click();
  await units(page).getByLabel('Factor', {exact: false}).fill('98000');
  await units(page).getByRole('button', {name: 'Save', exact: true}).click();
  await expect(units(page)).toContainText('Open data keep 1 kgf/cm² = 98,066.5 Pa, and the set has 1 kgf/cm² = 98,000 Pa.');

  await replaceDialog(page);
  await saveSession(page);
  const saved = await chosenFile(page), read = await describeInPython(saved);
  if (read) {
    expect(read.version).toBe(3);
    expect(read.curves).toEqual({PF: 'pressure_pa', TEMP: 'temperature_k', RHOB: 'bulk_density_kg_m3'});
    expect(read.values).toEqual([[9806650, 293.15], [19613300, 373.15], [null, 273.15]]);
  }
  const clean = await browser.newContext(), other = await clean.newPage();
  await other.goto('/workspace');
  await expect(panel(other).getByRole('button', {name: 'Open project'})).toBeEnabled({timeout: 60000});
  await openFile(other, saved);
  await expect(projectStatus(other)).toHaveText('', {timeout: 60000});
  await expect(other.locator('.project-area > [role=alert]')).toHaveCount(0);
  await openObject(other, 'Depth tracks 1');
  await expect(system(other).locator('option:checked')).toHaveText('Own system');
  await expect(legend(other, 'TEMP')).toContainText('32°F212');
  await expect(legend(other, 'PF')).toContainText('kgf/cm²');
  await expect(object(other, 'Synthetic U')).toBeVisible();
  await clean.close();
});
