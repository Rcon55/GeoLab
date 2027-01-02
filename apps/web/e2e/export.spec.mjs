import {readFile} from 'node:fs/promises';
import {expect, test} from '@playwright/test';
import {open, tracks} from './picking.mjs';
import {object, objectAction, openCatalog, openImport, openObject, sessionDock} from './studio.mjs';

const importer = page => page.locator('#local-import');
const noPicker = page => page.addInitScript(() => {window.showSaveFilePicker = undefined;});
/** A dialog fades in, and a picture waits for it. */
async function picture(page, path) {
  await page.waitForTimeout(400);
  await page.screenshot({path});
}
async function save(page, dialog, button = 'Save file') {
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', {name: button}).click()]);
  await expect(dialog).toBeHidden();
  return {name: download.suggestedFilename(), text: await readFile(await download.path(), 'utf8')};
}

test('curves of a well are saved as LAS that Studio reads back', async ({page}, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await noPicker(page);
  await open(page);
  await tracks(page).getByRole('button', {name: 'Export', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: 'Export well logs · Synthetic 1'});
  await expect(dialog).toContainText('Depths: 1,001');
  await dialog.getByLabel('RHOB').uncheck();
  await dialog.getByLabel('From, m').fill('1100.5');
  await expect(dialog.getByRole('alert')).toHaveText('The upper depth must be less than the lower one.');
  await expect(dialog.getByRole('button', {name: 'Save file'})).toBeDisabled();
  await dialog.getByLabel('From, m').fill('1050');
  await expect(dialog).toContainText('Depths: 501');
  await picture(page, info.outputPath('log-export.png'));
  const {name, text} = await save(page, dialog);
  expect(name).toBe('Synthetic 1.las');
  for (const line of [' STRT.M 1050 :', ' STEP.M 0.1 :', ' GR.GAPI : Gamma ray', 'Source file: well.las']) expect(text).toContain(line);
  expect(text).not.toContain('RHOB');

  await openImport(page);
  await importer(page).locator('input[type=file]').setInputFiles({name, mimeType: 'text/plain', buffer: Buffer.from(text)});
  await expect(page.getByTestId('las-import')).toContainText('1,050–1,100 m, 501 depths, 2 curves');
  expect(errors).toEqual([]);
});

test('logs leave as CSV for a Russian spreadsheet from the tree, in the dark theme', async ({page}, info) => {
  await noPicker(page);
  await open(page);
  await page.getByRole('button', {name: 'Switch to dark theme'}).click();
  await page.getByLabel('Language').selectOption('ru');
  await page.getByRole('button', {name: 'Действия: Synthetic 1', exact: true}).first().click();
  await page.getByRole('menuitem', {name: 'Экспорт в LAS или CSV…'}).click();
  const dialog = page.getByRole('dialog', {name: 'Экспорт каротажа · Synthetic 1'});
  await dialog.getByLabel('Формат файла').selectOption('csv');
  await expect(dialog.getByLabel('Десятичный разделитель')).toHaveValue(',');
  await picture(page, info.outputPath('log-export-dark.png'));
  const {name, text} = await save(page, dialog, 'Сохранить файл');
  expect(name).toBe('Synthetic 1.csv');
  const lines = text.trim().split('\r\n');
  expect(lines).toHaveLength(1002);
  expect(lines[0].replace('\uFEFF', '')).toBe('DEPT [m];GR [GAPI];RHOB [G/CC];RT [OHMM]');
  expect(lines[1]).toBe('1000;110;2,4;10');
});

test('a table leaves as plain CSV, whole from the tree or filtered from its tab', async ({page}, info) => {
  await noPicker(page);
  await page.goto('/import');
  await importer(page).locator('input[type=file]').setInputFiles({name: 'core.csv', mimeType: 'text/csv', buffer: Buffer.from('sample;Porosity [%];k [mD]\nA;12,5;3\nB;19;48\n"C;1";;310')});
  await importer(page).getByRole('button', {name: 'Confirm and build chart'}).click();
  await objectAction(page, 'core.csv', 'Export to CSV…');
  const dialog = page.getByRole('dialog', {name: 'Export to CSV · core.csv'});
  await expect(dialog).toContainText('Rows: 3, columns: 3.');
  await picture(page, info.outputPath('table-export.png'));
  const whole = await save(page, dialog);
  expect(whole.name).toBe('core.csv');
  expect(whole.text).toBe('\uFEFFsample,Porosity [%],k [mD]\r\nA,12.5,3\r\nB,19,48\r\nC;1,,310\r\n');

  await openObject(page, 'core.csv');
  const table = sessionDock(page).getByTestId('dock-panel-table').filter({visible: true});
  await table.getByRole('button', {name: 'Filters', exact: true}).click();
  await table.getByRole('button', {name: 'Add filter'}).click();
  await table.getByLabel('Filter field').selectOption('2');
  await table.getByLabel('Operator').selectOption('gte');
  await table.getByLabel('Number', {exact: true}).fill('40');
  await table.getByRole('button', {name: 'Apply filters'}).click();
  await expect(table.getByText('2 / 3 rows')).toBeVisible();
  await table.getByRole('button', {name: 'Export table'}).click();
  const own = page.getByRole('dialog', {name: 'Export table'});
  await own.getByLabel('Decimal separator').selectOption(',');
  await expect(own.getByLabel('Field separator')).toHaveValue(';');
  await picture(page, info.outputPath('table-tab-export.png'));
  expect((await save(page, own, 'Export table')).text).toBe('\uFEFFsample;Porosity [%];k [mD]\r\nB;19;48\r\n"C;1";;310\r\n');
});

test('a refused save dialog changes nothing and a failed one says why', async ({page}) => {
  await open(page);
  await page.evaluate(() => {window.showSaveFilePicker = async () => {throw new DOMException('closed', 'AbortError');};});
  await tracks(page).getByRole('button', {name: 'Export', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: 'Export well logs · Synthetic 1'}), button = dialog.getByRole('button', {name: 'Save file'});
  await button.click();
  await expect(button).toBeEnabled();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await page.evaluate(() => {window.showSaveFilePicker = async () => {throw new DOMException('Synthetic quota failure', 'QuotaExceededError');};});
  await button.click();
  await expect(dialog.getByRole('alert')).toContainText('Synthetic quota failure');
});

// Python is downloaded from the CDN for the calculation.
test('a calculated curve leaves together with the curves of the file', async ({page}) => {
  test.setTimeout(120000);
  await noPicker(page);
  await open(page);
  await openCatalog(page);
  await page.getByRole('button', {name: 'Create: Shale volume', exact: true}).click();
  const model = sessionDock(page).getByTestId('dock-panel-model').filter({visible: true});
  await model.getByLabel('Clean line, gAPI', {exact: true}).fill('35');
  await model.getByLabel('Shale line, gAPI', {exact: true}).fill('110');
  await model.getByLabel('The lines fit this interval').check();
  await expect(model.locator('.model-shale tbody td')).toHaveCount(3, {timeout: 60000});
  await expect(object(page, 'Synthetic 1')).toBeVisible();
  await objectAction(page, 'Synthetic 1', 'Export to LAS or CSV…');
  const dialog = page.getByRole('dialog', {name: 'Export well logs · Synthetic 1'});
  await expect(dialog.getByLabel('Vsh')).toBeChecked();
  const {text} = await save(page, dialog);
  expect(text).toContain(' Vsh.v/v : Shale volume, calculated · Shale volume 1');
  expect(text).toContain('Calculated curves: Shale volume 1');
  expect(text.split('\r\n').find(line => line.startsWith('1000 '))).toMatch(/^1000 110 2\.4 10 1$/);
});
