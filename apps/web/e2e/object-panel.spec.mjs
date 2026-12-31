import {expect, test} from '@playwright/test';
import {closeProject, createProject, object, openedObject, openImport, openObject, panel, saveButton, saveProject, sessionDock} from './studio.mjs';

const importer = page => page.locator('#local-import');
async function addTable(page, name, text, action = 'Add table only') {
  await importer(page).getByLabel('Local data file').setInputFiles({name, mimeType: 'text/csv', buffer: Buffer.from(text)});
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
  await expect(openedObject(page)).toHaveAccessibleName('other.csv');
  await page.keyboard.press('End');
  await expect(object(page, 'Hydrostatic pressure')).toBeFocused();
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
  await expect(openedObject(page)).toHaveAccessibleName('other.csv');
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
  await openObject(page, 'core.csv');
  await expect(dock.getByRole('tab')).toHaveCount(2);
  await dock.getByRole('tab', {name: /Crossplot 1/}).click();
  await expect(dock.getByRole('checkbox', {name: /Log₁₀ Y/})).not.toBeChecked();
  await expect(surface.locator('canvas').first()).toBeVisible();

  // Long chart settings scroll inside and do not stretch the chart.
  const before = (await dock.locator('.dock-layout').boundingBox()).height;
  await dock.getByRole('button', {name: 'Restore chart settings'}).click();
  await expect.poll(async () => Math.abs((await dock.locator('.dock-layout').boundingBox()).height - before)).toBeLessThanOrEqual(1);
});

test('the first save names what the file leaves out, and cancelling changes nothing', async ({page}) => {
  await page.goto('/workspace');
  await expect(saveButton(page)).toBeDisabled();
  await expect(page.getByRole('button', {name: 'Open project', exact: true})).toBeEnabled({timeout: 30000});
  await expect(saveButton(page)).toHaveAccessibleDescription('Import data or open a project to save it.');
  await page.getByRole('button', {name: 'Try a synthetic example'}).click();
  await importer(page).getByRole('button', {name: 'Confirm and build chart'}).click();
  const dock = sessionDock(page);
  await dock.locator('details.workspace-subsets > summary').click();
  await dock.getByRole('button', {name: 'New subset', exact: true}).click();
  await dock.getByRole('button', {name: 'Create subset'}).click();
  await page.evaluate(() => {window.showSaveFilePicker = async () => {throw new DOMException('cancel', 'AbortError');};});
  await saveButton(page).click();
  const review = page.getByRole('dialog', {name: 'Save project'});
  await expect(review.getByRole('listitem')).toHaveText([/Charts, tables and selection categories/, 'Subsets']);
  await review.getByRole('button', {name: 'Choose a file and save'}).click();
  await expect(page.locator('.project-area > [role=status]')).toHaveText('Project operation cancelled.');
  await expect(page.locator('.project-area > [role=alert]')).toHaveCount(0);
  await expect(panel(page).locator('.object-project')).toHaveCount(0);
  await expect(dock.getByRole('list', {name: 'Subsets'}).getByRole('listitem')).toHaveCount(1);

  // The project exists but the file could not be written: it stays open and is marked.
  await page.evaluate(() => {window.showSaveFilePicker = async () => ({createWritable: async () => {throw new DOMException('denied', 'NotAllowedError');}});});
  await saveProject(page, {review: true});
  await expect(page.locator('.project-area > [role=alert]')).toContainText('Browser denied access', {timeout: 30000});
  const project = panel(page).locator('.object-project').getByRole('treeitem');
  await expect(project).toHaveAccessibleDescription('Project · Not saved');
  await expect(page.getByTestId('project-dock')).toBeVisible();
  await page.evaluate(() => {window.showSaveFilePicker = async () => (await navigator.storage.getDirectory()).getFileHandle('second.duckdb', {create: true});});
  await saveProject(page);
  await expect(page.locator('.project-area > [role=status]')).toHaveText('Project saved.', {timeout: 30000});
  await expect(project).toHaveAccessibleDescription('Project');
  await page.getByTestId('project-dock').getByRole('button', {name: 'Add tab'}).click();
  await page.getByRole('menuitem', {name: 'Histogram', exact: true}).click();
  await expect(project).toHaveAccessibleDescription('Project · Not saved');
});

test('a project opens from any object and a broken file leaves the open object in place', async ({page}) => {
  await page.goto('/import');
  await addTable(page, 'core.csv', core);
  await createProject(page);
  const bytes = await page.evaluate(async () => {
    const file = await (await (await navigator.storage.getDirectory()).getFileHandle('created.geolab.duckdb')).getFile();
    return Array.from(new Uint8Array(await file.arrayBuffer()));
  });
  await closeProject(page);
  await expect(panel(page).locator('.object-project')).toHaveCount(0);
  await openObject(page, 'Capillary Lab');
  await expect(page.getByRole('button', {name: 'Open project', exact: true})).toBeEnabled();
  const file = (name, buffer) => ({name, mimeType: 'application/octet-stream', buffer});
  await page.getByRole('button', {name: 'Collapse object panel'}).click();
  await page.getByTestId('project-file-input').setInputFiles(file('broken.duckdb', Buffer.from('broken')));
  // The collapsed panel opens to show the error.
  await expect(page.locator('.project-area > [role=alert]')).toBeVisible();
  await expect(openedObject(page)).toHaveAccessibleName('Capillary Lab');
  await page.getByTestId('project-file-input').setInputFiles(file('core.duckdb', Buffer.from(bytes)));
  await expect(page.getByTestId('project-dock')).toBeVisible({timeout: 30000});
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(openedObject(page)).toHaveAccessibleDescription('Project');
});

test('a dataset with a subset is removed from the tree only with consent, and the width is remembered', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/import');
  await addTable(page, 'core.csv', core, 'Confirm and build chart');
  const dock = sessionDock(page);
  await dock.locator('details.workspace-subsets > summary').click();
  await dock.getByRole('button', {name: 'New subset', exact: true}).click();
  await dock.getByRole('button', {name: 'Create subset'}).click();
  const remove = async () => {
    await page.getByRole('button', {name: 'Actions: core.csv'}).click();
    await page.getByRole('menuitem', {name: 'Remove'}).click();
  };
  page.once('dialog', dialog => {expect(dialog.message()).toContain('corrections and subsets'); void dialog.dismiss();});
  await remove();
  await expect(object(page, 'core.csv')).toBeVisible();
  await expect(dock.getByRole('list', {name: 'Subsets'}).getByRole('listitem')).toHaveCount(1);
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
