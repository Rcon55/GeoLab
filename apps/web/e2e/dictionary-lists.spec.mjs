import {expect, test} from '@playwright/test';
import {click, mark, open, rockOf, table, tracks} from './picking.mjs';
import {openObject, panel, reopenSession} from './studio.mjs';

const section = (page, name) => page.getByRole('region', {name, exact: true}).filter({has: page.locator('.list-editor')});
const save = scope => scope.getByRole('button', {name: 'Save', exact: true});
const csv = (name, rows) => ({name, mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n'))});
async function dictionary(page, set) {
  await panel(page).getByRole('treeitem', {name: 'Dictionaries'}).click();
  if (!set) return;
  await page.getByRole('button', {name: 'New set'}).first().click();
  await page.getByRole('dialog').getByRole('textbox').fill(set);
  await page.getByRole('dialog').getByRole('button', {name: 'Save', exact: true}).click();
}

test('a new project starts with the lists of the set, and later they live apart', async ({page}, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({width: 1280, height: 720});
  await page.goto('/dictionary');
  await dictionary(page, 'Company');
  const rocks = section(page, 'Lithology'), horizons = section(page, 'Stratigraphy');
  await rocks.getByLabel('List: Lithology').selectOption('set');
  await rocks.getByLabel('CSV: Lithology').setInputFiles(csv('rocks.csv', ['code;name;color;pattern', 'п;Sandstone;;', 'т;Tuff;#aa3355;Crosses', 'п;Chert;;', 'x;Basalt;red;']));
  const check = page.getByRole('dialog', {name: 'Check the list: rocks.csv'});
  await expect(check).toContainText('new: 1 · with changes: 1 · the same: 0 · error: 2');
  await expect(check).toContainText('The code “п” belongs to two rocks');
  await check.getByRole('button', {name: 'Load rows: 2'}).click();
  await expect(rocks.getByLabel('Code: Sandstone')).toHaveValue('п');
  await rocks.getByLabel('Code: Clay').fill('П');
  await expect(rocks.getByRole('alert')).toContainText('The code “п” belongs to two rocks: “Sandstone” and “Clay”.');
  await expect(save(rocks)).toBeDisabled();
  await rocks.getByLabel('Code: Clay').fill('г');
  await save(rocks).click();
  // The outline is edited with buttons.
  await horizons.getByLabel('List: Stratigraphy').selectOption('set');
  await horizons.getByLabel('Add a horizon below: Lower Cretaceous').click();
  await expect(horizons.locator('input[aria-invalid=true]')).toBeFocused();
  await page.keyboard.type('Leederville');
  await horizons.getByLabel('Put inside the horizon above: Leederville').focus();
  await page.keyboard.press('Enter');
  // The button goes off, the focus stays in the row.
  await expect(horizons.getByLabel('Name: Leederville')).toBeFocused();
  await expect(horizons.locator('[data-level="1"]')).toContainText('Lower Cretaceous');
  await horizons.getByLabel('Index: Leederville').fill('Kl');
  await save(horizons).click();
  // A project without data is new, so it takes the lists. That is not unsaved work.
  await horizons.getByLabel('List: Stratigraphy').selectOption('project');
  await expect(horizons.getByLabel('Index: Leederville')).toHaveValue('Kl');

  await open(page);
  await mark(page);
  for (const depth of [1019.5, 1050.5, 1070.5]) await click(page, depth);
  await tracks(page).getByRole('button', {name: 'View', exact: true}).click();
  await click(page, 1035, true);
  await page.getByRole('listbox', {name: 'Lithology'}).getByRole('option', {name: 'т Tuff'}).click();
  await expect.poll(async () => (await rockOf(page))[0]).toMatch(/^rock-/);
  await table(page);
  await expect(tracks(page).getByLabel('Lithology: 1').locator('option:checked')).toHaveText('т Tuff');

  // A deletion asks about the beds, and the step can be taken back.
  await dictionary(page);
  await rocks.getByLabel('Delete: Tuff').click();
  const question = page.getByRole('dialog', {name: 'Delete: Tuff'});
  await expect(question.getByRole('listitem')).toHaveText(['Synthetic 1, Beds 1: 1']);
  await question.getByLabel('Replace with').selectOption({label: 'Limestone'});
  await question.getByRole('button', {name: 'Delete', exact: true}).click();
  await rocks.getByLabel('Color: Sandstone').fill('#ffee00');
  await save(rocks).click();
  await openObject(page, 'Beds 1');
  await expect.poll(async () => (await rockOf(page))[0]).toBe('limestone');
  await dictionary(page);
  await expect(rocks.getByLabel('Delete: Tuff')).toHaveCount(0);
  // The set did not change. Only the chosen difference comes back from it.
  await rocks.getByRole('button', {name: 'Take from the set…'}).click();
  const take = page.getByRole('dialog', {name: 'Take from the set'});
  await expect(take.getByRole('row').filter({hasText: 'Sandstone'})).toContainText('Color: #ffee00 → #f4d976');
  await expect(take.getByLabel('Take: Tuff')).toBeChecked();
  await page.screenshot({path: info.outputPath('take.png')});
  await take.getByRole('button', {name: 'Take', exact: true}).click();
  await expect(rocks.getByLabel('Color: Sandstone')).toHaveValue('#ffee00');
  await save(rocks).click();
  await rocks.getByRole('button', {name: 'Undo the change'}).click();
  await rocks.getByRole('button', {name: 'Undo the change'}).click();
  await expect(rocks.getByLabel('Color: Sandstone')).toHaveValue('#f4d976');
  await openObject(page, 'Beds 1');
  await expect.poll(async () => (await rockOf(page))[0]).toMatch(/^rock-/);

  // The project needs no set.
  await dictionary(page);
  await page.getByLabel('Set', {exact: true}).selectOption('');
  await openObject(page, 'Beds 1');
  await reopenSession(page);
  await openObject(page, 'Beds 1');
  await table(page);
  await expect(tracks(page).getByLabel('Lithology: 1').locator('option:checked')).toHaveText('т Tuff');
  expect(errors).toEqual([]);
});

test('a formation stands inside its series on the tracks and in the table', async ({page}, info) => {
  await open(page);
  await tracks(page).getByRole('button', {name: 'Stratigraphy', exact: true}).click();
  await tracks(page).getByRole('button', {name: 'Horizons…'}).click();
  const dialog = page.getByRole('dialog', {name: 'Horizons of the project'});
  await dialog.getByLabel('CSV: Stratigraphy').setInputFiles(csv('units.csv', ['index;name;parent', 'Kl;Leederville;K₁', 'Kx;Lost;Nowhere']));
  const check = page.getByRole('dialog', {name: 'Check the list: units.csv'});
  await expect(check).toContainText('The parent “Nowhere” is not in the list or has an error.');
  await check.getByRole('button', {name: 'Load rows: 1'}).click();
  await save(dialog).click();
  await expect(dialog).toHaveCount(0);
  const put = async (label, depth) => {
    const options = await tracks(page).getByLabel('Horizon', {exact: true}).locator('option').evaluateAll(items => items.map(item => [item.value, item.textContent.trim()]));
    await tracks(page).getByLabel('Horizon', {exact: true}).selectOption(options.find(([, text]) => text.startsWith(label))[0]);
    await tracks(page).getByLabel(/^Top of .*, m$/).fill(String(depth));
    await tracks(page).getByRole('button', {name: 'Put the top'}).click();
  };
  const row = name => tracks(page).getByRole('row').filter({hasText: name});
  await put('Kl Leederville', 1030);
  await put('J₃', 1070);
  await expect(row('K₁ Lower Cretaceous')).toContainText('from the horizons inside');
  await expect(row('K₁ Lower Cretaceous')).toContainText('40');
  await expect(tracks(page).getByLabel('Top, m: K₁ Lower Cretaceous')).toHaveValue('');
  await expect(tracks(page).locator('.strata-implied')).toHaveCount(1);
  await page.screenshot({path: info.outputPath('nested-implied.png')});
  await put('K₁', 1010);
  await expect(row('K₁ Lower Cretaceous')).toContainText('60');
  await expect(row('Kl Leederville')).toContainText('40');
  await expect(tracks(page).locator('.strata-implied')).toHaveCount(0);
  await page.screenshot({path: info.outputPath('nested.png')});
  await put('K₁', 1040);
  await expect(tracks(page).locator('.strata-warning')).toContainText('Kl at 1,030 m stands above the top of K₁ at 1,040 m, which holds it.');
  await reopenSession(page);
  await openObject(page, 'Stratigraphy');
  await tracks(page).getByRole('button', {name: 'Stratigraphy', exact: true}).click();
  await expect(tracks(page).locator('.strata-warning')).toHaveCount(1);
});
