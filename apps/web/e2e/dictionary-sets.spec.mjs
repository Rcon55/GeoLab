import {readFile} from 'node:fs/promises';
import {expect, test} from '@playwright/test';
import {chosenFile, describeInPython, object, openCatalog, openFile, openImport, openObject, panel, projectStatus, replaceDialog, saveSession, sessionDock} from './studio.mjs';

const file = (name, text, mimeType = 'application/octet-stream') => ({name, mimeType, buffer: Buffer.from(text)});
const rows = Array.from({length: 40}, (_, i) => `${1000 + i} ${5 + i % 9} ${(1 + i % 4).toFixed(1)} ${20 + i} ${(10 ** (i % 3)).toFixed(1)}`);
const las = well => ['~Version', 'VERS. 2.0 : version', 'WRAP. NO : one line', '~Well', 'NULL. -999.25 : null', `WELL. ${well} : well`,
  '~Curve', 'DEPT.M : Depth', 'KP_M.% : Porosity of the company', 'RWA.OHMM : Apparent water resistivity', 'GR.GAPI : Gamma ray', 'K.MD : Permeability', '~A', ...rows].join('\n');
const page_ = page => page.locator('.dictionary');
const openDictionary = page => openObject(page, 'Dictionaries');
const row = (scope, name) => scope.getByRole('row').filter({has: scope.page().getByRole('rowheader', {name, exact: true})});
const dialog = page => page.getByRole('dialog');

async function createSet(page, name) {
  await page_(page).locator('.dictionary-head').getByRole('button', {name: 'New set'}).click();
  await dialog(page).getByLabel('Name of the set').fill(name);
  await dialog(page).getByRole('button', {name: 'Save'}).click();
  await expect(page_(page).getByLabel('Set', {exact: true}).locator('option:checked')).toContainText(name);
}
async function addMnemonic(page, quantity, name) {
  await page_(page).getByRole('button', {name: quantity, exact: true}).click();
  await page_(page).getByLabel('Name in files').fill(name);
  await page_(page).getByRole('button', {name: 'Add', exact: true}).click();
  await expect(page_(page).getByRole('button', {name: 'Remove the mnemonic ' + name})).toBeVisible();
}
async function addQuantity(page) {
  await page_(page).getByRole('button', {name: 'New quantity'}).click();
  await page_(page).getByLabel('Name', {exact: true}).fill('Porosity by our method');
  await page_(page).getByLabel('Kind of').selectOption({label: 'Porosity'});
  await page_(page).getByRole('button', {name: 'Save', exact: true}).first().click();
  await expect(page_(page).getByRole('button', {name: 'Porosity by our method'})).toBeFocused();
}
const stored = page => page_(page).getByText('Stored in this browser', {exact: false});
/** Every write is over once the newest file of the set can be read. */
const written = page => page.evaluate(() => navigator.locks.request('geolab-dictionaries', () => new Promise(resolve => setTimeout(resolve, 50))));

test('own names travel from a set to an import, a model and a project that opens without the set', async ({page, browser}) => {
  await page.goto('/dictionary');
  await createSet(page, 'Company');
  await addQuantity(page);
  await addMnemonic(page, 'Porosity by our method', 'KP_M');

  await openImport(page);
  const source = page.locator('#local-import'), review = page.getByTestId('las-import');
  await source.locator('input[type=file]').setInputFiles(file('a.las', las('Well A')));
  await expect(row(review, 'KP_M').getByRole('combobox').locator('option:checked')).toHaveText('Porosity by our method');
  await expect(row(review, 'KP_M')).toContainText('from the set');
  await expect(row(review, 'GR')).not.toContainText('from the set');
  // Cancelling forgets what was to be remembered.
  await row(review, 'RWA').getByRole('combobox').selectOption({label: 'Formation water resistivity'});
  await row(review, 'RWA').getByRole('checkbox', {name: 'Remember RWA 2'}).check();
  await review.getByRole('button', {name: 'Cancel'}).click();
  await source.locator('input[type=file]').setInputFiles(file('a.las', las('Well A')));
  await expect(row(review, 'RWA').getByRole('combobox')).toHaveValue('');
  await row(review, 'RWA').getByRole('combobox').selectOption({label: 'Formation water resistivity'});
  await row(review, 'RWA').getByRole('checkbox').check();
  await review.getByRole('button', {name: 'Add and open the logs'}).click();
  await expect(object(page, 'Well A')).toBeVisible();
  await openImport(page);
  await source.locator('input[type=file]').setInputFiles(file('b.las', las('Well B')));
  await expect(row(review, 'RWA').getByRole('combobox')).toHaveValue('water_resistivity_ohm_m');
  await expect(row(review, 'RWA')).toContainText('from the set');
  await review.getByRole('button', {name: 'Cancel'}).click();

  // A table remembers the same way, and the name does not include the unit.
  await source.locator('input[type=file]').first().setInputFiles(file('core.csv', 'Sample;Depth (m);Kp lab (%)\nA;1001;12\nB;1002;14'));
  const column = source.getByLabel('Kp lab (%) quantity');
  await column.selectOption({label: 'Porosity by our method'});
  await source.getByLabel('Kp lab (%) source unit').selectOption('%');
  await source.getByRole('checkbox', {name: 'Remember Kp lab (%)'}).check();
  await source.getByRole('button', {name: 'Add table only'}).click();
  await openDictionary(page);
  await expect(page_(page).getByRole('button', {name: 'Remove the mnemonic Kp lab'})).toBeVisible();
  await expect(page_(page).locator('.dictionary-check [role=status]')).toHaveText('Recognized: 3 of 4');

  // A model takes the kind of porosity as porosity. Its name stays the one of the person in both languages.
  await openCatalog(page);
  await page.getByRole('button', {name: 'Create: Water saturation'}).click();
  await expect(sessionDock(page).getByRole('option', {name: 'Curve of the file: KP_M, % · Porosity by our method'})).toBeAttached();
  await expect(sessionDock(page).getByRole('option', {name: 'No curve in Ω·m'})).toBeAttached();

  // Another set changes neither the data nor the project.
  await openDictionary(page);
  await page_(page).getByLabel('Set', {exact: true}).selectOption({label: 'Built-in dictionary'});
  await replaceDialog(page);
  await saveSession(page);
  const saved = await chosenFile(page), read = await describeInPython(saved);
  if (read) {
    expect(Object.values(read.own)).toEqual(['Porosity by our method']);
    expect(read.curves.KP_M).toBe(Object.keys(read.own)[0]);
    expect(read.values.map(row => row[1])).toEqual([0.12, 0.14]);
  }
  const clean = await browser.newContext(), other = await clean.newPage();
  await other.goto('/workspace');
  await expect(panel(other).getByRole('button', {name: 'Open project'})).toBeEnabled({timeout: 60000});
  await openFile(other, saved);
  await expect(projectStatus(other)).toHaveText('', {timeout: 60000});
  await expect(other.locator('.project-area > [role=alert]')).toHaveCount(0);
  await expect(object(other, 'Well A')).toBeVisible({timeout: 60000});
  await panel(other).getByLabel('Search objects').fill('KP_M');
  await expect(panel(other).getByRole('treeitem', {name: 'KP_M', exact: true})).toHaveAttribute('title', /Porosity by our method, %/);
  await panel(other).getByLabel('Search objects').fill('');
  await openDictionary(other);
  await expect(page_(other).getByLabel('Set', {exact: true}).getByRole('option')).toHaveCount(1);
  await clean.close();
});

test('a set survives a reload, moves as a file and is not overwritten by another tab', async ({page, context, browser}) => {
  await page.goto('/dictionary');
  await createSet(page, 'Company');
  await addMnemonic(page, 'Gamma ray', 'G1');
  await written(page);
  await page.reload();
  await expect(page_(page).getByRole('button', {name: 'Remove the mnemonic G1'})).toBeVisible();
  await expect(stored(page)).toContainText('not in a file yet');

  const second = await context.newPage();
  await second.goto('/dictionary');
  await expect(second.getByRole('button', {name: 'Remove the mnemonic G1'})).toBeVisible();
  await addMnemonic(page, 'Gamma ray', 'G2');
  await written(page);
  await addMnemonic(second, 'Gamma ray', 'G3');
  await expect(second.getByText('Another tab has a newer version of this set')).toBeVisible();
  await second.getByRole('button', {name: 'Read again'}).click();
  await expect(second.getByRole('button', {name: 'Remove the mnemonic G2'})).toBeVisible();
  await expect(second.getByRole('button', {name: 'Remove the mnemonic G3'})).toHaveCount(0);
  await second.close();

  await page_(page).getByRole('button', {name: 'Undo', exact: true}).click();
  await expect(page_(page).getByRole('button', {name: 'Remove the mnemonic G2'})).toHaveCount(0);
  page.on('dialog', prompt => prompt.accept());
  await page_(page).getByRole('button', {name: 'Restore the built-in entry'}).click();
  await expect(page_(page).getByText('None yet.')).toBeVisible();
  await page_(page).getByRole('button', {name: 'Undo', exact: true}).click();

  await page.evaluate(() => {delete window.showSaveFilePicker;});
  const [download] = await Promise.all([page.waitForEvent('download'), page_(page).getByRole('button', {name: 'Save to a file'}).click()]);
  expect(download.suggestedFilename()).toBe('Company.geolab-dictionary.json');
  const text = await readFile(await download.path(), 'utf8');
  await expect(stored(page)).toContainText('and in a file');
  await page_(page).locator('.dictionary-head').getByRole('button', {name: 'Delete'}).click();
  await expect(page_(page).getByLabel('Set', {exact: true}).getByRole('option')).toHaveCount(1);

  const clean = await browser.newContext(), other = await clean.newPage();
  await other.goto('/dictionary');
  const input = page_(other).getByLabel('Dictionary file');
  await input.setInputFiles(file('x.json', text.replace('"gamma_ray_gapi"', '"gamma"')));
  await expect(page_(other).getByRole('alert')).toContainText('The mnemonic “G1” names a quantity that does not exist: gamma.');
  await input.setInputFiles(file('x.json', text));
  await expect(dialog(other)).toContainText('New entries: 1');
  await dialog(other).getByRole('button', {name: 'Add', exact: true}).click();
  await expect(page_(other).getByRole('button', {name: 'Remove the mnemonic G1'})).toBeVisible();
  await addMnemonic(other, 'Gamma ray', 'G9');
  await input.setInputFiles(file('x.json', text));
  await expect(dialog(other)).toContainText('lost if you replace it: 1');
  await dialog(other).getByRole('button', {name: 'Replace “Company”'}).click();
  await expect(page_(other).getByRole('button', {name: 'Remove the mnemonic G9'})).toHaveCount(0);
  await clean.close();
});

test('without file storage a set lives until the tab closes, and the page says so', async ({page}) => {
  await page.addInitScript(() => Object.defineProperty(StorageManager.prototype, 'getDirectory', {value: () => Promise.reject(new DOMException('denied', 'SecurityError'))}));
  await page.goto('/dictionary');
  await expect(page_(page).getByText('This browser does not keep sets.', {exact: false})).toBeVisible();
  await createSet(page, 'Company');
  await addMnemonic(page, 'Gamma ray', 'G1');
});

test('the page works from the keyboard and keeps an unfinished edit when the language changes', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 720});
  await page.goto('/dictionary');
  await createSet(page, 'Company');
  await page_(page).getByLabel('Quantity or mnemonic').fill('nphi');
  await expect(page_(page).getByText('Quantities: 1')).toBeVisible();
  await page_(page).getByRole('button', {name: 'Neutron porosity'}).focus();
  await page.keyboard.press('Enter');
  await expect(page_(page).getByRole('heading', {name: 'Neutron porosity'})).toBeVisible();
  await page_(page).getByRole('button', {name: 'New quantity'}).click();
  await expect(page_(page).getByLabel('Name', {exact: true})).toBeFocused();
  await page.keyboard.type('Моя величина');
  await page.getByRole('combobox', {name: 'Language'}).selectOption('ru');
  await expect(page_(page).getByLabel('Имя', {exact: true})).toHaveValue('Моя величина');
  await expect(page_(page).getByLabel('Величина или мнемоника')).toHaveValue('nphi');
  await expect(page_(page).getByRole('button', {name: 'Нейтронная пористость'})).toBeVisible();
  // Leaving the edit asks first.
  let asked = 0;
  page.on('dialog', prompt => {asked++; return prompt.dismiss();});
  await page_(page).getByRole('button', {name: 'Нейтронная пористость'}).click();
  expect(asked).toBe(1);
  await expect(page_(page).getByLabel('Имя', {exact: true})).toHaveValue('Моя величина');
  // Nothing is cut off at the side.
  expect(await page.locator('.work-area').evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
});

test('CSV shows every wrong row before the right ones are loaded', async ({page}) => {
  await page.goto('/dictionary');
  await createSet(page, 'Company');
  const input = page_(page).getByLabel('CSV with mnemonics');
  await input.setInputFiles(file('names.csv', 'mnemonic;quantity;unit\nG1;Gamma ray;\nG2;No such thing;\nK1;absolute_permeability_m2;mD'));
  await expect(dialog(page)).toContainText('The quantity is not found.');
  await dialog(page).getByRole('button', {name: 'Cancel'}).click();
  await expect(page_(page).getByRole('button', {name: 'Save as CSV'}).first()).toBeDisabled();
  await input.setInputFiles(file('names.csv', 'mnemonic;quantity;unit\nG1;Gamma ray;\nG2;No such thing;\nK1;absolute_permeability_m2;mD'));
  await dialog(page).getByRole('button', {name: 'Load rows: 2'}).click();
  await expect(page_(page).getByRole('button', {name: 'Remove the mnemonic G1'})).toBeVisible();
  await input.setInputFiles(file('names.csv', 'a;b\n1;2'));
  await expect(dialog(page).getByRole('alert')).toContainText('needs the columns');
});
