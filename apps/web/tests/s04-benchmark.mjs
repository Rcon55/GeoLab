// Run with a production preview and synthetic data, separately from the browser suite.
import {chromium,expect} from '@playwright/test';
import {queryCrossplot} from '../../../src/geolab/crossplot_query.ts';
import {fieldsFor} from '../../../src/geolab/table_query.ts';
import {localSourceRef} from '../../../src/geolab/identity.ts';
import {marginalHistograms} from '../src/visualization/scales.ts';

const base=process.env.GEOLAB_BENCHMARK_URL??'http://127.0.0.1:4173';
const iterations=30;
const percentile=values=>Math.round([...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]*10)/10;
const report=(mode,size,values,heap)=>console.log(JSON.stringify({mode,size,iterations,
  p95Ms:Object.fromEntries(Object.entries(values).map(([key,durations])=>[key,percentile(durations)])),
  peakSampledHeapMiB:Math.round(heap/2**20)}));
const fixture=size=>Array.from({length:size},(_,index)=>({ordinal:String(index+1),
  cells:[String(index+1),String(index%997+1),String(index%9)]}));

for(const size of [9,10000,100000]){
  const source=localSourceRef('s04-benchmark');
  const fields=fieldsFor(source,['pressure','permeability','group']);
  const records=fixture(size);
  const schema={source,revision:'original',decimal:'.',fields};
  const axis=(field,scale)=>({field:fields[field].ref,domain:'raw',scale});
  const values={query:[],marginals:[]};
  let heap=0;
  for(let i=0;i<iterations;i++){
    const lower=i%2+1;
    const filter={field:fields[0].ref,operator:'gte',value:String(lower),upper:'',categories:[],lowerClosed:true,upperClosed:true};
    const table={version:1,source,revision:'original',fields:fields.map(field=>field.ref),filters:[filter],sort:[],offset:0,limit:50};
    let start=performance.now();
    const result=queryCrossplot(schema,records,{version:1,table,x:axis(0,'linear'),y:axis(1,'log'),displayLimit:5000});
    values.query.push(performance.now()-start);
    if(result.counts.eligible!==size-lower+1)throw Error('Wrong pair count');
    start=performance.now();
    const distribution=marginalHistograms(records.slice(lower-1).map(record=>[Number(record.cells[0]),Number(record.cells[1])]),
      {min:0,max:size},{min:1,max:1000},'linear','log',20);
    values.marginals.push(performance.now()-start);
    if(distribution.count!==result.counts.eligible)throw Error('Wrong marginal denominator');
    heap=Math.max(heap,process.memoryUsage().heapUsed);
  }
  report('query model',size,values,heap);
}
if(process.env.GEOLAB_BENCHMARK_MODEL_ONLY==='1')process.exit(0);
const browser=await chromium.launch();
try{
  for(const size of process.env.GEOLAB_BENCHMARK_FILE_ONLY==='1'?[]:[9,10000]){
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-US'});
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const values={filter:[],highlight:[],scale:[],inspector:[],marginals:[],export:[]};
    let heap=0;
    const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    async function timed(name,action){
      const start=performance.now();
      await action();
      await frame();
      values[name].push(performance.now()-start);
    }
    try{
      await page.goto(base+'/import');
      const csv=['pressure;permeability;group',...fixture(size).map(record=>record.cells.join(';'))].join('\n');
      const importer=page.locator('#local-import');
      await importer.getByLabel('Local data file').setInputFiles({name:'s04-benchmark.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
      await importer.getByRole('button',{name:'Add to available data',exact:true}).click();
      await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Workspace'}).click();
      const dock=page.getByTestId('dock-workspace');
      for(const kind of ['Histogram','Crossplot','Table']){
        await dock.getByRole('button',{name:'Add tab'}).click();
        await page.getByRole('menuitem',{name:kind,exact:true}).click();
      }
      const table=dock.getByTestId('dock-panel-table');
      await table.getByRole('button',{name:'Filters',exact:true}).click();
      await table.getByRole('button',{name:'Add filter'}).click();
      await table.getByLabel('Filter field').selectOption({label:'pressure'});
      await table.getByLabel('Operator').selectOption('gte');
      await page.evaluate(()=>{
        window.showSaveFilePicker=async()=>({createWritable:async()=>({
          write:async()=>{},close:async()=>{},abort:async()=>{},
        })});
      });
      const inspector=dock.getByRole('complementary',{name:'Chart settings'});
      const crossplot=dock.getByRole('tab',{name:/Crossplot 1/});
      const exportButton=dock.getByTestId('dock-panel-crossplot').filter({visible:true}).getByRole('button',{name:'Export crossplot pairs'});
      for(let i=0;i<iterations;i++){
        if(i)await dock.getByRole('tab',{name:/Table 4/}).click();
        const lower=i%2+1;
        await table.getByLabel('Number',{exact:true}).fill(String(lower));
        await timed('filter',async()=>{
          await table.getByRole('button',{name:'Apply filters'}).click();
          await expect(table.getByText(`${size-lower+1} / ${size} rows`)).toBeVisible();
        });
        const row=table.getByRole('checkbox',{name:'Select source row 2',exact:true});
        const checked=await row.isChecked();
        await timed('highlight',()=>row.setChecked(!checked));
        await crossplot.click();
        await timed('inspector',()=>inspector.getByRole('button',{name:'Restore chart settings'}).click());
        await inspector.getByRole('textbox',{name:'X min',exact:true}).fill(String(lower));
        await timed('scale',()=>inspector.getByRole('button',{name:'Apply X',exact:true}).click());
        const histogram=inspector.getByRole('checkbox',{name:'X histogram'});
        const histChecked=await histogram.isChecked();
        await timed('marginals',()=>histogram.setChecked(!histChecked));
        await timed('export',async()=>{await exportButton.click();await expect(exportButton).toBeEnabled();});
        await inspector.getByRole('button',{name:'Minimize chart settings'}).click();
        const {metrics}=await cdp.send('Performance.getMetrics');
        heap=Math.max(heap,metrics.find(metric=>metric.name==='JSHeapUsedSize').value);
      }
      report('browser four panels; export to counted sink',size,values,heap);
    }finally{await page.close();}
  }
  if(process.env.GEOLAB_S04_WIDE){
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-US'});
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const values={scale:[],inspector:[],marginals:[],export:[]};
    let heap=0;
    async function timed(name,action){
      const start=performance.now();
      await action();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      values[name].push(performance.now()-start);
    }
    try{
      await page.goto(base+'/workspace');
      await expect(page.getByRole('button',{name:'Open project'})).toBeEnabled({timeout:30000});
      await page.getByTestId('project-file-input').setInputFiles(process.env.GEOLAB_S04_WIDE);
      const dock=page.getByTestId('project-dock');
      const table=dock.getByTestId('project-panel-table');
      await expect(table.getByText('100000 / 100000 rows')).toBeVisible({timeout:30000});
      await dock.getByRole('tab',{name:'Crossplot',exact:true}).first().click();
      const chart=dock.getByTestId('project-panel-crossplot');
      await chart.getByLabel('X field').selectOption('1');
      await chart.getByLabel('Y field').selectOption('1');
      await chart.getByRole('button',{name:'Apply settings'}).click();
      await expect(chart.getByTestId('crossplot-pair-count')).toContainText('5000 / 99992');
      await page.evaluate(()=>{
        window.s04PairLines=0;
        window.showSaveFilePicker=async()=>({createWritable:async()=>({
          write:async bytes=>{
            for(let index=0;index<bytes.length;index++)if(bytes[index]===10)window.s04PairLines++;
          },close:async()=>{},abort:async()=>{},
        })});
      });
      const inspector=dock.getByRole('complementary',{name:'Chart settings'});
      const exportButton=chart.getByRole('button',{name:'Export crossplot pairs'});
      for(let i=0;i<iterations;i++){
        await timed('inspector',()=>inspector.getByRole('button',{name:'Restore chart settings'}).click());
        await inspector.getByRole('textbox',{name:'X min',exact:true}).fill(String(i%2?100000:0));
        const expected=i%2?98990:99992;
        await timed('scale',async()=>{
          await inspector.getByRole('button',{name:'Apply X',exact:true}).click();
          await expect(exportButton).toBeEnabled();
          await expect(chart.getByTestId('crossplot-pair-count')).toContainText(`5000 / ${expected}`);
        });
        const histogram=inspector.getByRole('checkbox',{name:'X histogram'});
        await timed('marginals',async()=>{
          await histogram.check();
          await expect(exportButton).toBeEnabled();
          await expect(chart.getByText(/Marginal denominator/)).toContainText(String(expected));
        });
        await histogram.uncheck();
        await expect(exportButton).toBeEnabled();
        await page.evaluate(()=>{window.s04PairLines=0;});
        await timed('export',async()=>{
          await exportButton.click();
          await expect(exportButton).toBeEnabled({timeout:60000});
          expect(await page.evaluate(()=>window.s04PairLines)).toBe(expected+1);
        });
        await inspector.getByRole('button',{name:'Minimize chart settings'}).click();
        const {metrics}=await cdp.send('Performance.getMetrics');
        heap=Math.max(heap,metrics.find(metric=>metric.name==='JSHeapUsedSize').value);
      }
      report('browser file; export to counted sink',100000,values,heap);
    }finally{await page.close();}
  }
}finally{await browser.close();}
