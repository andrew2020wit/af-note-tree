import { defineConfig } from 'vitest/config';

// Renderer tests run separately through the Angular CLI.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/{core,main,preload,shared}/**/*.spec.ts'],
  },
});
