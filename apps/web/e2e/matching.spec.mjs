import {expect, test} from '@playwright/test';
import {at, click, drag, open, plot, tracks, undo} from './picking.mjs';
import {object, objectAction, openImport, openObject, reopenSession} from './studio.mjs';

const match = page => tracks(page).getByRole('button', {name: 'Depth match', exact: true}).click();
const name = (page, curve) => tracks(page).getByRole('button', {name: curve, exact: true});
const ties = page => tracks(page).locator('.match-tie:not(.match-ghost)').evaluateAll(items => items.map(item => ({depth: Number(item.dataset.depth), shift: Number(item.dataset.shift)})));
const layer = page => tracks(page).getByTestId('match-layer');
const headings = (page, curve) => tracks(page).locator('.track-legend').filter({has: page.getByRole('button', {name: curve, exact: true})});

test('a curve follows its ties, and linked curves move together', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await open(page);
  await match(page);
  await tracks(page).getByLabel('Reference').selectOption({label: 'RHOB'});
  await expect(name(page, 'RHOB')).toBeDisabled();
  // Nothing is chosen yet, so a click only explains what to do.
  await click(page, 1030);
  await expect(tracks(page)).toContainText('Click the name of a curve or of core above its track first.');
  await name(page, 'GR').click();
  await tracks(page).getByRole('button', {name: 'Link RT with the chosen curves'}).click();
  const before = await plot(page).boundingBox();
  await click(page, 1030);
  expect((await ties(page))[0].shift).toBe(0);
  await page.mouse.move(...await at(page, 1030));
  await expect(layer(page)).toHaveCSS('cursor', 'ns-resize');
  await drag(page, 1030, 1036, {release: false});
  await expect(tracks(page).locator('.reading-label')).toContainText(/shift \+[56]/);
  await page.mouse.up();
  // The tracks stay under the pointer.
  expect(await plot(page).boundingBox()).toEqual(before);
  const [first] = await ties(page);
  expect(Math.abs(first.shift - 6)).toBeLessThan(.5);
  for (const curve of ['GR', 'RT']) await expect(headings(page, curve)).toContainText(/Shifted by \+[56]/);
  // A second tie starts on the moved curve, and the first one does not move with it.
  await click(page, 1070);
  await drag(page, 1070, 1064);
  const two = await ties(page);
  expect(two[0]).toEqual(first);
  expect(Math.abs(two[1].shift)).toBeLessThan(.6);
  // A tie brought to its neighbour disappears, and undo returns it.
  await drag(page, two[1].depth, two[0].depth);
  await expect(tracks(page).locator('.match-tie:not(.match-ghost)')).toHaveCount(1);
  await undo(page).click();
  await expect(tracks(page).locator('.match-tie:not(.match-ghost)')).toHaveCount(2);
  // An unlinked curve keeps its place and goes its own way.
  await tracks(page).getByRole('button', {name: 'Unlink RT', exact: true}).click();
  await plot(page).focus();
  await tracks(page).getByText(/^Ties: 2/).click();
  await tracks(page).getByLabel('After matching, m: 1').fill('1040');
  await tracks(page).getByLabel('After matching, m: 1').press('Enter');
  await expect.poll(async () => (await ties(page))[0].depth).toBe(1040);
  await expect(headings(page, 'GR')).toContainText(/\+(9|10)/);
  await expect(headings(page, 'RT')).not.toContainText(/\+(9|10)/);
  // A curve with ties of its own is linked only after a warning.
  page.once('dialog', dialog => {expect(dialog.message()).toBe('Already matched: RT. Replace their ties with those of GR?'); void dialog.dismiss();});
  await name(page, 'RT').click({modifiers: ['Control']});
  await expect(name(page, 'RT')).toHaveAttribute('aria-pressed', 'false');
  page.once('dialog', dialog => void dialog.accept());
  await tracks(page).getByRole('button', {name: 'Link RT with the chosen curves'}).click();
  await expect(headings(page, 'RT')).toContainText(/\+(9|10)/);
  // A tie cannot pass its neighbour.
  await tracks(page).getByLabel('After matching, m: 1').fill('1090');
  await tracks(page).getByLabel('After matching, m: 1').press('Enter');
  await expect(tracks(page).getByLabel('After matching, m: 1')).toHaveValue('1040');
  expect(errors).toEqual([]);
});

test('keys place and move a tie, and the match can be switched off', async ({page}) => {
  await open(page);
  await match(page);
  await name(page, 'GR').press('Enter');
  await plot(page).focus();
  await page.keyboard.press('Enter');
  const [{depth}] = await ties(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  expect((await ties(page))[0].depth).toBeCloseTo(depth + 1.1, 3);
  await tracks(page).getByRole('switch', {name: 'Apply the match'}).or(tracks(page).getByLabel('Apply the match')).first().uncheck({force: true});
  await expect(tracks(page).locator('.match-tie')).toHaveCount(0);
  await expect(headings(page, 'GR')).not.toContainText('Shifted by');
  await plot(page).focus();
  await page.keyboard.press('Enter');
  await expect(tracks(page)).toContainText('The match is switched off. Switch it on to change it.');
  await tracks(page).getByLabel('Apply the match').check({force: true});
  await plot(page).focus();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(name(page, 'GR')).toHaveAttribute('aria-pressed', 'false');
});

test('readings use the match, models warn, and the project keeps it', async ({page}) => {
  await open(page);
  await match(page);
  await name(page, 'GR').click();
  await click(page, 1030);
  await drag(page, 1030, 1040);
  await tracks(page).getByRole('button', {name: 'Bed boundaries'}).click();
  for (const depth of [1023, 1027, 1035, 1055]) await click(page, depth);
  await tracks(page).getByRole('button', {name: 'Readings', exact: true}).click();
  await name(page, 'GR').click();
  await tracks(page).getByText(/^Bed table/).click();
  await expect(tracks(page)).toContainText('Readings are taken at the depths after matching.');
  // Shale ends at 1020 m in the file and now at 1030 m.
  const value = bed => tracks(page).getByLabel(`GR: ${bed}`, {exact: true});
  await expect.poll(async () => Math.abs(Number(await value(1).inputValue()) - 110)).toBeLessThan(3);
  await reopenSession(page);
  await expect(object(page, 'Depth match')).toBeVisible();
  await openObject(page, 'Depth match');
  await expect(headings(page, 'GR').or(tracks(page).locator('.track-legend').filter({hasText: 'GR'})).first()).toContainText(/Shifted by \+(9|10)/);
  // The deletion can be undone.
  await objectAction(page, 'Depth match', 'Delete');
  await expect(object(page, 'Depth match')).toHaveCount(0);
  await expect(tracks(page)).not.toContainText('Shifted by');
  await page.getByRole('button', {name: 'Undo', exact: true}).first().click();
  await expect(tracks(page)).toContainText('Shifted by');
  await page.getByRole('button', {name: 'New model', exact: true}).click();
  await page.getByRole('button', {name: 'Create: Shale volume', exact: true}).click();
  await expect(page.getByText('This file has a depth match.')).toBeVisible();
});

test('core moves by intervals of recovery and keeps its source depths', async ({page}) => {
  await open(page);
  await openImport(page);
  const source = page.locator('#local-import');
  const rows = [[1030, 12], [1031, 14], [1032, 18], [1060, 20], [1061, 22]].map(([depth, value], index) => `A${index};S-1;${depth};${value}`);
  await source.locator('input[type=file]').setInputFiles({name: 'core.csv', mimeType: 'text/csv', buffer: Buffer.from(['Sample;Well;Depth (m);Porosity', ...rows].join('\n'))});
  await expect(source.locator('.import-file')).toContainText('core.csv');
  for (const [column, quantity, unit] of [['Depth (m)', 'depth_m', 'm'], ['Porosity', 'porosity_fraction', '%']]) {
    await source.getByLabel(column + ' quantity').selectOption(quantity);
    await source.getByLabel(column + ' source unit').selectOption(unit);
  }
  await source.getByRole('button', {name: 'Confirm and build chart'}).click();
  await openObject(page, 'Depth tracks 1');
  await tracks(page).getByRole('button', {name: 'Show core'}).click();
  const form = tracks(page).getByRole('form', {name: 'Core of this well'});
  await form.getByLabel('Well in the core dataset').selectOption('S-1');
  await form.getByRole('button', {name: 'Confirm and show core'}).click();
  await match(page);
  await name(page, 'Core: Porosity').click();
  await expect(tracks(page).locator('.match-run')).toHaveCount(2);
  await drag(page, 1031, 1041);
  const shifts = () => tracks(page).locator('.match-run').evaluateAll(items => items.map(item => Number(item.dataset.shift)));
  const [moved, still] = await shifts();
  expect(Math.abs(moved - 10)).toBeLessThan(.6);
  expect(still).toBe(0);
  await tracks(page).getByText(/^Core intervals: 2/).click();
  await expect(tracks(page).getByRole('region', {name: 'Core intervals'})).toContainText('1030–1032');
  await tracks(page).getByLabel('Shift, m: 2').fill('-1.5');
  await tracks(page).getByLabel('Shift, m: 2').press('Enter');
  expect((await shifts())[1]).toBe(-1.5);
  await tracks(page).getByLabel('Divide at a depth of the source, m').fill('1030.5');
  await tracks(page).getByRole('button', {name: 'Divide', exact: true}).click();
  await expect(tracks(page).locator('.match-run')).toHaveCount(3);
  await expect(tracks(page)).toContainText('Shifted by −1.5');
});
