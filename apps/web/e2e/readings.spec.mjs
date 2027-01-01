import {readFile} from 'node:fs/promises';
import {expect, test} from '@playwright/test';
import {at, click, drag, mark, open, plot, tracks, undo} from './picking.mjs';
import {object, objectAction, openObject, panel, reopenSession, sessionDock} from './studio.mjs';

const take = page => tracks(page).getByRole('button', {name: 'Readings', exact: true}).click();
const value = (page, name, bed) => tracks(page).getByLabel(`${name}: ${bed}`, {exact: true});
const cell = (page, name, bed) => tracks(page).locator('.bed-reading').filter({has: page.getByLabel(`${name}: ${bed}`, {exact: true})});
/** Page position of a value of the gamma ray in the first track, whose scale goes from 0 to 150 gAPI. */
async function gamma(page, depth, reading, tracksCount) {
  const [, y] = await at(page, depth), box = await plot(page).boundingBox(), left = 64 + 86, wide = (box.width - left) / tracksCount;
  return [box.x + left + reading / 150 * (wide - 6), y];
}
async function start(page) {
  await open(page);
  await mark(page);
  for (const depth of [1019.5, 1050.5, 1070.5, 1090]) await click(page, depth);
  await take(page);
  await tracks(page).getByText(/^Bed table/).click();
}

/** A gesture whose events all come before the page has drawn any of them, as after a pause of the browser. */
const burst = (page, layer, points) => tracks(page).getByTestId(layer).evaluate((node, points) => points.forEach(([x, y], index) =>
  node.dispatchEvent(new PointerEvent(index === 0 ? 'pointerdown' : index === points.length - 1 ? 'pointerup' : 'pointermove', {bubbles: true, pointerId: 1, pointerType: 'mouse', button: index && index < points.length - 1 ? -1 : 0, buttons: index < points.length - 1 ? 1 : 0, clientX: x, clientY: y}))), points);
test('a quick drag is kept even when nothing was drawn on the way', async ({page}) => {
  await start(page);
  const own = tracks(page), count = await own.locator('.track-heading[role=group]').count();
  await own.getByRole('button', {name: 'GR', exact: true}).click();
  const computed = Number(await value(page, 'GR', 1).inputValue()), from = await gamma(page, 1035, computed, count), to = await gamma(page, 1035, 60, count);
  await burst(page, 'reading-layer', [from, [(from[0] + to[0]) / 2, from[1]], to, to]);
  await expect.poll(async () => Math.abs(Number(await value(page, 'GR', 1).inputValue()) - 60)).toBeLessThan(1.5);
  await own.getByRole('button', {name: 'Bed boundaries', exact: true}).click();
  const [x, top] = await at(page, 1050.5), [, base] = await at(page, 1058);
  await burst(page, 'pick-layer', [[x, top], [x, (top + base) / 2], [x, base], [x, base]]);
  await expect.poll(async () => Number(await own.getByLabel('Base, m: 1').inputValue())).toBeGreaterThan(1055);
});

test('a reading moves to the sides and does not have to lie on the curve', async ({page}, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await start(page);
  const own = tracks(page), count = await own.locator('.track-heading[role=group]').count();
  await expect(own).toContainText('Click the name of a curve above its track');
  await own.getByRole('button', {name: 'GR', exact: true}).click();
  const computed = Number(await value(page, 'GR', 1).inputValue());
  expect(Math.abs(computed - 35)).toBeLessThan(1);
  await expect(cell(page, 'GR', 1)).toContainText(/n = 29\d/);
  // Over the line the pointer turns into a horizontal arrow.
  await page.mouse.move(...await gamma(page, 1035, computed, count));
  await expect(own.getByTestId('reading-layer')).toHaveCSS('cursor', 'ew-resize');
  await page.mouse.down();
  await page.mouse.move(...await gamma(page, 1040, 20, count), {steps: 5});
  await expect(own.locator('.reading-label')).toContainText(/by hand · mean 3[45]/);
  await page.screenshot({path: info.outputPath('drag.png')});
  await page.mouse.up();
  expect(Math.abs(Number(await value(page, 'GR', 1).inputValue()) - 20)).toBeLessThan(1.5);
  await expect(cell(page, 'GR', 1)).toContainText(/By hand · mean 3[45]/);
  await expect(own.locator('.reading-manual')).toHaveCount(1);
  // The neighbours stay as they were.
  expect(Math.abs(Number(await value(page, 'GR', 2).inputValue()) - 90)).toBeLessThan(1);
  // A moved boundary leaves the value and says so.
  await own.getByLabel('Base, m: 1').fill('1045');
  await own.getByLabel('Base, m: 1').press('Enter');
  const chosen = await value(page, 'GR', 1).inputValue();
  await cell(page, 'GR', 1).getByRole('button', {name: 'Boundaries changed'}).click();
  await expect(own.getByRole('button', {name: 'Boundaries changed'})).toHaveCount(0);
  expect(await value(page, 'GR', 1).inputValue()).toBe(chosen);
  // Keys move it on, a double click returns the value from samples, and undo brings the person's value back.
  await page.mouse.click(...await gamma(page, 1035, Number(chosen), count));
  await plot(page).focus();
  await page.keyboard.press('Shift+ArrowRight');
  const moved = Number(await value(page, 'GR', 1).inputValue());
  expect(moved - Number(chosen)).toBeGreaterThan(5);
  await page.mouse.dblclick(...await gamma(page, 1035, moved, count));
  await expect(cell(page, 'GR', 1)).not.toContainText('By hand');
  await undo(page).click();
  await expect(value(page, 'GR', 1)).toHaveValue(String(moved));
  // Escape during a drag changes nothing.
  await page.mouse.move(...await gamma(page, 1035, moved, count));
  await page.mouse.down();
  await page.mouse.move(...await gamma(page, 1035, 120, count), {steps: 3});
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(value(page, 'GR', 1)).toHaveValue(String(moved));
  expect(errors).toEqual([]);
});

test('methods, the inset and thin beds are told in the table', async ({page}, info) => {
  await start(page);
  const own = tracks(page), count = await own.locator('.track-heading[role=group]').count();
  await own.getByRole('button', {name: 'All curves of the tracks'}).click();
  await expect(own.getByLabel('Way to read: RT')).toHaveValue('geometric');
  await expect(own.getByLabel('Way to read: GR')).toHaveValue('mean');
  await own.getByLabel('Way to read: GR').selectOption({label: 'Minimum'});
  expect(Number(await value(page, 'GR', 1).inputValue())).toBeLessThan(32.1);
  await own.getByLabel('Inset, m').fill('9,9');
  await own.getByLabel('Inset, m').press('Enter');
  await expect(cell(page, 'GR', 2)).toContainText('n = 2');
  await own.getByLabel('Inset, m').fill('12,5');
  await own.getByLabel('Inset, m').press('Enter');
  await expect(value(page, 'GR', 2)).toHaveValue('');
  await expect(cell(page, 'GR', 2)).toContainText('The bed is thinner than two insets.');
  // A click puts a reading where there is none, and a number can be typed.
  await page.mouse.click(...await gamma(page, 1060, 75, count));
  expect(Math.abs(Number(await value(page, 'GR', 2).inputValue()) - 75)).toBeLessThan(1.5);
  await value(page, 'RT', 2).fill('3,3');
  await value(page, 'RT', 2).press('Enter');
  await expect(cell(page, 'RT', 2)).toContainText('By hand');
  await page.screenshot({path: info.outputPath('table.png')});
  await value(page, 'RT', 2).fill('');
  await value(page, 'RT', 2).press('Enter');
  await expect(cell(page, 'RT', 2)).not.toContainText('By hand');
  await own.getByRole('button', {name: 'RT', exact: true}).click();
  await expect(value(page, 'RT', 2)).toHaveCount(0);
});

test('readings feed charts, a file and the project', async ({page}, info) => {
  test.setTimeout(120000);
  await page.addInitScript(() => {window.showSaveFilePicker = undefined;});
  await start(page);
  const own = tracks(page), dock = sessionDock(page);
  await expect(own.getByRole('button', {name: 'Crossplot', exact: true})).toBeDisabled();
  for (const name of ['GR', 'RHOB']) await own.getByRole('button', {name, exact: true}).click();
  await value(page, 'GR', 2).fill('77');
  await value(page, 'GR', 2).press('Enter');
  await own.getByRole('button', {name: 'Crossplot', exact: true}).click();
  const crossplot = dock.getByTestId('dock-panel-crossplot').filter({visible: true});
  await expect(crossplot).toContainText('Taken by beds: Beds 1 · 3 beds');
  await expect(crossplot.locator('canvas').first()).toBeVisible();
  await page.screenshot({path: info.outputPath('crossplot.png')});
  await own.getByRole('button', {name: 'Table of readings'}).click();
  const table = dock.getByTestId('dock-panel-table').filter({visible: true});
  await expect(table).toContainText('GR: way');
  await expect(table).toContainText('By hand');
  await table.getByRole('button', {name: 'Export table'}).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog', {name: 'Export table'}).getByRole('button', {name: 'Export table'}).click()]);
  const csv = await readFile(await download.path(), 'utf8');
  for (const part of ['GR [GAPI]', 'GR: way', 'GR: depth samples', 'By hand', 'Inset [m]', '77']) expect(csv).toContain(part);
  // A new boundary gives a new row at once.
  await own.getByLabel('New boundary, m').fill('1095');
  await own.getByRole('button', {name: 'Add boundary'}).click();
  await expect(table).toContainText('4 beds');

  await reopenSession(page);
  await openObject(page, 'Beds 1');
  await take(page);
  await tracks(page).getByText(/^Bed table/).click();
  await expect(value(page, 'GR', 2)).toHaveValue('77');
  await openObject(page, 'Table · Beds 1');
  await expect(sessionDock(page).getByTestId('dock-panel-table').filter({visible: true})).toContainText('4 beds');
  // Charts of readings leave with the beds after consent and come back with them.
  page.once('dialog', dialog => {expect(dialog.message()).toContain('Charts and tables of its readings: 2'); void dialog.accept();});
  await objectAction(page, 'Beds 1', 'Delete');
  await expect(object(page, 'Table · Beds 1')).toHaveCount(0);
  await panel(page).getByRole('button', {name: 'Undo'}).click();
  await expect(object(page, 'Table · Beds 1')).toBeVisible();
  await expect(object(page, 'Crossplot · Beds 1')).toBeVisible();
});

test('readings keep their place in the dark theme and in Russian', async ({page}, info) => {
  await start(page);
  await tracks(page).getByRole('button', {name: 'All curves of the tracks'}).click();
  await value(page, 'GR', 1).fill('12.5');
  await value(page, 'GR', 1).press('Enter');
  await page.evaluate(() => {document.documentElement.dataset.theme = 'dark';});
  await page.getByLabel('Language').selectOption('ru');
  await expect(value(page, 'GR', 1)).toHaveValue('12.5');
  await expect(cell(page, 'GR', 1)).toContainText('Вручную · среднее');
  await page.screenshot({path: info.outputPath('dark.png')});
});
