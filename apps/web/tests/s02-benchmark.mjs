// Run against the built preview after the single-source S01 benchmark.
import {chromium,expect} from '@playwright/test';
import {localSourceRef,rowRef,fieldRef,inspectRelation,projectRelation} from '../../../src/geolab/identity.ts';
const p95=values=>Math.round([...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]*10)/10;
const iterations=30;
for(const size of [9,10000,100000]){
  const left=localSourceRef('left'),right=localSourceRef('right');
  const definition={id:'benchmark',revision:1,left,right,leftFields:[fieldRef(left,0)],rightFields:[fieldRef(right,0)],cardinality:'N:M',level:'sample',direction:'both',missing:'unlinked',repeats:'preserve'};
  const records=source=>Array.from({length:size},(_,index)=>({id:rowRef(source,String(index+1)),components:['S'+index%100]}));
  const a=records(left),b=records(right),preview=[],projection=[];
  let heap=0;
  for(let i=0;i<iterations;i++){
    let start=performance.now();const index=inspectRelation(definition,a,b);preview.push(performance.now()-start);
    start=performance.now();const result=projectRelation(index,[a[i%size].id]);projection.push(performance.now()-start);
    if(result.size!==b.filter(row=>row.components[0]===a[i%size].components[0]).length)throw Error('Wrong projected count');
    heap=Math.max(heap,process.memoryUsage().heapUsed);
  }
  console.log(JSON.stringify({mode:'relation model',size,iterations,p95Ms:{preview:p95(preview),projection:p95(projection)},peakSampledNodeHeapMiB:Math.round(heap/2**20)}));
}
if(process.env.GEOLAB_BENCHMARK_MODEL_ONLY==='1')process.exit(0);
const browser=await chromium.launch();
try{
  for(const size of [9,10000]){
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-US'});
    const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');
    try{
      await page.goto((process.env.GEOLAB_BENCHMARK_URL??'http://127.0.0.1:4173')+'/import');
      const nav=page.getByRole('navigation',{name:'Modules'}),source=page.locator('#local-import');
      const csv=Buffer.from(['sample;phi;k',...Array.from({length:size},(_,i)=>`S${i};${i+1};${i%100+1}`)].join('\n'));
      async function load(name,button){await source.getByLabel('Local data file').setInputFiles({name,mimeType:'text/csv',buffer:csv});await source.getByRole('button',{name:button,exact:true}).click();}
      await load('left.csv','Open in workspace');await nav.getByRole('link',{name:'Import',exact:true}).click();await load('right.csv','Add to available data');await nav.getByRole('link',{name:'Workspace',exact:true}).click();
      const dock=page.getByTestId('dock-workspace');
      await page.getByRole('button',{name:'Link tables',exact:true}).click();
      const editor=page.getByRole('dialog');await editor.getByLabel('Related table').selectOption({label:'right.csv'});await editor.getByLabel('Left key field 1').selectOption('0');await editor.getByLabel('Right key field 1').selectOption('0');
      const preview=[];
      for(let i=0;i<iterations;i++){
        await editor.getByLabel('Expected cardinality').selectOption(i%2?'1:1':'1:N');
        const start=performance.now();await editor.getByRole('button',{name:'Preview relationship'}).click();await expect(editor.getByTestId('relation-preview')).toContainText(`Matched keys: ${size}`);preview.push(performance.now()-start);
      }
      await editor.getByRole('button',{name:'Confirm relationship'}).click();
      for(const kind of ['Histogram','Table · right.csv','Table']){await dock.getByRole('button',{name:'Add tab'}).click();await page.getByRole('menuitem',{name:kind,exact:true}).click();}
      const table=dock.getByTestId('dock-panel-table').filter({visible:true});
      const projection=[];let heap=0;
      for(let i=0;i<iterations;i++){
        const checkbox=table.getByRole('checkbox',{name:'Select source row 2',exact:true});const checked=await checkbox.isChecked();const start=performance.now();await checkbox.setChecked(!checked);
        await expect(dock.locator('details.workspace-selection summary')).toContainText(checked?'0 related rows':'1 related row');
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));projection.push(performance.now()-start);
        const {metrics}=await cdp.send('Performance.getMetrics');heap=Math.max(heap,metrics.find(metric=>metric.name==='JSHeapUsedSize').value);
      }
      await dock.getByRole('tab',{name:'Table 3',exact:true}).click();
      await expect(table.getByRole('checkbox',{name:'Select source row 2',exact:true})).not.toBeChecked();
      console.log(JSON.stringify({mode:'browser relation four tabs',size,iterations,p95Ms:{preview:p95(preview),projection:p95(projection)},peakSampledJSHeapMiB:Math.round(heap/2**20)}));
    }finally{await page.close();}
  }
}finally{await browser.close();}
