import {expect} from '@playwright/test';

/** The object panel. Import is a link in it, everything else is an object of the tree. */
export const panel = page => page.getByRole('complementary', {name: /^(Objects|Объекты)$/});
export const object = (page, name) => panel(page).getByRole('treeitem', {name, exact: true});
export const openedObject = page => panel(page).getByRole('treeitem', {selected: true});
export const openImport = page => panel(page).getByRole('link', {name: /^(Import|Импорт)$/}).click();
export const openObject = (page, name) => object(page, name).click();
/** Datasets opened earlier stay mounted, so the visible workspace is the one to check. */
export const sessionDock = page => page.getByTestId('dock-workspace').filter({visible: true});
export const saveButton = page => page.getByRole('button', {name: 'Save project', exact: true});

/** Saves and, when Studio lists what the file leaves out, agrees to it. */
export async function saveProject(page, {review = false} = {}) {
  await saveButton(page).click({timeout: 30000});
  if (review) await page.getByRole('button', {name: 'Choose a file and save'}).click();
}

/** The first save creates the project. The native dialog is replaced by a file in private browser storage. */
export async function createProject(page) {
  await page.evaluate(() => {
    if (!String(window.showSaveFilePicker).includes('[native code]')) return;
    window.showSaveFilePicker = async () => (await navigator.storage.getDirectory())
      .getFileHandle('created.geolab.duckdb', {create: true});
  });
  await saveProject(page, {review: true});
  await expect(page.locator('.project-area > [role=status]')).toHaveText(/^(Project saved\.|Project file is ready\.)/, {timeout: 60000});
}

export async function closeProject(page) {
  await panel(page).locator('.object-project').getByRole('button', {name: /^(Actions|Действия): /}).click();
  await page.getByRole('menuitem', {name: 'Close project'}).click();
}
