import {execFile} from 'node:child_process';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {expect} from '@playwright/test';

/** The object panel. Import is a link in it, everything else is an object of the tree. */
export const panel = page => page.getByRole('complementary', {name: /^(Objects|Объекты)$/});
// The screen of a dataset has the same name and stands below it.
export const object = (page, name) => panel(page).getByRole('treeitem', {name, exact: true}).first();
export const screenObject = (page, name) => panel(page).locator('.object-screen').getByRole('treeitem', {name, exact: true});
export const openedObject = page => panel(page).getByRole('treeitem', {selected: true});
export const openImport = page => panel(page).getByRole('link', {name: /^(Import|Импорт)$/}).click();
/** The add button of the models section. */
export const openCatalog = page => panel(page).getByRole('button', {name: 'New model', exact: true}).click();
export const openObject = (page, name) => object(page, name).click();
/** Opens the charts of a dataset from the import page, where a click in the tree opens its table. */
export const exploreDataset = (page, name) => page.locator('#local-import').getByRole('button', {name: new RegExp('^(Explore|Анализировать) ' + name.replaceAll('.', '\\.') + '$')}).click();
/** Datasets opened earlier stay mounted, so the visible workspace is the one to check. */
export const sessionDock = page => page.getByTestId('dock-workspace').filter({visible: true});
/** Settings belong to one chart and open inside its tab. */
export const settingsButton = scope => scope.getByRole('button', {name: 'Chart settings', exact: true});
export const chartSettings = scope => scope.getByRole('complementary', {name: 'Chart settings'});
export async function openSettings(scope) {
  await settingsButton(scope).click();
  return chartSettings(scope);
}
/** A menu item of an object in the tree. An open project with the same name comes first. */
export async function objectAction(page, name, action) {
  await panel(page).locator('.object-row:not(.object-screen)').getByRole('button', {name: 'Actions: ' + name, exact: true}).last().click();
  await page.getByRole('menuitem', {name: action, exact: true}).click();
}
/** Opens a submenu of the menu on the page and chooses an item in it. */
export async function submenuItem(page, menu, name) {
  // Under a menu that still moves the pointer would leave the item.
  await page.waitForTimeout(200);
  await page.getByRole('menuitem').filter({has: page.locator('.bp6-submenu-icon')}).filter({hasText: menu}).last().hover();
  await expect(page.getByRole('menu')).toHaveCount(2);
  // The submenu is placed while it opens.
  await page.waitForTimeout(200);
  await page.getByRole('menu').last().getByRole('menuitem', {name, exact: true}).click();
}
export const saveButton = page => page.getByRole('button', {name: 'Save project', exact: true});

/** Saves and, when Studio lists what the file leaves out, agrees to it. */
export async function saveProject(page, {review = false} = {}) {
  await saveButton(page).click({timeout: 30000});
  if (review) await page.getByRole('button', {name: 'Choose a file and save'}).click();
}

export async function closeProject(page) {
  await panel(page).locator('.object-project').getByRole('button', {name: /^(Actions|Действия): /}).click();
  await page.getByRole('menuitem', {name: 'Close project'}).click();
}

/** Saving goes to a file in private browser storage. Every new choice is one more file, as in the native dialog. */
export async function replaceDialog(page) {
  await page.evaluate(() => {
    window.chosenFiles = [];
    window.showSaveFilePicker = async ({suggestedName}) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('chosen-' + window.chosenFiles.length, {create: true});
      window.chosenFiles.push(suggestedName);
      return root.getFileHandle(suggestedName, {create: true});
    };
  });
}
export const projectStatus = page => page.locator('.project-area > [role=status]');
export const projectLine = page => page.locator('.project-name');
/** Content of the file that was chosen last. */
export async function chosenFile(page) {
  const [name, data] = await page.evaluate(async () => {
    const index = window.chosenFiles.length - 1, name = window.chosenFiles[index];
    const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle('chosen-' + index);
    const bytes = new Uint8Array(await (await (await directory.getFileHandle(name)).getFile()).arrayBuffer());
    let text = '';
    for (let start = 0; start < bytes.length; start += 32768) text += String.fromCharCode(...bytes.subarray(start, start + 32768));
    return [name, btoa(text)];
  });
  return {name, mimeType: 'application/octet-stream', buffer: Buffer.from(data, 'base64')};
}
export async function saveSession(page) {
  await saveButton(page).click({timeout: 30000});
  await expect(projectStatus(page)).toHaveText('Project saved.', {timeout: 60000});
}
export const openFile = (page, file) => page.getByTestId('project-file-input').setInputFiles(file);
/** Saves the session and opens the file in place of it. Everything on the page is then read from the file. */
export async function reopenSession(page) {
  await replaceDialog(page);
  await saveSession(page);
  await expect(projectLine(page)).not.toContainText('Not saved');
  await openFile(page, await chosenFile(page));
  await expect(projectStatus(page)).toHaveText('', {timeout: 60000});
  await expect(page.locator('.project-area > [role=alert]')).toHaveCount(0);
}

const driver = fileURLToPath(new URL('./project_interchange.py', import.meta.url));
/** What Core reads from a saved session. Nothing without GEOLAB_PROJECT_PYTHON. */
export async function describeInPython({buffer}) {
  if (!process.env.GEOLAB_PROJECT_PYTHON) return undefined;
  const directory = await mkdtemp(join(tmpdir(), 'geolab-session-'));
  try {
    const path = join(directory, 'session.geolab.duckdb');
    await writeFile(path, buffer);
    const {stdout} = await promisify(execFile)(process.env.GEOLAB_PROJECT_PYTHON, [driver, 'describe', path]);
    return JSON.parse(stdout);
  } finally {await rm(directory, {recursive: true, force: true});}
}
