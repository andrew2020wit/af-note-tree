import { defineConfig } from '@playwright/test';

// Every test starts its own copy of the packaged application with its own folders.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: true,
  // All windows on a virtual screen of Linux share the focus: a new one takes it from the others, and
  // that cancels a drag.
  workers: process.platform === 'linux' ? 1 : 4,
  // The first starts of a new program take about 20 seconds on the computers of GitHub with macOS.
  timeout: process.platform === 'darwin' ? 90_000 : 30_000,
  expect: { timeout: 7000 },
  reporter: 'list',
});
