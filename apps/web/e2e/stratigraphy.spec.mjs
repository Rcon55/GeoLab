import {expect, test} from '@playwright/test';
import {at, click, depths, drag, mark, open, plot, tracks, undo} from './picking.mjs';
import {objectAction, openImport, openObject, panel, reopenSession} from './studio.mjs';

const date = page => tracks(page).getByRole('button', {name: 'Stratigraphy', exact: true}).click();
const take = (page, name) => tracks(page).getByLabel('Horizon', {exact: true}).selectOption({value: name});
const tops = page => tracks(page).locator('.strata-top:not(.strata-ghost)').evaluateAll(items => Object.fromEntries(items.map(item => [item.dataset.unit, Number(item.dataset.depth)])));
const field = (page, name) => tracks(page).getByLabel(name, {exact: true});
const fill = async (page, name, value) => {await field(page, name).fill(value); await field(page, name).press('Enter');};

test('tops are put, dragged and removed, and the order of ages is only a warning', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await open(page);
  await mark(page);
  await click(page, 1020.4);
  await click(page, 1062);
  const beds = await depths(page);
  await date(page);
  await click(page, 1040);
  await expect(tracks(page)).toContainText('Choose a horizon in the list first.');
  await take(page, 'upper-triassic');
  await click(page, 1020.5);
  // A top takes the boundary of the bed and not the curve.
  expect(await tops(page)).toEqual({'upper-triassic': beds[0]});
  await take(page, 'lower-triassic');
  await click(page, 1049.7);
  const put = await tops(page);
  expect(Math.abs(put['lower-triassic'] - 1050)).toBeLessThan(.2);
  const row = name => tracks(page).getByRole('row').filter({hasText: name});
  await expect(row('T₂ Middle Triassic')).toContainText('not marked');
  await expect(row('T₁ Lower Triassic')).toContainText('unknown');
  await fill(page, 'Base, m: T₁ Lower Triassic', '1090');
  await expect(row('T₁ Lower Triassic')).toContainText(String(Number((1090 - put['lower-triassic']).toFixed(4))));
  // A pointer over a top moves it, past the other one too.
  await page.mouse.move(...await at(page, 1050));
  await expect(tracks(page).getByTestId('strata-layer')).toHaveCSS('cursor', 'ns-resize');
  await page.keyboard.down('Alt');
  await drag(page, 1050, 1010);
  await page.keyboard.up('Alt');
  expect(Math.abs((await tops(page))['lower-triassic'] - 1010)).toBeLessThan(.5);
  await expect(tracks(page).locator('.pick-message')).toContainText('Older above younger: T₁');
  await expect(tracks(page).locator('.strata-warning')).toContainText(/T₁ at 1,0\d\d.*T₃ at 1,0[12]\d/);
  await undo(page).click();
  expect(await tops(page)).toEqual(put);
  await expect(tracks(page).locator('.strata-warning')).toHaveCount(0);
  // A bed boundary moves later without the top.
  await mark(page);
  await drag(page, beds[0], beds[0] + 4);
  expect((await depths(page))[0]).not.toBe(beds[0]);
  expect(await tops(page)).toEqual(put);
  // Beds name their horizons.
  await tracks(page).getByText(/^Bed table/).click();
  await expect(tracks(page).getByRole('row').nth(1)).toContainText('T₃ Upper Triassic / T₁ Lower Triassic');
  expect(errors).toEqual([]);
});

test('keys put and move a top', async ({page}) => {
  await open(page);
  await date(page);
  await take(page, 'silurian');
  await plot(page).focus();
  await page.keyboard.press('Alt+Enter');
  const {silurian} = await tops(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  expect((await tops(page)).silurian).toBeCloseTo(silurian + 1.1, 3);
  await tracks(page).getByRole('checkbox', {name: 'Supposed', exact: true}).check({force: true});
  await expect(tracks(page).locator('.strata-supposed')).toHaveCount(1);
  await plot(page).focus();
  await page.keyboard.press('Delete');
  expect(await tops(page)).toEqual({});
  await page.keyboard.press('Control+z');
  await expect(tracks(page).locator('.strata-supposed')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(field(page, 'Horizon')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(tracks(page).getByRole('button', {name: 'View', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await expect(tracks(page).locator('.strata-unit')).toHaveCount(1);
});

test('two wells share one list, and the project keeps the tops', async ({page}) => {
  const las = well => ['~Version', 'VERS. 2.0 : version', 'WRAP. NO : one line', '~Well', 'NULL. -999.25 : null', `WELL. ${well} : well`, '~Curve', 'DEPT.M : Measured depth', 'GR.GAPI : Gamma ray', '~A',
    ...Array.from({length: 201}, (_, i) => `${1000 + i / 2} ${i < 80 ? 100 : 30}`)].join('\n');
  await open(page);
  await date(page);
  await take(page, 'upper-triassic');
  await click(page, 1020);
  await openImport(page);
  await page.locator('#local-import input[type=file]').setInputFiles({name: 'second.las', mimeType: 'application/octet-stream', buffer: Buffer.from(las('Synthetic 2'))});
  await expect(page.getByTestId('las-import')).toContainText('Synthetic 2');
  await page.getByTestId('las-import').getByRole('button', {name: 'Add and open the logs'}).click();
  await expect(tracks(page)).toContainText('GR');
  await date(page);
  expect(await tops(page)).toEqual({});
  await take(page, 'upper-triassic');
  await click(page, 1040);
  expect(Object.keys(await tops(page))).toEqual(['upper-triassic']);
  await tracks(page).getByRole('button', {name: 'Horizons…'}).click();
  const dialog = page.getByRole('dialog', {name: 'Horizons of the project'});
  await dialog.getByLabel('Name: Upper Triassic').fill('Lesueur');
  await dialog.getByLabel('Add a horizon below: Lesueur').click();
  await expect(dialog.getByRole('button', {name: 'Save', exact: true})).toBeDisabled();
  await dialog.locator('input[aria-invalid=true]').fill('Yalgorup');
  // Nothing leaves without a word about the wells.
  await dialog.getByLabel('Delete: Lesueur').click();
  const question = page.getByRole('dialog', {name: 'Delete: Lesueur'});
  await expect(question.getByRole('listitem')).toHaveText(['Synthetic 1', 'Synthetic 2']);
  await expect(question.getByRole('button', {name: 'Delete', exact: true})).toBeDisabled();
  await question.getByRole('button', {name: 'Cancel'}).click();
  await dialog.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(tracks(page).locator('[data-unit=upper-triassic].strata-unit')).toHaveAttribute('title', /^T₃ Lesueur/);
  await reopenSession(page);
  await expect(panel(page).getByRole('treeitem', {name: 'Stratigraphy', exact: true})).toHaveCount(2);
  await openObject(page, 'Stratigraphy');
  await expect(tracks(page).locator('[data-unit=upper-triassic].strata-unit')).toHaveAttribute('title', /^T₃ Lesueur · 1,0[12]\d/);
  // The deletion can be undone, and a file takes its tops with it.
  await objectAction(page, 'Stratigraphy', 'Delete');
  await expect(panel(page).getByRole('treeitem', {name: 'Stratigraphy', exact: true})).toHaveCount(1);
  await page.getByRole('button', {name: 'Undo', exact: true}).first().click();
  await expect(panel(page).getByRole('treeitem', {name: 'Stratigraphy', exact: true})).toHaveCount(2);
  page.once('dialog', question => {expect(question.message()).toContain('the stratigraphy'); void question.accept();});
  await objectAction(page, 'Synthetic 2', 'Remove');
  await expect(panel(page).getByRole('treeitem', {name: 'Stratigraphy', exact: true})).toHaveCount(1);
});
