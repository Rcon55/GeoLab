import { defineConfig } from '@playwright/test';
export default defineConfig({
 testDir:'./e2e-database',workers:1,reporter:'line',forbidOnly:!!process.env.CI,
 use:{baseURL:'http://127.0.0.1:4174',browserName:'chromium'},
 webServer:{command:'npm run dev -- --host 127.0.0.1 --port 4174 --strictPort',url:'http://127.0.0.1:4174',reuseExistingServer:false,
 env:{VITE_SUPABASE_URL:'https://fixture.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'}}
});
