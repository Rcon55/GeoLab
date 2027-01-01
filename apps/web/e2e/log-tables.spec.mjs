import {readFile} from 'node:fs/promises';
import {expect, test} from '@playwright/test';
import {click, mark, open, plot, tracks} from './picking.mjs';
import {objectAction, openObject, reopenSession, sessionDock} from './studio.mjs';

const tableOf = page => sessionDock(page).getByTestId('dock-panel-table').filter({visible: true});
const tabs = page => sessionDock(page).locator('.dock-tab');

test('a log file opens as a table of every curve by depth', async ({page}, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {window.showSaveFilePicker = undefined;});
  await open(page);
  await expect(tracks(page).getByRole('button', {name: 'Table of readings'})).toBeDisabled();
  await tracks(page).getByRole('button', {name: 'Log table'}).click();
  const table = tableOf(page);
  await expect(table).toContainText('Samples of the log file');
  for (const name of ['Depth', 'GR', 'RHOB', 'RT']) await expect(table.getByRole('columnheader').filter({hasText: name}).first()).toBeVisible();
  await expect(table).toContainText('1000.1');
  await page.screenshot({path: info.outputPath('log-table.png')});
  // The second click brings the same table, and the tree finds it too.
  await expect(tabs(page)).toHaveCount(2);
  await tracks(page).getByRole('button', {name: 'Log table'}).click();
  await expect(tabs(page)).toHaveCount(2);
  await table.getByRole('button', {name: 'Export table'}).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog', {name: 'Export table'}).getByRole('button', {name: 'Export table'}).click()]);
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv).toContain('GR [GAPI]');
  const lines = csv.trim().split('\n');
  expect(lines).toHaveLength(1002);
  expect(lines.at(-1)).toContain(';1100;');
  await reopenSession(page);
  await openObject(page, 'Table · Synthetic 1');
  await expect(tableOf(page)).toContainText('Samples of the log file');
  expect(errors).toEqual([]);
});

test('lines of readings are switched off and the table of readings opens in one click', async ({page}, info) => {
  await open(page);
  await mark(page);
  for (const depth of [1019.5, 1050.5, 1070.5]) await click(page, depth);
  const own = tracks(page), lines = own.locator('.pick-readings g'), toggle = own.getByLabel('Lines of readings');
  await own.getByRole('button', {name: 'Readings', exact: true}).click();
  await expect(toggle).toBeDisabled();
  await own.getByRole('button', {name: 'GR', exact: true}).click();
  await expect(lines).toHaveCount(1);
  const before = (await plot(page).boundingBox()).y;
  await toggle.click({force: true});
  expect((await plot(page).boundingBox()).y).toBe(before);
  await expect(lines).toHaveCount(0);
  await expect(own.locator('.pick-message')).toContainText('The lines are hidden');
  await own.getByRole('button', {name: 'View', exact: true}).click();
  await expect(toggle).not.toBeChecked();
  await expect(own.locator('.pick-bed')).toHaveCount(2);
  await own.getByRole('button', {name: 'Table of readings'}).click();
  await expect(tableOf(page)).toContainText('Taken by beds: Beds 1 · 2 beds');
  await page.screenshot({path: info.outputPath('readings-table.png')});
  // The choice stays with the tracks in the project.
  await reopenSession(page);
  await openObject(page, 'Beds 1');
  await expect(toggle).not.toBeChecked();
  await expect(lines).toHaveCount(0);
  await toggle.click({force: true});
  await expect(lines).toHaveCount(1);
  const count = await tabs(page).count();
  await objectAction(page, 'Beds 1', 'Open the table of readings');
  await expect(tableOf(page)).toContainText('Taken by beds');
  await expect(tabs(page)).toHaveCount(count);
});

test('the log table opens from the tree, in Russian and the dark theme', async ({page}, info) => {
  await open(page);
  await page.evaluate(() => {document.documentElement.dataset.theme = 'dark'; document.body.classList.add('bp6-dark');});
  await page.getByLabel('Language').selectOption('ru');
  await page.getByRole('button', {name: 'Действия: Synthetic 1', exact: true}).first().click();
  await page.getByRole('menuitem', {name: 'Открыть таблицу ГИС'}).click();
  await expect(tableOf(page)).toContainText('Замеры из файла каротажа');
  await expect(tracks(page)).toBeVisible();
  await page.screenshot({path: info.outputPath('dark.png')});
});
