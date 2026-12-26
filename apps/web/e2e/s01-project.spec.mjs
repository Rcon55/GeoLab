import {expect, test} from '@playwright/test';

const importer = page => page.locator('#local-import');

test('project resource failure is explained and retried with session data intact',async ({page})=>{
  await page.addInitScript(()=>{window.showSaveFilePicker=undefined;});
  let release;
  const delayed=new Promise(resolve=>{release=resolve;});
  await page.route('**/*.wasm',async route=>{await delayed;await route.abort();},{times:1});
  await page.goto('/import');
  await importer(page).getByRole('button',{name:'Try synthetic data'}).click();
  await importer(page).getByRole('button',{name:'Open in workspace'}).click();
  const area=page.locator('.project-area');
  await expect(area.getByRole('status')).toContainText('Loading local project engine resources');
  await expect(area.getByRole('button',{name:'Open project'})).toBeDisabled();
  await expect(area).toContainText('Streaming export is unavailable in this browser');
  await expect(page.getByTestId('dock-workspace')).toBeVisible();
  await page.getByLabel('Language').selectOption('ru');
  await expect(area.getByRole('status')).toContainText('Загрузка ресурсов');
  await page.getByLabel('Язык').selectOption('en');
  release();
  await expect(area).toContainText('Could not load the local project engine.');
  await page.screenshot({path:test.info().outputPath('project-engine-retry.png')});
  await area.getByRole('button',{name:'Retry'}).click();
  await expect(area.getByRole('button',{name:'Open project'})).toBeEnabled({timeout:30000});
  await expect(area.getByRole('status')).toContainText('resources ready');
  await expect(page.getByTestId('dock-workspace').locator('.chart-status')).toContainText('9 valid pairs');
  const measures=await page.evaluate(()=>performance.getEntriesByType('measure').filter(entry=>entry.name.startsWith('geolab.project.')).map(entry=>({name:entry.name,duration:entry.duration})));
  expect(measures.filter(entry=>entry.name==='geolab.project.resources')).toHaveLength(2);
});

test('picker cancellation and project storage failure preserve the active project',async ({page})=>{
  await page.addInitScript(()=>{window.showSaveFilePicker=async()=>{throw new DOMException('cancel','AbortError');};});
  await page.goto('/import');
  await importer(page).getByRole('button',{name:'Try synthetic data'}).click();
  await importer(page).getByRole('button',{name:'Open in workspace'}).click();
  await page.getByRole('button',{name:'Create project from dataset'}).click({timeout:30000});
  const dock=page.getByTestId('project-dock');
  await expect(dock).toBeVisible();
  await page.getByRole('button',{name:'Export project'}).click();
  await expect(page.locator('.project-area > [role=status]')).toHaveText('Project operation cancelled.');
  await expect(dock).toBeVisible();
  const before=await page.evaluate(async()=>{
    const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('geolab-local-projects');
    const keys=[];
    for await(const key of root.keys())keys.push(key);
    window.originalWritable=FileSystemFileHandle.prototype.createWritable;
    window.writeAttempts=0;
    FileSystemFileHandle.prototype.createWritable=async()=>{window.writeAttempts++;throw new DOMException('quota','QuotaExceededError');};
    return keys.sort();
  });
  await page.getByTestId('project-file-input').evaluate(input=>{
    for(let index=0;index<2;index++){
      const transfer=new DataTransfer();
      transfer.items.add(new File(['fixture'],'synthetic.duckdb',{type:'application/octet-stream'}));
      input.files=transfer.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }
  });
  await expect(page.locator('.project-area > [role=alert]')).toContainText('not enough browser storage');
  const after=await page.evaluate(async()=>{
    FileSystemFileHandle.prototype.createWritable=window.originalWritable;
    const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('geolab-local-projects');
    const keys=[];
    for await(const key of root.keys())keys.push(key);
    return {keys:keys.sort(),attempts:window.writeAttempts};
  });
  expect(after).toEqual({keys:before,attempts:1});
  await page.evaluate(()=>{navigator.storage.getDirectory=async()=>{throw new DOMException('denied','NotAllowedError');};});
  await page.getByTestId('project-file-input').setInputFiles({name:'synthetic.duckdb',mimeType:'application/octet-stream',buffer:Buffer.from('fixture')});
  await expect(page.locator('.project-area > [role=alert]')).toContainText('Browser denied access');
  await expect(dock).toBeVisible();
  await expect(page.getByRole('button',{name:'Open project'})).toBeEnabled();
  await page.getByLabel('Language').selectOption('ru');
  await page.evaluate(()=>{navigator.storage.getDirectory=async()=>{throw new Error('Synthetic fallback message');};});
  await page.getByTestId('project-file-input').setInputFiles({name:'synthetic.duckdb',mimeType:'application/octet-stream',buffer:Buffer.from('fixture')});
  await expect(page.locator('.project-area > [role=alert]')).toHaveText('Synthetic fallback message');
  await expect(dock).toBeVisible();
  const measures=await page.evaluate(()=>performance.getEntriesByType('measure').filter(entry=>entry.name.startsWith('geolab.project.')).map(entry=>entry.name));
  expect(measures.some(name=>name.startsWith('geolab.project.phase.'))).toBe(true);
  expect(measures.every(name=>!name.includes('synthetic'))).toBe(true);
});

test('worker startup failure permits another creation attempt',async ({page})=>{
  await page.goto('/import');
  await importer(page).getByRole('button',{name:'Try synthetic data'}).click();
  await importer(page).getByRole('button',{name:'Open in workspace'}).click();
  const create=page.getByRole('button',{name:'Create project from dataset'});
  await expect(create).toBeEnabled({timeout:30000});
  await page.evaluate(()=>{window.originalWorker=window.Worker;window.Worker=class {constructor(){throw new Error('synthetic worker failure');}};});
  await create.click();
  await expect(page.locator('.project-area > [role=alert]')).toHaveText('Could not start the local project engine.');
  await expect(page.getByTestId('dock-workspace')).toBeVisible();
  await page.evaluate(()=>{window.Worker=window.originalWorker;});
  await create.click();
  await expect(page.getByTestId('project-dock')).toBeVisible();
});
