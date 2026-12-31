import { defineConfig } from '@playwright/test';

/** Copies of the application that run at the same time. */
function findWorkerCount(): number {
  switch (process.platform) {
    case 'linux':
      // All windows on a virtual screen share the focus: a new one takes it from the others, and that
      // cancels a drag.
      return 1;
    case 'darwin':
      // The computers of GitHub are too slow for more.
      return 2;
    default:
      return 4;
  }
}

// Every test starts its own copy of the packaged application with its own folders.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: true,
  workers: findWorkerCount(),
  // The first starts of a new program take about 20 seconds on the computers of GitHub with macOS.
  timeout: process.platform === 'darwin' ? 90_000 : 30_000,
  expect: { timeout: 7000 },
  reporter: 'list',
});
