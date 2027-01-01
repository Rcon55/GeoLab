import {test, expect} from '@playwright/test';
import {chosenFile, closeProject, object, openedObject, openFile, openCatalog, openImport, openObject, openSettings, projectLine, replaceDialog, saveProject, saveSession, sessionDock} from '../e2e/studio.mjs';
import {v1File} from '../e2e/v1.mjs';

test('loads public and local data into the shared workspace without signing in', async ({page}) => {
  const identity = {dataset_id:'fixture',version:'preview'};
  const dataset = {...identity,title:'Published core tests',publisher:'Fixture publisher',
    source_url:'https://example.org/source',license_id:'Test terms',
    license_url:'https://example.org/terms',attribution:'Fixture',published_at:'2026-12-12'};
  const sample = {...identity,sample_id:'s1',original_sample_label:'Published sample'};
  const experiment = {...identity,sample_id:'s1',experiment_id:'c1',analysis_type:'micp'};
  const measurements = Array.from({length:2},(_,i)=>[
    {series_id:'pc',step_id:String(i),step_index:i,property_code:'capillary_pressure',unit_code:'Pa',value:1000*(i+1)},
    {series_id:'sat',step_id:String(i),step_index:i,property_code:'saturation',unit_code:'1',saturation_basis:'unknown',value:1-i*.1},
  ]).flat().map(result=>({...experiment,...result,method_code:'micp',quality_flag:'unreviewed',replicate_index:0,
    origin:'measured',branch:'unknown'}));
  measurements.push({...measurements[0],step_id:'2',step_index:2,source_locator:'Sheet1!A3'});
  const data = {samples:[sample],experiments:[experiment],results:measurements,conditions:[],fluids:[]};
  let reads=0;
  await page.route('https://fixture.supabase.co/rest/v1/**', async route => {
    expect(route.request().headers().authorization).toBeUndefined();
    expect(route.request().headers().apikey).toBe('sb_publishable_fixture');
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('geolab_public_dataset_profiles')) return route.fulfill({json:[]});
    if (url.pathname.endsWith('geolab_published_catalog')) return route.fulfill({json:[dataset]});
    expect(url.pathname).toBe('/rest/v1/geolab_public_dataset_pages');
    reads++;
    expect(url.searchParams.get('dataset_id')).toBe('eq.fixture');
    expect(url.searchParams.get('version')).toBe('eq.preview');
    const section = url.searchParams.get('section')?.slice(3);
    return route.fulfill({json:section?[{page:0,records:data[section]}]:
      Object.entries(data).map(([section,records])=>({section,page:0,row_count:records.length}))});
  });
  await page.goto('/import');
  await page.getByRole('button',{name:'Load published catalog'}).click();
  await page.getByRole('button',{name:'Add public dataset'}).click();
  await expect(page.getByRole('button',{name:'Added to available data'})).toBeDisabled();
  const catalog=page.getByRole('article').filter({hasText:'Published core tests'});
  await catalog.getByText('Capillary quality check',{exact:true}).click();
  await catalog.getByRole('button',{name:'Run quality check'}).click();
  await expect(catalog.getByRole('status',{name:'Quality check results'})).toContainText('Usable pairs2');
  await catalog.getByText('Quality issues (1)',{exact:true}).click();
  await expect(catalog.getByRole('row',{name:/Pressure or saturation is missing.*Sheet1!A3/})).toBeVisible();
  const local=page.locator('#local-import');
  await local.getByLabel('Local data file').setInputFiles({
    name:'local.csv',mimeType:'text/csv',buffer:Buffer.from('x;y\n1;2\n3;4'),
  });
  await local.getByRole('button',{name:'Add table only',exact:true}).click();
  await local.getByRole('button',{name:'Explore Published core tests · preview'}).click();
  const dock=sessionDock(page);
  await expect(object(page,'local.csv')).toHaveAccessibleDescription('Local · 2');
  await expect(openedObject(page)).toHaveAccessibleName('Published core tests · preview');
  await expect(object(page,'Published core tests · preview')).toHaveAccessibleDescription('Public · 5');
  await dock.getByRole('button',{name:'Add tab'}).click();
  await page.getByRole('menuitem',{name:'Curve plot',exact:true}).click();
  await openSettings(page);
  const curves=dock.getByRole('complementary',{name:'Chart settings'});
  await curves.getByText('Data quality',{exact:true}).click();
  await expect(curves.getByTestId('curve-audit')).toContainText('1 eligible curves');
  const initialReads=reads;
  await openObject(page, 'Capillary Lab');
  await page.getByLabel('Capillary dataset').selectOption({label:'Published core tests · preview'});
  const lab=page.locator('[aria-labelledby="capillary-lab-heading"]');
  const review=lab.getByRole('button',{name:/Review curves/});
  await expect(review).toBeDisabled();
  await lab.getByRole('button',{name:'Run quality check'}).click();
  await expect(lab.getByRole('status',{name:'Quality check results'})).toContainText('Usable pairs2');
  await lab.getByText('Quality issues (1)',{exact:true}).click();
  await expect(lab.getByRole('row',{name:/Pressure or saturation is missing.*Sheet1!A3/})).toBeVisible();
  await review.click();
  const curve=lab.getByRole('img',{name:/Curve plot of/}).locator('canvas').first();
  await expect(curve).toBeVisible();
  const calculator=page.locator('#lab');
  await openCatalog(page);
  await page.getByRole('button',{name:'Open: Hydrostatic pressure',exact:true}).click();
  await calculator.getByRole('button',{name:'Calculate in Python'}).click();
  await expect(calculator.locator('output')).toContainText('19.6133 kPa',{timeout:70000});
  await openObject(page,'Capillary Lab');
  await expect(page.getByLabel('Capillary dataset').locator('option:checked')).toHaveText('Published core tests · preview');
  await expect(review).toHaveAttribute('aria-pressed','true');
  await expect(curve).toBeVisible();
  await page.getByRole('button',{name:'Switch to dark theme'}).click();
  await expect(curve).toBeVisible();
  await openImport(page);
  await openObject(page, 'Capillary Lab');
  await expect(review).toHaveAttribute('aria-pressed','true');
  await expect(curve).toBeVisible();
  await page.getByRole('button',{name:'Switch to light theme'}).click();
  expect(reads).toBe(initialReads);
  // Each table of the published dataset is an object of its own.
  await object(page,'Published core tests · preview').press('ArrowRight');
  await openObject(page,'samples');
  await expect(page.getByRole('heading',{name:'Published core tests · preview · samples'})).toBeVisible();
  await expect(page.getByRole('cell',{name:'Published sample',exact:true})).toBeVisible();
  await expect(openedObject(page)).toHaveAccessibleName('samples');
  await openObject(page,'results');
  await expect(page.getByText('Rows 1–5 of 5')).toBeVisible();
  await openObject(page,'conditions');
  await expect(page.getByText('No records in this table.')).toBeVisible();
  // The charts are as they were before the visit to the records.
  await openObject(page,'Published core tests · preview');
  await expect(curves.getByTestId('curve-audit')).toContainText('1 eligible curves');
  expect(reads).toBe(initialReads);
});

test('a portable public project resolves only its pinned release after an explicit action', async ({page}) => {
  const dataset = {dataset_id:'fixture',version:'old',title:'Published fixture',publisher:'Fixture publisher',
    source_url:'https://example.org/source',license_id:'Test terms',license_url:'https://example.org/terms',
    attribution:'Fixture',published_at:'2026-12-12'};
  const requests = [];
  let failure = false;
  let withdrawn = false;
  await page.route('https://fixture.supabase.co/rest/v1/**', async route => {
    const url = new URL(route.request().url());
    requests.push(url);
    expect(route.request().headers().authorization).toBeUndefined();
    expect(route.request().headers().apikey).toBe('sb_publishable_fixture');
    if (url.pathname.endsWith('geolab_public_dataset_profiles')) return route.fulfill({json:[]});
    if (url.pathname.endsWith('geolab_published_catalog')) {
      if (!url.searchParams.has('version')) return route.fulfill({json:[dataset]});
      expect(url.searchParams.get('version')).toBe('eq.old');
      expect(url.searchParams.get('dataset_id')).toBe('eq.fixture');
      if (failure) return route.fulfill({status:503, json:{message:'Temporary failure'}});
      return route.fulfill({json:withdrawn ? [] : [dataset]});
    }
    expect(url.searchParams.get('version')).toBe('eq.old');
    expect(url.searchParams.get('dataset_id')).toBe('eq.fixture');
    return route.fulfill({json:url.searchParams.has('section') ? [{page:0, records:[]}] : ['samples','experiments','results','conditions','fluids'].map(section =>
      ({section, page:0, row_count:0}))});
  });
  await page.goto('/import');
  await page.getByRole('button', {name:'Load published catalog'}).click();
  await page.getByRole('button', {name:'Add public dataset'}).click();
  await expect(page.getByRole('button', {name:'Added to available data'})).toBeDisabled();
  await openObject(page, 'Published fixture · old');
  await replaceDialog(page);
  await sessionDock(page).getByRole('button', {name:'Add tab'}).click();
  await page.getByRole('menuitem', {name:'Curve plot', exact:true}).click();
  await saveSession(page);
  const saved = await chosenFile(page), before = requests.length;

  // The same release in a version 1 file.
  await page.getByTestId('project-file-input').setInputFiles(await v1File({release:['fixture', 'old']}));
  const load = page.getByRole('button', {name:'Load pinned release'});
  await expect(load).toBeEnabled();
  expect(requests).toHaveLength(before);

  failure = true;
  await load.click();
  const alert = page.locator('.project-area > [role=alert]');
  await expect(alert).toContainText('fixture · old');
  await expect(object(page, 'Curve plot 1')).toBeVisible();
  failure = false;
  withdrawn = true;
  await load.click();
  await expect(alert).toContainText('The pinned public release is unavailable.');
  await expect(object(page, 'Curve plot 1')).toBeVisible();
  withdrawn = false;
  await load.click();
  await expect(load).toHaveCount(0);
  await expect(page.getByRole('heading', {name:'Published fixture · old'})).toBeVisible();
  const lookups = requests.slice(before).filter(url => url.pathname.endsWith('geolab_published_catalog'));
  expect(lookups).toHaveLength(3);

  // A clean session asks before it downloads, and opens without a release that was withdrawn.
  const clean = async () => {
    await page.goto('/workspace');
    await expect(page.getByRole('button', {name:'Open project'})).toBeEnabled({timeout:30000});
    await replaceDialog(page);
    requests.length = 0;
  };
  page.on('dialog', dialog => void dialog.accept());
  await clean();
  await openFile(page, saved);
  const releases = page.locator('.project-releases');
  await expect(releases).toContainText('fixture · old', {timeout:30000});
  expect(requests).toHaveLength(0);
  withdrawn = true;
  await releases.getByRole('button', {name:'Load and open'}).click();
  await expect(releases.getByRole('alert')).toContainText('The pinned public release is unavailable.');
  await releases.getByRole('button', {name:'Open without them'}).click();
  await expect(object(page, 'Published fixture · old')).toHaveAccessibleDescription('Public · Not loaded');
  await expect(sessionDock(page).getByText('The published dataset “Published fixture · old” is not loaded.')).toBeVisible();
  await expect(projectLine(page)).not.toContainText('Not saved');
  await saveSession(page);
  const kept = await chosenFile(page);

  await clean();
  withdrawn = false;
  await openFile(page, kept);
  await releases.getByRole('button', {name:'Load and open'}).click();
  await expect(object(page, 'Published fixture · old')).toHaveAccessibleDescription('Public · 0', {timeout:30000});
  await expect(object(page, 'Curve plot 1')).toBeVisible();
  await expect(projectLine(page)).not.toContainText('Not saved');
  expect(requests.filter(url => url.pathname.endsWith('geolab_published_catalog'))).toHaveLength(1);
  expect(requests.every(url => url.searchParams.get('dataset_id') === 'eq.fixture' && url.searchParams.get('version') === 'eq.old')).toBe(true);
});

test('a public project plots porosity and permeability without typing series or methods', async ({page}) => {
  test.setTimeout(90000);
  const ref = {dataset_id:'fixture', version:'phi-k'};
  const dataset = {...ref, title:'Synthetic core release', publisher:'Fixture publisher',
    source_url:'https://example.org/source', license_id:'Test terms', license_url:'https://example.org/terms',
    attribution:'Fixture', published_at:'2026-12-12'};
  // Porosity and permeability come from separate experiments and series, as in published core analyses.
  const result = (sample, name, property_code, method_code, value, extra = {}) => ({...ref, sample_id:sample,
    experiment_id:sample + '-' + name, series_id:sample + '-' + name + '-series', step_id:'0', step_index:0, replicate_index:0,
    property_code, method_code, unit_code:property_code === 'porosity' ? '1' : property_code === 'capillary_pressure' ? 'Pa' : 'm2',
    value, original_value:String(value), original_unit:'', branch:'unspecified', quality_flag:'unreviewed', origin:'reported', ...extra});
  const plugs = ['a', 'b', 'c', 'd', 'e'];
  const results = [
    ...plugs.map((sample, index) => result(sample, 'phi', 'porosity', 'helium_expansion', .05 + index * .04)),
    result('e', 'phi', 'porosity', 'helium_expansion', .22, {replicate_index:1}),
    ...['a', 'b', 'c', 'e'].map((sample, index) => result(sample, 'routine', 'absolute_permeability', 'gas_steady_state', 10 ** (index - 17))),
    ...['a', 'b'].map((sample, index) => result(sample, 'corrected', 'absolute_permeability', 'klinkenberg_extrapolation', 5 * 10 ** (index - 18))),
    result('e', 'density', 'grain_density', 'grain_density', 2650, {unit_code:'kg/m3'}),
    ...[0, 1].map(step => result('a', 'micp', 'capillary_pressure', 'micp', 1000 * (step + 1), {step_id:String(step), step_index:step, branch:'drainage'})),
  ];
  const sections = {
    samples:plugs.map(sample_id => ({...ref, sample_id})),
    experiments:[...new Map(results.map(row => [row.experiment_id,
      {...ref, experiment_id:row.experiment_id, sample_id:row.sample_id, analysis_type:'core'}])).values()],
    results, conditions:[], fluids:[],
  };
  await page.route('https://fixture.supabase.co/rest/v1/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('geolab_public_dataset_profiles')) return route.fulfill({json:[]});
    if (url.pathname.endsWith('geolab_published_catalog')) return route.fulfill({json:[dataset]});
    const section = url.searchParams.get('section')?.replace('eq.', '');
    return route.fulfill({json:section ? [{page:0, records:sections[section]}] :
      Object.entries(sections).map(([section, rows]) => ({section, page:0, row_count:rows.length}))});
  });
  await page.goto('/import');
  await page.getByRole('button', {name:'Load published catalog'}).click();
  await page.getByRole('button', {name:'Add public dataset'}).click();
  await expect(page.getByRole('button', {name:'Added to available data'})).toBeDisabled();
  // A click on the dataset opens its table across the whole work area.
  await openObject(page, 'Synthetic core release · phi-k');
  const table = page.getByTestId('dock-panel-table').filter({visible:true});
  await table.getByLabel('Second measurement').selectOption({index:0});
  const pair = await table.getByLabel('First measurement').inputValue();
  await sessionDock(page).getByRole('button', {name:'Close Table 1'}).click();
  await openObject(page, 'Synthetic core release · phi-k');
  await expect(table.getByLabel('First measurement')).toHaveValue(pair);
  // A chart beside it makes a screen of the two.
  await expect(page.locator('.object-screen')).toHaveCount(1);
  await sessionDock(page).getByRole('button', {name:'Add tab'}).click();
  await page.getByRole('menuitem', {name:'Crossplot', exact:true}).click();
  await expect(object(page, 'Screen 1')).toHaveAccessibleDescription('Charts and tables: 2');

  // The session chart offers the same measurements before a project exists.
  const session = page.getByTestId('dock-panel-crossplot');
  const status = session.locator('.chart-status'), axes = session.getByRole('group', {name:'Chart axes'});
  const sessionX = axes.getByLabel('X axis'), sessionY = axes.getByLabel('Y axis');
  const choose = async (select, text) => select.selectOption(await select.locator('option', {hasText:text}).getAttribute('value'));
  const logY = axes.getByRole('checkbox', {name:/Log₁₀ Y/});
  await expect(status).toContainText('3 valid pairs');
  await expect(logY).toBeChecked();
  await choose(sessionY, 'klinkenberg_extrapolation');
  await expect(status).toContainText('2 valid pairs');
  // Only sample e has a density, and its porosity is repeated.
  await choose(sessionY, 'grain_density');
  await expect(session.getByText(/No sample has exactly one value of each measurement/)).toBeVisible();
  await choose(sessionX, 'gas_steady_state');
  await expect(status).toContainText('1 valid pairs');
  await expect(logY).not.toBeChecked();
  await expect(session.getByRole('img', {name:/Crossplot of X: absolute_permeability/})).toBeVisible();
  await choose(sessionX, 'grain_density');
  await expect(sessionY.locator('option:checked')).toContainText('gas_steady_state');
  const settings = page.getByRole('complementary', {name:'Chart settings'});
  await openSettings(page);
  await settings.getByRole('button', {name:'Swap X and Y'}).click();
  await expect(sessionX.locator('option:checked')).toContainText('gas_steady_state');
  await choose(sessionY, 'helium_expansion');
  await expect(status).toContainText('3 valid pairs');
  await settings.getByRole('button',{name:'Close chart settings'}).click();

  // A subset by porosity names the sample whose value is repeated. Displayed units do not change its members.
  await page.getByLabel('Unit system').selectOption('metric');
  await expect(session.getByRole('img', {name:/Crossplot of X: absolute_permeability \[mD\] and Y: porosity \[%\]/})).toBeVisible();
  await session.getByRole('button', {name:'New subset', exact:true}).click();
  const editor = page.getByRole('form', {name:'New subset'});
  await choose(editor.getByLabel('Filter field'), 'porosity');
  await editor.getByLabel('Operator').selectOption('gte');
  await editor.getByLabel('Number', {exact:true}).fill('0.08');
  await expect(editor.getByRole('status')).toContainText('3 of 5 records');
  await expect(editor).toContainText('repeated');
  await page.setViewportSize({width:1280, height:720});
  await page.getByRole('button', {name:'Switch to dark theme'}).click();
  await page.screenshot({path:'test-results/analysis-published-subset.png'});
  await editor.getByRole('button', {name:'Create subset'}).click();
  await expect(status).toContainText('2 valid pairs');
  await page.getByLabel('Unit system').selectOption('si');
  await expect(session.getByText('3 of 5 records')).toBeVisible();
  await expect(status).toContainText('2 valid pairs');
  await sessionDock(page).getByRole('button', {name:'Add tab'}).click();
  await page.getByRole('menuitem', {name:'Histogram', exact:true}).click();
  const histogram = page.getByTestId('dock-panel-histogram');
  await expect(histogram.getByTestId('histogram-scope')).toHaveText('All rows of this panel: 3');
  await page.screenshot({path:'test-results/analysis-published-histogram.png'});
  await page.getByRole('button', {name:'Switch to light theme'}).click();

  // A closed chart of published data returns with its swapped measurements.
  await sessionDock(page).getByRole('button', {name:'Close Crossplot 1'}).click();
  await openObject(page, 'Crossplot 1');
  await expect(sessionX.locator('option:checked')).toContainText('gas_steady_state');
  await expect(sessionY.locator('option:checked')).toContainText('helium_expansion');
  await expect(status).toContainText('2 valid pairs');

  await page.getByTestId('project-file-input').setInputFiles(await v1File({release:['fixture', 'phi-k'], previous:true}));
  await page.getByRole('button', {name:'Load pinned release'}).click();

  // Samples a, b and c pair once. Sample e repeats porosity, d has no permeability.
  const panel = page.getByTestId('project-panel-crossplot');
  const pairs = panel.getByTestId('crossplot-pair-count');
  await expect(pairs).toContainText('3 / 3', {timeout:30000});
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect(panel.locator('.chart-status')).toContainText('2 excluded');
  await expect(panel.locator('canvas').first()).toBeVisible();
  const y = panel.getByLabel('Y measurement');
  await expect(panel.getByLabel('X measurement').locator('option:checked')).toContainText('porosity');
  await expect(y.locator('option:checked')).toContainText('gas_steady_state');

  // Color and swapped axes keep the same sample pairs.
  const inspector = page.getByRole('complementary', {name:'Chart settings'});
  await openSettings(page);
  await inspector.getByLabel('Numeric color field').selectOption({label:'absolute_permeability'});
  await expect(panel.getByLabel('Numeric color legend')).toContainText('3 usable values');
  await inspector.getByRole('button', {name:'Swap X and Y'}).click();
  await expect(panel.getByLabel('X measurement').locator('option:checked')).toContainText('gas_steady_state');
  await expect(pairs).toContainText('3 / 3');
  await inspector.getByRole('button', {name:'Swap X and Y'}).click();
  await expect(y.locator('option:checked')).toContainText('gas_steady_state');
  await inspector.getByLabel('Numeric color field').selectOption('-1');

  await y.selectOption({label:await y.locator('option', {hasText:'klinkenberg_extrapolation'}).textContent()});
  await panel.getByRole('button', {name:'Apply settings'}).click();
  await expect(pairs).toContainText('2 / 2');

  // Strict pairing inside one experiment is still available and still asks for its roles.
  await panel.getByLabel('Pair measurements').selectOption('experiment');
  await panel.getByRole('button', {name:'Apply settings'}).click();
  await expect(panel.getByRole('alert')).toContainText('Specify both analytical series and methods.');
  await panel.getByLabel('Pair measurements').selectOption('sample');
  await expect(y.locator('option:checked')).toContainText('gas_steady_state');
  await y.selectOption({label:await y.locator('option', {hasText:'klinkenberg_extrapolation'}).textContent()});
  await panel.getByRole('button', {name:'Apply settings'}).click();
  await expect(panel.getByRole('alert')).toHaveCount(0);

  await page.evaluate(() => {
    window.showSaveFilePicker = async () => (await navigator.storage.getDirectory())
      .getFileHandle('phi-k.geolab.duckdb', {create:true});
  });
  // Style changes are session-only, so export and close ask before dropping them.
  page.on('dialog', dialog => dialog.accept());
  await saveProject(page, {review:true});
  await expect(page.getByText('Project saved.', {exact:true})).toBeVisible({timeout:30000});
  const bytes = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const file = await (await root.getFileHandle('phi-k.geolab.duckdb')).getFile();
    return Array.from(new Uint8Array(await file.arrayBuffer()));
  });
  await closeProject(page);
  await expect(page.getByRole('button', {name:'Open project'})).toBeEnabled({timeout:30000});
  await page.getByTestId('project-file-input').setInputFiles({
    name:'phi-k.geolab.duckdb', mimeType:'application/octet-stream', buffer:Buffer.from(bytes),
  });
  await page.getByRole('button', {name:'Load pinned release'}).click();
  await expect(pairs).toContainText('2 / 2', {timeout:30000});
  await expect(y.locator('option:checked')).toContainText('klinkenberg_extrapolation');

  // Without the histogram the same project opens on a screen with the same pair.
  await page.getByTestId('project-file-input').setInputFiles(await v1File({release:['fixture', 'phi-k']}));
  await page.getByRole('button', {name:'Load pinned release'}).click();
  await expect(page.getByTestId('project-dock')).toBeHidden({timeout:30000});
  await expect(status).toContainText('3 valid pairs');
  await expect(sessionY.locator('option:checked')).toContainText('gas_steady_state');
  await expect(object(page, 'Synthetic core release · phi-k')).toBeVisible();
});
