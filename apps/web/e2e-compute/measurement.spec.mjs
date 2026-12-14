import {expect, test} from '@playwright/test';

async function inFreshContext(browser, baseURL, measure) {
  const context = await browser.newContext({baseURL, locale:'en-US', viewport:{width:1440, height:900}});
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', {cacheDisabled:true});
    await page.goto('/capillary');
    await page.locator('#lab summary').click();
    return await measure(page);
  } finally {
    await context.close();
  }
}

test('measures cold and warm hydrostatic execution and main-thread responsiveness', async ({browser, baseURL}) => {
  test.skip(process.env.GEOLAB_MEASURE_COMPUTE !== '1', 'Set GEOLAB_MEASURE_COMPUTE=1 to measure the live CDN workload.');
  test.setTimeout(180000);
  const samples = [];
  for (let index = 0; index < 3; index++) {
    const firstOutputMs = await inFreshContext(browser, baseURL, page => page.evaluate(() => new Promise((resolve, reject) => {
      const calculator = document.querySelector('#lab');
      const start = performance.now();
      const observer = new MutationObserver(() => {
        if (calculator.querySelector('output')) {
          observer.disconnect();
          resolve(performance.now() - start);
        } else if (calculator.querySelector('[role=alert]')) {
          observer.disconnect();
          reject(new Error(calculator.querySelector('[role=alert]').textContent));
        }
      });
      observer.observe(calculator, {childList:true, subtree:true});
      calculator.querySelector('button[type=submit]').click();
    })));
    const adapter = await inFreshContext(browser, baseURL, page => page.evaluate(async () => {
      const {createHydrostaticCompute} = await import('/src/adapters/compute/hydrostatic.ts');
      const {loadHydrostaticRunner} = await import('/src/adapters/compute/pyodide.ts');
      let initializationMs;
      const calculate = createHydrostaticCompute(async attempt => {
        const start = performance.now();
        const run = await loadHydrostaticRunner(attempt);
        initializationMs = performance.now() - start;
        return run;
      });
      const longTasks = [];
      const observer = new PerformanceObserver(list => longTasks.push(...list.getEntries()));
      observer.observe({type:'longtask'});
      async function measurePhase(work) {
        const start = performance.now();
        let lastTick = start;
        let maxHeartbeatGapMs = 0;
        const timer = setInterval(() => {
          const now = performance.now();
          maxHeartbeatGapMs = Math.max(maxHeartbeatGapMs, now - lastTick);
          lastTick = now;
        }, 16);
        try {
          const elapsed = await work();
          // Let the timer and observer record a delay at the end of synchronous execution.
          await new Promise(resolve => setTimeout(resolve, 32));
          const end = performance.now();
          const durations = [...longTasks, ...observer.takeRecords()]
            .filter(entry => entry.startTime >= start && entry.startTime < end).map(entry => entry.duration);
          return {elapsed, maxHeartbeatGapMs, longTasks:durations};
        } finally {clearInterval(timer);}
      }
      async function sample(heightM) {
        const start = performance.now();
        const value = await calculate({heightM, densityContrastKgM3:200});
        const elapsed = performance.now() - start;
        if (value.status !== 'success') throw new Error('Hydrostatic benchmark did not return pressure.');
        return elapsed;
      }
      try {
        const cold = await measurePhase(() => sample(10));
        const warm = await measurePhase(async () => {
          const laps = [];
          for (let n = 0; n < 25; n++) {
            laps.push(await sample(n));
            await new Promise(resolve => setTimeout(resolve, 0));
          }
          laps.sort((a, b) => a - b);
          return {medianMs:laps[12], p95Ms:laps[23], maxMs:laps.at(-1)};
        });
        return {initializationMs, cold, warm};
      } finally {observer.disconnect();}
    }));
    expect(adapter.initializationMs).toBeGreaterThan(0);
    samples.push({firstOutputMs, ...adapter});
  }
  console.log(JSON.stringify({chromium:browser.version(), samples}, null, 2));
});
