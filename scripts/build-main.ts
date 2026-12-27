import { build, type BuildOptions } from 'esbuild';

const commonOptions: BuildOptions = {
  bundle: true,
  external: ['electron'],
  platform: 'node',
  target: 'node24',
  sourcemap: true,
  logLevel: 'warning',
};

/** Bundles the main process and the preload script. */
export async function buildMain(): Promise<void> {
  await Promise.all([
    build({
      ...commonOptions,
      entryPoints: ['src/main/main.ts'],
      outfile: 'dist/main/main.js',
      format: 'esm',
    }),
    // A sandboxed preload script must be a single CommonJS file.
    build({
      ...commonOptions,
      entryPoints: ['src/preload/preload.ts'],
      outfile: 'dist/preload/preload.cjs',
      format: 'cjs',
    }),
  ]);
}

if (import.meta.main) {
  await buildMain();
}
