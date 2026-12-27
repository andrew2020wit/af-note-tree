import { defineConfig } from '@playwright/test';

// Every test starts its own copy of the packaged application with its own folders.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: true,
  workers: 4,
  timeout: 30_000,
  expect: { timeout: 7000 },
  reporter: 'list',
});
