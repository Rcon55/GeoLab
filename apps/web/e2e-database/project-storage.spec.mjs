import {readFileSync} from 'node:fs';
import {expect, test} from '@playwright/test';

const sharedFixture = JSON.parse(readFileSync(new URL('../../../tests/fixtures/local_project_v1.json', import.meta.url), 'utf8'));

test('opens portable Core data with the browser adapter and no Studio schema parsing', async ({page}) => {
  await page.goto('/workspace');
  await expect(page.getByRole('button', {name:'Open project'})).toBeEnabled({timeout:30000});
  const output = await page.evaluate(async fixture => {
    const {BrowserProjectFile} = await import('/src/adapters/project/database.ts');
    const payload = '{"unknownToCurrentStudio":{"schema":7}}';
    const project = await BrowserProjectFile.create(fixture.source,
      fixture.rows.map(([id, cells]) => [String(id), cells]), fixture.observations.map(row => row.map(String)),
      payload);
    try {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle('portable.geolab.duckdb', {create:true});
      await project.storage.export((await import('/src/adapters/browserFiles.ts')).fileTarget(handle));
      const reopened = await BrowserProjectFile.openStaged((await BrowserProjectFile.stage(await handle.getFile())).storage);
      try {
        const raw = await reopened.query('SELECT ordinal, cells FROM studio_rows ORDER BY ordinal');
        const values = await reopened.query('SELECT ordinal, field, value, status FROM studio_values ORDER BY ordinal');
        const observations = await reopened.query('SELECT * FROM studio_observations ORDER BY ordinal');
        return {
          unit: reopened.source.columns[0].reportedUnit, payload: reopened.workspacePayload,
          rows: raw.toArray().map(row => [Number(row.ordinal), Array.from(row.cells)]),
          values: values.toArray().map(row => [Number(row.ordinal), row.field, row.value, row.status]),
          observations: observations.toArray().map(row => [Number(row.ordinal), row.experiment, row.series, row.method,
            row.branch, Number(row.step), row.conditions, row.replicate]),
        };
      } finally {await reopened.storage.dispose();}
    } finally {await project.storage.dispose();}
  }, sharedFixture);
  expect(output.rows).toEqual(sharedFixture.rows);
  expect(output.values).toEqual(sharedFixture.values);
  expect(output.observations).toEqual(sharedFixture.observations);
  expect(output.unit).toBe('bar');
  expect(output.payload).toBe('{"unknownToCurrentStudio":{"schema":7}}');
});

test('validates version and layout and cleans up aborted staging without replacing the workspace', async ({page}) => {
  // This scenario creates and reopens several disk-backed fixtures in one browser session.
  test.setTimeout(90_000);
  await page.goto('/workspace');
  await expect(page.getByRole('button', {name:'Open project'})).toBeEnabled({timeout:30000});
  const fixtures = await page.evaluate(async () => {
    const {StudioProject} = await import('/src/project/database.ts');
    const {canonicalMapping} = await import('/src/project/contract.ts');
    const root = await navigator.storage.getDirectory();
    const project = await StudioProject.createFromRows({
      kind:'local', id:'synthetic-errors', name:'Synthetic storage checks', decimal:',', observations:false,
      // A unit without a quantity keeps the project in the previous window.
      columns:[{name:'Pressure', reportedUnit:'bar', mapping:canonicalMapping('pressure_pa', 'bar')}, {name:'Note', reportedUnit:'text', mapping:null}],
    }, [['1,5', ''], ['0', ''], ['', ''], ['bad', '']]);
    const bytes = async name => {
      const handle = await root.getFileHandle(name, {create:true});
      await project.storage.export((await import('/src/adapters/browserFiles.ts')).fileTarget(handle));
      return Array.from(new Uint8Array(await (await handle.getFile()).arrayBuffer()));
    };
    try {
      const mapped = (await project.query('SELECT value, status FROM studio_values ORDER BY ordinal')).toArray()
        .map(row => [row.value, row.status]);
      await project.setMapping(0, canonicalMapping('pressure_pa', 'kPa'));
      const remapped = (await project.query('SELECT value, status FROM studio_values ORDER BY ordinal')).toArray()
        .map(row => [row.value, row.status]);
      const valid = await bytes('valid.duckdb');
      await project.query('UPDATE studio_project SET version = 3');
      const future = await bytes('future.duckdb');
      await project.query('UPDATE studio_project SET version = 1, workspace = ?', [
        JSON.stringify({...project.workspace, active:'project-missing'}),
      ]);
      const broken = await bytes('broken.duckdb');
      const definition = project.workspace.panels[0];
      await project.query('UPDATE studio_project SET workspace = ?', [JSON.stringify({
        ...project.workspace, panels:[{...definition, kind:'table', settings:{...definition.settings, min:'invalid'}}],
      })]);
      return {valid, future, broken, queryFailure:await bytes('query-failure.duckdb'), mapped, remapped};
    } finally {await project.storage.dispose();}
  });
  expect(fixtures.mapped).toEqual([[150000,'valid'], [0,'valid'], [null,'missing'], [null,'invalid']]);
  expect(fixtures.remapped).toEqual([[1500,'valid'], [0,'valid'], [null,'missing'], [null,'invalid']]);
  async function open(name) {
    await page.getByTestId('project-file-input').setInputFiles({
      name:name + '.geolab.duckdb', mimeType:'application/octet-stream', buffer:Buffer.from(fixtures[name]),
    });
  }
  await open('valid');
  const heading = page.getByRole('heading', {name:'Synthetic storage checks'});
  await expect(heading).toBeVisible();
  const alert = page.locator('.project-area > [role=alert]');
  await open('future');
  await expect(alert).toContainText('Unsupported Studio project version: 3');
  await expect(heading).toBeVisible();
  await open('broken');
  await expect(alert).toContainText('Invalid project active tab.');
  await expect(heading).toBeVisible();
  await open('queryFailure');
  await expect(alert).toContainText('Enter a valid numerical range.');
  await expect(heading).toBeVisible();
  await page.evaluate(() => {
    const original = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = function (...args) {
      if (this.name === 'project.duckdb') {
        FileSystemFileHandle.prototype.createWritable = original;
        throw new DOMException('Test quota', 'QuotaExceededError');
      }
      return original.apply(this, args);
    };
  });
  await open('valid');
  await expect(alert).toContainText('There is not enough browser storage for this project.');
  await expect(heading).toBeVisible();
  await page.evaluate(() => {
    const original = Blob.prototype.arrayBuffer;
    let delayNext = true;
    Blob.prototype.arrayBuffer = function (...args) {
      if (!delayNext) return original.apply(this, args);
      delayNext = false;
      Blob.prototype.arrayBuffer = original;
      return new Promise(resolve => setTimeout(resolve, 750)).then(() => original.apply(this, args));
    };
  });
  await open('valid');
  await page.getByRole('button', {name:'Cancel'}).click();
  await expect(page.getByRole('button', {name:'Open project'})).toBeEnabled();
  await expect(heading).toBeVisible();
  const stagedCount = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle('geolab-local-projects');
    let count = 0;
    for await (const _ of directory.keys()) count++;
    return count;
  });
  expect(stagedCount).toBe(1);
  await open('valid');
  await expect(page.getByRole('button', {name:'Open project'})).toBeEnabled();
  await expect(heading).toBeVisible();
});

test('bounds crossplot results and can retry after DuckDB runs out of managed memory', async ({page}) => {
  await page.goto('/workspace');
  await expect(page.getByRole('button', {name:'Open project'})).toBeEnabled({timeout:30000});
  const result = await page.evaluate(async () => {
    const {StudioProject} = await import('/src/project/database.ts');
    const {defaultPanelSettings} = await import('/src/project/contract.ts');
    const {projectPointLimit, projectPoints} = await import('/src/project/queries.ts');
    const mapping = {quantity:'unitless', inputUnit:'', analysisUnit:''};
    const project = await StudioProject.createFromRows({
      kind:'local', id:'synthetic-limit', name:'Synthetic point limit', decimal:'.', observations:false,
      columns:['X', 'Y'].map(name => ({name, reportedUnit:null, mapping})),
    }, Array.from({length:100000}, (_, index) => [String(index), String(index * 2)]));
    try {
      const {projectInput,readDiskWindow}=await import('/src/project/pairWindow.ts');
      const {createQuery}=await import('/src/workspace/tableAdapter.ts');
      const {schema,pairing}=projectInput(project,project.source,defaultPanelSettings);
      const axis=index=>({field:schema.fields[index].ref,domain:'normalized',scale:'linear'});
      const query={version:1,table:createQuery(schema),pairing,displayLimit:projectPointLimit,x:axis(0),y:axis(1)};
      const bins={scale:'axis',bins:10,size:20,density:false};
      const request={query,page:0,mx:bins,my:bins,histX:true,histY:true,color:-1,group:-1};
      const disk={project,source:project.source,settings:defaultPanelSettings};
      const read=signal=>readDiskWindow(disk,request,signal);
      const cancelled=new AbortController();
      const stale=read(cancelled.signal).catch(error=>error.name);
      cancelled.abort();
      const status=await stale;
      await project.query("SET memory_limit = '1 MiB'");
      let error = '';
      try {await read(new AbortController().signal);}
      catch (cause) {error = String(cause);}
      await project.query("SET memory_limit = '512 MiB'");
      const current=await read(new AbortController().signal);
      const sums=[current.marginals.x,current.marginals.y].map(bins=>bins.reduce((sum,bin)=>sum+bin.count,0));
      const recovered = await projectPoints(project, project.source, defaultPanelSettings, false);
      return {error, status, sums, total:current.counts.eligible, displayed:current.points.length, count:recovered.points.length, more:recovered.more, first:recovered.points[0]};
    } finally {await project.storage.dispose();}
  });
  expect(result.error).toMatch(/out of memory/i);
  expect(result).toMatchObject({status:'AbortError',sums:[100000,100000],total:100000,displayed:5000});
  expect(result.count).toBe(5000);
  expect(result.more).toBe(true);
  expect(result.first).toMatchObject({xId:'1', yId:'1', x:0, y:0});
});

test('a session file keeps cells that hold the separators of the stored text', async ({page}) => {
  await page.goto('/workspace');
  await expect(page.getByRole('button', {name:'Open project'})).toBeEnabled({timeout:30000});
  const output = await page.evaluate(async () => {
    const {writeSessionFile, readSessionFile} = await import('/src/adapters/project/session.ts');
    const rows = [['0', ''], ['a\x1fb', 'c'], ['d', 'e\x1ef'], ['x'.repeat(100000), '\n']];
    const column = name => ({name, quantity:null, unit:null});
    const storage = await writeSessionFile({workspace:'{}', objects:[], patches:[], curves:[{source:'s', position:1, values:new Float64Array([0, NaN, 2.5])}], assignments:[],
      sources:[{kind:'local', id:'s', name:'s', decimal:'.', columns:[column('a'), column('b')], checksum:null, parsing:{}, history:null}],
      tables:new Map([['s', {ordinals:['1', '2', '3', '9007199254740993'], rows}]])}, {});
    try {
      const read = await readSessionFile(storage), table = read.tables.get('s');
      return {same:JSON.stringify(table.rows) === JSON.stringify(rows), ordinals:table.ordinals, curve:Array.from(read.curves[0].values, String)};
    } finally {await storage.dispose();}
  });
  expect(output).toEqual({same:true, ordinals:['1', '2', '3', '9007199254740993'], curve:['0', 'NaN', '2.5']});
});
