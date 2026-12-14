import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir: './e2e-compute',
  workers: 1,
  reporter: 'line',
  forbidOnly: !!process.env.CI,
  timeout: 90000,
  use: {baseURL:'http://127.0.0.1:4175', browserName:'chromium', locale:'en-US', viewport:{width:1440, height:900}},
  webServer: {
    command:'npm run dev -- --host 127.0.0.1 --port 4175 --strictPort',
    url:'http://127.0.0.1:4175',
    env:{VITE_SUPABASE_URL:'', VITE_SUPABASE_PUBLISHABLE_KEY:''},
  },
});
