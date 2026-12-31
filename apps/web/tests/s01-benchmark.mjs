// Run against a built Studio preview: node --experimental-strip-types tests/s01-benchmark.mjs
import {chromium,expect} from '@playwright/test';
import {sourceIdentity} from '../src/explorerData.ts';
import {subsetMembers,subsetScope} from '../src/subsets.ts';
import {scatterPoints,selectedRowIds,selectRows} from '../src/visualization/model.ts';

const url=process.env.GEOLAB_BENCHMARK_URL??'http://127.0.0.1:4173';
const samples=30;
const p95=values=>Math.round([...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]*10)/10;
function fixture(size){
  return {headers:['sample','phi','k'],rows:Array.from({length:size},(_,index)=>['S'+index,String(index+1),String(index%100+1)])};
}

// This path can exercise 100k rows without relaxing Studio's file-import limit.
for(const size of [9,10000,100000]){
  const raw=fixture(size);
  const identity=sourceIdentity('benchmark',raw);
  const scope=subsetScope({local:{id:'benchmark',name:'benchmark',decimal:'.',table:raw,identity}});
  const filter=[],select=[],load=[];
  let heap=process.memoryUsage().heapUsed;
  for(let index=0;index<samples;index++){
    let start=performance.now();
    const points=scatterPoints(raw,1,2,'.',false,false);
    load.push(performance.now()-start);
    start=performance.now();
    subsetMembers(scope,[{id:'f',field:identity.fields[1],operator:'gte',value:String(index%2+1),upper:'',categories:[],lowerClosed:true,upperClosed:true}]);
    filter.push(performance.now()-start);
    start=performance.now();
    selectRows(raw,selectedRowIds(points,[index%size]));
    select.push(performance.now()-start);
    heap=Math.max(heap,process.memoryUsage().heapUsed);
  }
  console.log(JSON.stringify({mode:'model only',size,iterations:samples,p95Ms:{load:p95(load),filter:p95(filter),selection:p95(select)},peakSampledNodeHeapMiB:Math.round(heap/2**20)}));
}

if(process.env.GEOLAB_BENCHMARK_MODEL_ONLY==='1')process.exit(0);

const browser=await chromium.launch();
try{
  console.log(JSON.stringify({browser:browser.version(),viewport:'1440×900'}));
  for(const size of [9,10000]){
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-US'});
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    try{
      await page.goto(url+'/import');
      const raw=fixture(size);
      const source=page.locator('#local-import');
      const openWorkspace=async()=>{
        const direct=source.getByRole('button',{name:'Confirm and build chart'});
        if(await direct.count())await direct.click();
        else{
          const add=source.getByRole('button',{name:'Add table only'});
          if(await add.isEnabled())await add.click();
          await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Workspace'}).click();
        }
      };
      const dock=page.getByTestId('dock-workspace');
      let start=performance.now();
      await source.getByLabel('Local data file').setInputFiles({name:'benchmark.csv',mimeType:'text/csv',buffer:Buffer.from([raw.headers,...raw.rows].map(row=>row.join(';')).join('\n'))});
      await openWorkspace();
      await expect(dock.locator('.chart-status')).toContainText(size+' valid pairs');
      const firstMs=performance.now()-start;
      for(const kind of ['Histogram','Crossplot','Table']){
        await dock.getByRole('button',{name:'Add tab'}).click();
        await page.getByRole('menuitem',{name:kind,exact:true}).click();
      }
      const table=dock.getByTestId('dock-panel-table');
      await expect(table.getByText(`${size} / ${size} rows`)).toBeVisible();
      await table.getByRole('button',{name:'Filters',exact:true}).click();
      await table.getByRole('button',{name:'Add filter'}).click();
      await table.getByLabel('Filter field').selectOption({label:'phi'});
      await table.getByLabel('Operator').selectOption('gte');
      const filter=[],highlight=[],repeat=[];
      let heap=0;
      for(let index=0;index<samples;index++){
        const threshold=index%2+1;
        await table.getByLabel('Number',{exact:true}).fill(String(threshold));
        start=performance.now();
        await table.getByRole('button',{name:'Apply filters'}).click();
        await expect(table.getByText(`${size-threshold+1} / ${size} rows`)).toBeVisible();
        filter.push(performance.now()-start);
        const checkbox=table.getByRole('checkbox',{name:'Select source row 2',exact:true});
        const checked=await checkbox.isChecked();
        start=performance.now();
        await checkbox.setChecked(!checked);
        await expect(dock.locator('details.workspace-selection summary')).toContainText(checked?'0 selected rows':'1 selected rows');
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        highlight.push(performance.now()-start);
        await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Import',exact:true}).click();
        start=performance.now();
        await openWorkspace();
        await expect(table).toBeVisible();
        repeat.push(performance.now()-start);
        const {metrics}=await cdp.send('Performance.getMetrics');
        heap=Math.max(heap,metrics.find(metric=>metric.name==='JSHeapUsedSize').value);
      }
      console.log(JSON.stringify({mode:'browser four tabs',size,iterations:samples,firstMs:Math.round(firstMs),p95Ms:{filter:p95(filter),highlight:p95(highlight),repeat:p95(repeat)},peakSampledJSHeapMiB:Math.round(heap/2**20)}));
    }finally{await page.close();}
  }
}finally{await browser.close();}
