import {expect, test} from '@playwright/test';
import {object, openedObject, openImport, openObject, openSettings, panel, projectLine, projectStatus, replaceDialog, saveButton, saveSession, sessionDock} from './studio.mjs';
import {v1File} from './v1.mjs';

const importer = page => page.locator('#local-import');
async function addTable(page, name, text, action = 'Add table only') {
  await importer(page).getByLabel('Local data file').setInputFiles({name, mimeType: 'text/csv', buffer: Buffer.from(text)});
  // The earlier file stays on the page until the new one is read.
  await expect(importer(page).locator('.import-file')).toContainText(name);
  await importer(page).getByRole('button', {name: action, exact: true}).click();
}
const core = 'phi_pct;k_md;note\n12;3,2;a\n19;48;b\n25;310;c';

test('the tree works from the keyboard, finds fields and keeps its state through a language change', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 720});
  await page.goto('/import');
  await addTable(page, 'core.csv', core);
  await addTable(page, 'other.csv', 'rhob;gr\n1;2\n2;4');
  const tree = page.getByRole('tree', {name: 'Project objects'});
  await expect(tree.locator('[tabindex="0"][role=treeitem]')).toHaveCount(1);
  const data = object(page, 'Data');
  await data.focus();
  await data.press('ArrowDown');
  await expect(object(page, 'core.csv')).toBeFocused();
  await expect(object(page, 'core.csv')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowRight');
  await expect(object(page, 'core.csv')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(object(page, 'phi_pct')).toBeFocused();
  await expect(object(page, 'phi_pct')).toHaveAccessibleDescription('Porosity, %');
  await expect(object(page, 'note')).toHaveAccessibleDescription('No unit declared');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('o');
  await expect(object(page, 'other.csv')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(object(page, 'other.csv')).toBeFocused();
  await expect(openedObject(page)).toHaveAccessibleName('Table 1');
  await page.keyboard.press('End');
  await expect(object(page, 'Dictionaries')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(data).toBeFocused();

  const search = page.getByRole('searchbox', {name: 'Search objects'});
  await search.fill('gr');
  await expect(tree.getByRole('treeitem')).toHaveCount(3);
  await expect(object(page, 'gr')).toBeVisible();
  await page.getByLabel('Language').selectOption('ru');
  await expect(object(page, 'gr')).toBeVisible();
  await search.or(page.getByRole('searchbox', {name: 'Поиск объектов'})).fill('');
  await expect(object(page, 'phi_pct')).toBeVisible();
  await expect(object(page, 'gr')).toHaveCount(0);
  await expect(openedObject(page)).toHaveAccessibleName('Таблица 1');
  await expect(object(page, 'Капиллярная лаборатория')).toBeVisible();
});

test('charts stay as they were left when several datasets are visited', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 720});
  await page.goto('/import');
  await addTable(page, 'core.csv', core, 'Confirm and build chart');
  const dock = sessionDock(page);
  const surface = dock.locator('.chart-surface').first();
  // Both axis titles are inside the window without scrolling.
  await expect(surface).toBeInViewport({ratio: 1});
  expect(await page.evaluate(() => {
    const area = document.querySelector('main');
    return [area.scrollHeight - area.clientHeight, document.documentElement.scrollHeight - innerHeight];
  })).toEqual([0, 0]);
  await dock.getByRole('checkbox', {name: /Log₁₀ Y/}).uncheck();
  await dock.getByRole('button', {name: 'Add tab'}).click();
  await page.getByRole('menuitem', {name: 'Histogram', exact: true}).click();
  await openImport(page);
  await addTable(page, 'other.csv', 'rhob;gr\n1;2\n2;4', 'Confirm and build chart');
  await expect(dock.getByRole('tab')).toHaveCount(1);
  await openObject(page, 'Crossplot 1');
  await expect(dock.getByRole('tab')).toHaveCount(2);
  await expect(dock.getByRole('checkbox', {name: /Log₁₀ Y/})).not.toBeChecked();
  await expect(surface.locator('canvas').first()).toBeVisible();

  // Long chart settings scroll inside and do not stretch the chart.
  const before = (await dock.locator('.dock-layout').boundingBox()).height;
  await openSettings(page);
  await expect.poll(async () => Math.abs((await dock.locator('.dock-layout').boundingBox()).height - before)).toBeLessThanOrEqual(1);
});

test('a project is named, marked and saved again to the same file', async ({page}) => {
  await page.goto('/workspace');
  await expect(saveButton(page)).toBeDisabled();
  await expect(page.getByRole('button', {name: 'Open project', exact: true})).toBeEnabled({timeout: 30000});
  await expect(saveButton(page)).toHaveAccessibleDescription('Import data or open a project to save it.');
  await page.getByRole('button', {name: 'Try a synthetic example'}).click();
  await importer(page).getByRole('button', {name: 'Confirm and build chart'}).click();
  await expect(projectLine(page)).toContainText('New project');
  await expect(projectLine(page)).toContainText('Not saved');
  await page.evaluate(() => {window.showSaveFilePicker = async () => {throw new DOMException('cancel', 'AbortError');};});
  await saveButton(page).click();
  await expect(projectStatus(page)).toHaveText('Project operation cancelled.');
  await expect(page.locator('.project-area > [role=alert]')).toHaveCount(0);

  // A file that cannot be written leaves the session open and marked.
  await page.evaluate(() => {window.showSaveFilePicker = async () => ({createWritable: async () => {throw new DOMException('denied', 'NotAllowedError');}});});
  await saveButton(page).click();
  await expect(page.locator('.project-area > [role=alert]')).toContainText('Browser denied access', {timeout: 30000});
  await expect(projectLine(page)).toContainText('Not saved');
  await expect(sessionDock(page)).toBeVisible();

  await replaceDialog(page);
  await saveSession(page);
  await expect(projectLine(page)).not.toContainText('Not saved');
  await sessionDock(page).getByLabel('X axis').selectOption({label: 'pc_kpa'});
  await expect(projectLine(page)).toContainText('Not saved');
  await saveSession(page);
  await expect(projectLine(page)).not.toContainText('Not saved');
  expect(await page.evaluate(() => window.chosenFiles)).toEqual(['project.geolab.duckdb']);

  // Another program wrote to the file after that.
  await page.waitForTimeout(20);
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory(), handle = await (await root.getDirectoryHandle('chosen-0')).getFileHandle(window.chosenFiles[0]);
    const writer = await handle.createWritable();
    await writer.write('other');
    await writer.close();
  });
  page.once('dialog', dialog => {expect(dialog.message()).toContain('changed by another program'); void dialog.dismiss();});
  await saveButton(page).click();
  await expect(projectStatus(page)).toHaveText('Project operation cancelled.');
  const actions = async name => {
    await page.getByRole('button', {name: 'Project actions'}).click();
    await page.getByRole('menuitem', {name, exact: true}).click();
  };
  await actions('Save as…');
  await expect(projectStatus(page)).toHaveText('Project saved.', {timeout: 30000});
  expect(await page.evaluate(() => window.chosenFiles)).toHaveLength(2);

  await sessionDock(page).getByLabel('X axis').selectOption({label: 'porosity_pct'});
  await expect(projectLine(page)).toContainText('Not saved');
  page.once('dialog', dialog => void dialog.dismiss());
  await actions('New project');
  await expect(object(page, 'Synthetic core sample')).toBeVisible();
  page.once('dialog', dialog => void dialog.accept());
  await actions('New project');
  await expect(page.getByTestId('workspace-empty')).toBeVisible();
  await expect(object(page, 'Synthetic core sample')).toHaveCount(0);
  await expect(projectLine(page)).toHaveCount(0);
});

test('a project opens from any object and a broken file leaves the open object in place', async ({page}) => {
  await page.goto('/import');
  await addTable(page, 'core.csv', core);
  await openObject(page, 'Capillary Lab');
  await expect(page.getByRole('button', {name: 'Open project', exact: true})).toBeEnabled();
  const file = (name, buffer) => ({name, mimeType: 'application/octet-stream', buffer});
  await page.getByRole('button', {name: 'Collapse object panel'}).click();
  await page.getByTestId('project-file-input').setInputFiles(file('broken.duckdb', Buffer.from('broken')));
  // The collapsed panel opens to show the error.
  await expect(page.locator('.project-area > [role=alert]')).toBeVisible();
  await expect(openedObject(page)).toHaveAccessibleName('Capillary Lab');
  await page.getByTestId('project-file-input').setInputFiles(await v1File({text: 'a;b\n1;2\n3;4', previous: true}));
  await expect(page.getByTestId('project-dock')).toBeVisible({timeout: 30000});
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(openedObject(page)).toHaveAccessibleDescription('Project');
});

test('a dataset with a subset is removed from the tree only with consent, and the width is remembered', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/import');
  await addTable(page, 'core.csv', core, 'Confirm and build chart');
  const dock = sessionDock(page);
  await dock.getByRole('button', {name: 'New subset', exact: true}).click();
  await dock.getByRole('button', {name: 'Create subset'}).click();
  const remove = async () => {
    await panel(page).locator('.object-local').getByRole('button', {name: 'Actions: core.csv'}).click();
    await page.getByRole('menuitem', {name: 'Remove'}).click();
  };
  page.once('dialog', dialog => {expect(dialog.message()).toContain('charts and tables: 1, subsets: 1.'); void dialog.dismiss();});
  await remove();
  await expect(object(page, 'core.csv')).toBeVisible();
  await expect(panel(page).locator('.object-subset')).toHaveCount(1);
  page.once('dialog', dialog => void dialog.accept());
  await remove();
  await expect(object(page, 'core.csv')).toHaveCount(0);
  await expect(page.getByTestId('workspace-empty')).toBeVisible();

  const separator = page.getByRole('separator', {name: 'Resize object panel'});
  await separator.press('End');
  await expect(separator).toHaveAttribute('aria-valuenow', '420');
  await separator.press('ArrowLeft');
  await page.reload();
  await expect(separator).toHaveAttribute('aria-valuenow', '400');
  expect((await panel(page).boundingBox()).width).toBe(400);
});
