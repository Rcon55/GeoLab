import {expect, test} from '@playwright/test';
import {at, click, depths, drag, lines, mark, near, open, plot, rockOf, table, tracks, undo} from './picking.mjs';
import {object, objectAction, openObject, panel, reopenSession} from './studio.mjs';

test('boundaries are added, snapped, dragged, merged and brought back', async ({page}, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await open(page);
  await expect(lines(page)).toHaveCount(0);
  await expect(panel(page).getByText('Interpretation')).toHaveCount(0);
  await mark(page);
  // The boundary goes to the step of the gamma ray.
  await click(page, 1019.5);
  await click(page, 1050.6);
  expect(await depths(page)).toEqual([1019.95, 1049.95]);
  await expect(object(page, 'Beds 1')).toBeVisible();
  // Away from a step, and with Alt also near it, the place of the pointer counts.
  await page.keyboard.down('Alt');
  await click(page, 1069.3);
  await page.keyboard.up('Alt');
  near(await depths(page), [1019.95, 1049.95, 1069.3], .2);

  // Over a boundary the pointer turns into a vertical arrow, and no boundary is added.
  await page.mouse.move(...await at(page, 1050));
  await expect(tracks(page).getByTestId('pick-layer')).toHaveCSS('cursor', 'ns-resize');
  await click(page, 1050);
  await expect(lines(page)).toHaveCount(3);
  await drag(page, 1049.95, 1060);
  near(await depths(page), [1019.95, 1060, 1069.3], 1.2);
  await undo(page).click();
  near(await depths(page), [1019.95, 1049.95, 1069.3]);

  // Brought to the neighbour and back before release, nothing disappears.
  await drag(page, 1049.95, 1069.3, {release: false});
  await expect(tracks(page).locator('.pick-merge')).toHaveCount(2);
  await expect(tracks(page)).toContainText('Release to merge');
  await page.screenshot({path: info.outputPath('merge.png')});
  await page.mouse.move(...await at(page, 1040), {steps: 3});
  await page.mouse.up();
  await expect(lines(page)).toHaveCount(3);
  await undo(page).click();
  await drag(page, 1049.95, 1069.3);
  near(await depths(page), [1019.95, 1069.3], .2);
  await plot(page).focus();
  await page.keyboard.press('Control+z');
  near(await depths(page), [1019.95, 1049.95, 1069.3]);
  await page.keyboard.press('Control+Shift+z');
  await expect(lines(page)).toHaveCount(2);

  // Escape lets go of a boundary.
  const before = await depths(page);
  await drag(page, 1019.95, 1040, {release: false});
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await depths(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test('a boundary can be dragged past the edge of the view', async ({page}) => {
  await open(page);
  await mark(page);
  await click(page, 1019.5);
  await tracks(page).getByLabel('From, m').fill('1010');
  await tracks(page).getByLabel('To, m').fill('1030');
  await tracks(page).getByRole('button', {name: 'Show interval'}).click();
  await drag(page, 1019.95, 1029.8, {release: false});
  await expect.poll(async () => (await depths(page))[0]).toBeGreaterThan(1034);
  await page.mouse.up();
  const [depth] = await depths(page);
  await tracks(page).getByRole('button', {name: 'Whole well'}).click();
  expect(await depths(page)).toEqual([depth]);
});

test('rocks are chosen in the column for one bed and for several', async ({page}, info) => {
  await open(page);
  await mark(page);
  for (const depth of [1019.5, 1050.5, 1070.5, 1085]) await click(page, depth);
  await expect(tracks(page).locator('.pick-bed')).toHaveCount(3);
  await tracks(page).getByRole('button', {name: 'View', exact: true}).click();
  const list = page.getByRole('listbox', {name: 'Lithology'});
  await click(page, 1035, true);
  await list.getByRole('option', {name: 'Sandstone'}).click();
  expect(await rockOf(page)).toEqual(['sandstone', '', '']);
  await expect(lines(page)).toHaveCount(4);
  await expect(list).toHaveCount(0);

  await click(page, 1035, true);
  await page.keyboard.down('Shift');
  await click(page, 1078, true);
  await page.keyboard.up('Shift');
  await expect(list).toContainText('3 beds');
  await page.screenshot({path: info.outputPath('rocks.png')});
  await list.getByRole('option', {name: 'Limestone'}).click();
  expect(await rockOf(page)).toEqual(['limestone', 'limestone', 'limestone']);
  await plot(page).focus();
  await page.keyboard.press('Control+z');
  expect(await rockOf(page)).toEqual(['sandstone', '', '']);

  // A rock of the user.
  await click(page, 1060, true);
  await list.getByRole('option', {name: 'Edit the list of rocks…'}).click();
  const dialog = page.getByRole('dialog', {name: 'Rocks of the project'});
  await expect(dialog.getByRole('button', {name: 'Delete: Sandstone'})).toBeDisabled();
  await dialog.getByRole('button', {name: 'Add a rock'}).click();
  await expect(dialog.getByRole('button', {name: 'Save'})).toBeDisabled();
  await dialog.getByLabel('Name: 11').fill('Tuff');
  await dialog.getByLabel('Pattern: Tuff').selectOption('crosses');
  await dialog.getByRole('button', {name: 'Save'}).click();
  await click(page, 1060, true);
  await list.getByRole('option', {name: 'Tuff'}).click();
  await expect(tracks(page).locator('.pick-bed').nth(1)).toHaveText('Tuff');
});

test('the keyboard and the table do everything the mouse does', async ({page}) => {
  await open(page);
  await mark(page);
  const own = tracks(page), snap = own.getByLabel('Snap to');
  await snap.selectOption({label: 'Nothing'});
  await plot(page).focus();
  await page.keyboard.press('Enter');
  const [first] = await depths(page);
  await page.keyboard.press('ArrowDown');
  expect((await depths(page))[0]).toBeCloseTo(first + .1, 3);
  await page.keyboard.press('Delete');
  await expect(lines(page)).toHaveCount(0);
  await table(page);
  for (const depth of ['1010', '1020,5', '1030']) {
    await own.getByLabel('New boundary, m').fill(depth);
    await own.getByRole('button', {name: 'Add boundary'}).click();
  }
  expect(await depths(page)).toEqual([1010, 1020.5, 1030]);
  await own.getByLabel('Name: 2').fill('B');
  await own.getByLabel('Note: 2').fill('core');
  await own.getByLabel('Lithology: 2').selectOption({label: 'Coal'});
  // A boundary cannot pass its neighbour.
  await own.getByLabel('Base, m: 1').fill('1031');
  await own.getByLabel('Base, m: 1').press('Enter');
  await expect(own.getByLabel('Base, m: 1')).toHaveValue('1020.5');
  await own.getByLabel('Base, m: 1').fill('1022');
  await own.getByLabel('Base, m: 1').press('Enter');
  await expect(own.getByLabel('Top, m: 2')).toHaveValue('1022');
  await own.getByRole('button', {name: 'Delete the top boundary: 2'}).click();
  await expect(own).toContainText('Removed with its name and note: B.');
  await undo(page).click();
  await expect(own.getByLabel('Note: 2')).toHaveValue('core');
  // Escape leaves the tool, and dragging chooses an interval again.
  await plot(page).focus();
  await page.keyboard.press('Escape');
  await expect(own.getByRole('button', {name: 'View', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await drag(page, 1040, 1060);
  await expect(lines(page)).toHaveCount(0);
  near([Number(await own.getByLabel('From, m').inputValue()), Number(await own.getByLabel('To, m').inputValue())], [1040, 1060], .6);
});

test('beds live in the object panel and come back from the project', async ({page}, info) => {
  test.setTimeout(120000);
  await open(page);
  await mark(page);
  for (const depth of [1019.5, 1050.5, 1070.5]) await click(page, depth);
  await click(page, 1035, true);
  await page.getByRole('listbox', {name: 'Lithology'}).getByRole('option', {name: 'Dolomite'}).click();
  await objectAction(page, 'Beds 1', 'Make a copy');
  await openObject(page, 'Beds 2');
  await table(page);
  await tracks(page).getByLabel('Name: 1').fill('Second');
  await tracks(page).getByLabel('Name: 1').press('Enter');
  await openObject(page, 'Beds 1');
  await expect(tracks(page).getByLabel('Name: 1')).toHaveValue('');
  await openObject(page, 'Beds 2');
  const before = await depths(page);
  await reopenSession(page);
  await openObject(page, 'Beds 2');
  expect(await depths(page)).toEqual(before);
  expect(await rockOf(page)).toEqual(['dolomite', '']);
  await expect(tracks(page).locator('.pick-bed').first()).toHaveText('Second');
  await objectAction(page, 'Beds 2', 'Delete');
  await expect(object(page, 'Beds 2')).toHaveCount(0);
  await panel(page).getByRole('button', {name: 'Undo'}).click();
  await expect(object(page, 'Beds 2')).toBeVisible();
  // Both divisions leave with the log, after consent.
  page.once('dialog', dialog => {expect(dialog.message()).toContain('divisions into beds: 2'); void dialog.accept();});
  await objectAction(page, 'Synthetic 1', 'Remove');
  await expect(panel(page).getByText('Interpretation')).toHaveCount(0);
});

test('dark theme and Russian keep the marks', async ({page}, info) => {
  await open(page);
  await mark(page);
  for (const depth of [1019.5, 1050.5, 1070.5, 1090]) await click(page, depth);
  for (const [depth, rock] of [[1035, 'Sandstone'], [1060, 'Mudstone'], [1080, 'Limestone']]) {
    await click(page, depth, true);
    await page.getByRole('listbox', {name: 'Lithology'}).getByRole('option', {name: rock}).click();
  }
  const before = await depths(page);
  await page.screenshot({path: info.outputPath('light.png')});
  await page.evaluate(() => {document.documentElement.dataset.theme = 'dark';});
  await page.getByLabel('Language').selectOption('ru');
  await expect(tracks(page).locator('.pick-bed').first()).toHaveText('Песчаник');
  expect(await depths(page)).toEqual(before);
  await expect(tracks(page).getByRole('button', {name: 'Границы пластов'})).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({path: info.outputPath('dark.png')});
});
