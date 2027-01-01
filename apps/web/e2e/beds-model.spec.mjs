import {expect, test} from '@playwright/test';
import {click, mark, open, tracks} from './picking.mjs';
import {objectAction, openCatalog, openObject, reopenSession, sessionDock} from './studio.mjs';

// Python is downloaded from the CDN for the first calculation.
test.describe.configure({timeout: 150000});
const model = page => sessionDock(page).getByTestId('dock-panel-model').filter({visible: true});
const chart = (page, name) => sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible: true});
const field = (page, name) => model(page).getByLabel(name, {exact: true});
const reading = (page, name, bed) => tracks(page).getByLabel(`${name}: ${bed}`, {exact: true});
const outdated = page => model(page).getByText('Outdated', {exact: true});
async function create(page, title) {
  await openCatalog(page);
  await page.getByRole('button', {name: 'Create: ' + title, exact: true}).click();
  await expect(model(page).getByRole('heading', {name: title + ' 1', exact: true})).toBeVisible();
}
/** Three beds with readings of the gamma ray: near 35, 90 and 40 gAPI. Values are then set by hand. */
async function beds(page) {
  await open(page);
  await page.setViewportSize({width: 1440, height: 900});
  await mark(page);
  for (const depth of [1019.5, 1050.5, 1070.5, 1090]) await click(page, depth);
  await tracks(page).getByRole('button', {name: 'Readings', exact: true}).click();
  await tracks(page).getByText(/^Bed table/).click();
  await tracks(page).getByRole('button', {name: 'GR', exact: true}).click();
  await put(page, 'GR', 1, '45');
}
async function put(page, name, bed, value) {
  await reading(page, name, bed).fill(value);
  await reading(page, name, bed).press('Enter');
}
async function shale(page) {
  await create(page, 'Shale volume');
  await expect(field(page, 'Values from').locator('option:checked')).toHaveText('Curves, every depth');
  await field(page, 'Values from').selectOption({label: 'Readings: Beds 1'});
  await expect(model(page).getByTestId('model-beds')).toContainText('Beds in the interval: 3 of 3. Values set by hand: 1.');
  await field(page, 'Clean line, gAPI').fill('20');
  await field(page, 'Shale line, gAPI').fill('120');
  await field(page, 'The lines fit this interval').check();
  await expect(model(page)).toContainText('Calculated beds: 3.', {timeout: 60000});
}

test('shale volume by beds follows a reading that a person moves', async ({page}, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await beds(page);
  await shale(page);
  await model(page).getByRole('button', {name: 'Table of values', exact: true}).click();
  const table = chart(page, 'Table of values · Shale volume 1');
  await expect(table).toContainText('3 rows');
  // (45 − 20) / (120 − 20)
  await expect(table.getByRole('row').filter({hasText: '0.25'})).toHaveCount(1);
  await openObject(page, 'Shale volume 1');
  await model(page).getByRole('button', {name: 'Depth plot', exact: true}).click();
  const plot = chart(page, 'Depth plot · Shale volume 1');
  await expect(plot.getByRole('application')).toBeVisible();
  await expect(plot).toContainText('Vsh');
  await expect(plot).toContainText('One value for a bed, beds: 3.');
  await page.screenshot({path: info.outputPath('steps.png')});
  // The reading is changed while the page of the model is closed.
  await openObject(page, 'Depth tracks 1');
  await put(page, 'GR', 1, '95');
  await openObject(page, 'Table of values · Shale volume 1');
  await expect(table.getByRole('row').filter({hasText: '0.75'})).toHaveCount(1, {timeout: 30000});

  await reopenSession(page);
  await openObject(page, 'Shale volume 1');
  await expect(field(page, 'Values from').locator('option:checked')).toHaveText('Readings: Beds 1');
  await expect(outdated(page)).toHaveCount(0);
  // The question names the model, and its last result stays.
  page.once('dialog', dialog => {expect(dialog.message()).toContain('Shale volume 1'); void dialog.accept();});
  await objectAction(page, 'Beds 1', 'Delete');
  await expect(outdated(page)).toBeVisible();
  await expect(model(page)).toContainText('The division into beds is deleted.');
  await expect(model(page)).toContainText('Calculated beds: 3.');
  await page.getByRole('complementary', {name: 'Objects'}).getByRole('button', {name: 'Undo'}).click();
  await expect(outdated(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a chain of three models is calculated by one division', async ({page}, info) => {
  await beds(page);
  await shale(page);
  await create(page, 'Density porosity');
  // By depth the model cannot take a result by beds.
  await expect(field(page, 'Shale volume from').locator('option')).not.toContainText(['Shale volume 1']);
  await expect(model(page)).toContainText('Not in the list: models that read other values');
  await field(page, 'Values from').selectOption({label: 'Readings: Beds 1'});
  await expect(model(page)).toContainText('No readings in this division: RHOB.');
  await model(page).getByRole('button', {name: 'Take readings'}).click();
  await expect(model(page)).not.toContainText('No readings in this division');
  await field(page, 'Shale volume from').selectOption({label: 'Model: Shale volume 1'});
  await field(page, 'Rock').selectOption('sandstone');
  await field(page, 'Fluid').selectOption('fresh');
  await field(page, 'Shale density, g/cm³').fill('2.5');
  await field(page, 'The values fit this interval').check();
  await expect(model(page).locator('.model-porosity tbody td')).toHaveCount(8, {timeout: 60000});
  await expect(model(page).locator('.model-porosity tbody td').nth(3)).toHaveText('3');

  await create(page, 'Water saturation');
  await field(page, 'Values from').selectOption({label: 'Readings: Beds 1'});
  await model(page).getByRole('button', {name: 'Take readings'}).click();
  await field(page, 'Total porosity from').selectOption({label: 'Model: Density porosity 1'});
  await field(page, 'Equation').selectOption('simandoux');
  await field(page, 'Shale volume from').selectOption({label: 'Model: Shale volume 1'});
  await field(page, 'Water resistivity Rw, Ω·m').fill('0.07');
  await field(page, 'Shale resistivity, Ω·m').fill('3');
  await field(page, 'The values fit this interval').check();
  await expect(model(page).locator('.model-saturation tbody td')).toHaveCount(4, {timeout: 60000});
  await expect(model(page).locator('.model-saturation tbody td').nth(3)).toHaveText('3');
  await model(page).getByRole('button', {name: 'Pickett plot', exact: true}).click();
  await expect(chart(page, 'Pickett plot · Water saturation 1')).toContainText('3 rows');
  // Color follows shale volume, though the table of beds has other columns before it.
  await expect(chart(page, 'Pickett plot · Water saturation 1')).toContainText('Shale volume Vsh · Linear');
  await openObject(page, 'Water saturation 1');
  await model(page).getByText('Estimate Rw from a water-bearing interval').click();
  await field(page, 'Water from, m').fill('1010');
  await field(page, 'Water to, m').fill('1095');
  await field(page, 'Shale volume at most, fraction').fill('0.3');
  await model(page).getByRole('button', {name: 'Estimate', exact: true}).click();
  await expect(model(page).getByTestId('water-hint')).toContainText('Beds:', {timeout: 60000});
  await page.evaluate(() => {document.documentElement.dataset.theme = 'dark'; document.body.classList.add('bp6-dark');});
  await page.getByLabel('Language').selectOption('ru');
  await expect(model(page)).toContainText('Пластов в интервале: 3 из 3.');
  await page.screenshot({path: info.outputPath('dark.png')});
});
