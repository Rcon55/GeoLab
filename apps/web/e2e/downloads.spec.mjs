import {readFile} from 'node:fs/promises';
import {expect, test} from '@playwright/test';

const importer = page => page.locator('#local-import');
const localEntries = (page, name) => page.evaluate(async name => {
  const origin = await navigator.storage.getDirectory();
  const names = [];
  try {for await (const key of (await origin.getDirectoryHandle(name)).keys()) names.push(key);} catch {/* absent */}
  return names;
}, name);

async function createProject(page) {
  await page.goto('/import');
  await importer(page).getByRole('button', {name: 'Try synthetic data'}).click();
  await importer(page).getByRole('button', {name: 'Open in workspace'}).click();
  await page.getByRole('button', {name: 'Create project from dataset'}).click({timeout: 30000});
  await expect(page.getByTestId('project-dock')).toBeVisible({timeout: 30000});
}

// Safari has no save dialog. Versions before 26 also have no createWritable.
for (const writable of [true, false]) {
  test('project round trip without a save dialog, createWritable ' + writable, async ({page}) => {
    await page.addInitScript(writable => {
      window.showSaveFilePicker = undefined;
      // Close Project stays busy until its storage is removed; opening waits for that.
      const remove = FileSystemDirectoryHandle.prototype.removeEntry;
      FileSystemDirectoryHandle.prototype.removeEntry = async function (...args) {
        await new Promise(resolve => setTimeout(resolve, 300));
        return remove.apply(this, args);
      };
      if (!writable) delete FileSystemFileHandle.prototype.createWritable;
    }, writable);
    await createProject(page);
    await expect(page.locator('.project-area')).not.toContainText('unavailable');
    const download = page.waitForEvent('download');
    await page.getByRole('button', {name: 'Export project'}).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('project.geolab.duckdb');
    await expect(page.locator('.project-area > [role=status]')).toHaveText('Project file is ready. Check your browser downloads.');
    const path = await file.path();
    expect((await readFile(path)).subarray(8, 12).toString()).toBe('DUCK');
    expect(await localEntries(page, 'geolab-downloads')).toHaveLength(1);

    await page.getByRole('button', {name: 'Close project'}).click();
    await expect(page.getByTestId('project-dock')).toBeHidden();
    await expect(page.getByRole('button', {name: 'Open project'})).toBeEnabled();
    await page.getByTestId('project-file-input').setInputFiles(path);
    const dock = page.getByTestId('project-dock');
    await expect(dock).toBeVisible({timeout: 30000});
    await dock.getByRole('button', {name: 'Add tab'}).click();
    await page.getByRole('menuitem', {name: 'Table', exact: true}).click();
    await expect(page.getByTestId('project-panel-table').getByText('9 / 9 rows')).toBeVisible();
  });
}

test('failed download preparation keeps the project and removes the partial copy', async ({page}) => {
  await page.addInitScript(() => {window.showSaveFilePicker = undefined;});
  await createProject(page);
  await page.evaluate(() => {
    window.originalWrite = FileSystemWritableFileStream.prototype.write;
    FileSystemWritableFileStream.prototype.write = async () => {throw new DOMException('quota', 'QuotaExceededError');};
  });
  await page.getByRole('button', {name: 'Export project'}).click();
  await expect(page.locator('.project-area > [role=alert]')).toContainText('not enough browser storage');
  await expect(page.getByTestId('project-dock')).toBeVisible();
  expect(await localEntries(page, 'geolab-downloads')).toEqual([]);
  await page.evaluate(() => {FileSystemWritableFileStream.prototype.write = window.originalWrite;});
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: 'Export project'}).click();
  await download;
});

test('expired local download copies are removed and recent ones are kept', async ({page}) => {
  await page.goto('/import');
  await page.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('geolab-downloads', {create: true});
    for (const age of [2 * 60 * 60 * 1000, 0]) await root.getDirectoryHandle(Date.now() - age + '-synthetic', {create: true});
  });
  await page.goto('/workspace');
  await expect.poll(async () => (await localEntries(page, 'geolab-downloads')).length).toBe(1);
});

test('refused project storage is explained', async ({page}) => {
  await page.addInitScript(() => {
    navigator.storage.getDirectory = async () => {throw new DOMException('transient', 'UnknownError');};
  });
  await page.goto('/import');
  await importer(page).getByRole('button', {name: 'Try synthetic data'}).click();
  await importer(page).getByRole('button', {name: 'Open in workspace'}).click();
  await page.getByRole('button', {name: 'Create project from dataset'}).click({timeout: 30000});
  await expect(page.locator('.project-area > [role=alert]')).toContainText('Open Studio in a regular window.');
  await expect(page.getByTestId('dock-workspace')).toBeVisible();
});
