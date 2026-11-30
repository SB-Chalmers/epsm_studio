// SPDX-License-Identifier: MIT
import { defineConfig, devices } from '@playwright/test';
const ownerContractFiles = ['**/notebook-owner.spec.ts', '**/notebook-buildings.spec.ts', '**/notebook-geometry-variants.spec.ts'];
export default defineConfig({testDir:'./e2e',fullyParallel:false,workers:1,retries:0,timeout:45000,use:{baseURL:'http://127.0.0.1:4173',trace:'retain-on-failure',screenshot:'only-on-failure'},webServer:{command:'npm run dev -- --port 4173 --strictPort',url:'http://127.0.0.1:4173',reuseExistingServer:!process.env.CI},projects:[{name:'chromium',testIgnore:ownerContractFiles,use:{...devices['Desktop Chrome']}},{name:'owner-contract',testMatch:ownerContractFiles,use:{...devices['Desktop Chrome']}}]});
