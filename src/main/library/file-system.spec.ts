import { spawn } from 'node:child_process';
import { once } from 'node:events';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

import { removeTemporaryFiles, retryWhileLocked, writeFileAtomically } from './file-system';
import { createTemporaryFolder, writeFiles } from './testing/temporary-folder';

function createLockError(): Error {
  return Object.assign(new Error('The file is in use'), { code: 'EBUSY' });
}

describe('writeFileAtomically', () => {
  it('creates and replaces a file without leaving temporary files', async () => {
    const folderPath = await createTemporaryFolder();
    const filePath = path.join(folderPath, 'note.txt');

    await writeFileAtomically(filePath, 'old');
    await writeFileAtomically(filePath, 'новый');

    expect(await fs.readFile(filePath, 'utf8')).toBe('новый');
    expect(await fs.readdir(folderPath)).toEqual(['note.txt']);
  });

  it('reports a failure and removes the temporary file', async () => {
    const folderPath = await createTemporaryFolder();
    // A folder in place of the file makes the final rename fail.
    await writeFiles(folderPath, { 'note.txt/inner.txt': 'kept' });

    await expect(writeFileAtomically(path.join(folderPath, 'note.txt'), 'new')).rejects.toThrow();
    expect(await fs.readdir(folderPath, { recursive: true })).toEqual([
      'note.txt',
      path.join('note.txt', 'inner.txt'),
    ]);
  });

  it('leaves a complete file when the process is killed', async () => {
    const folderPath = await createTemporaryFolder();
    const filePath = path.join(folderPath, 'note.txt');
    const scriptPath = path.join(folderPath, 'write-repeatedly.mjs');
    await build({
      entryPoints: ['src/main/library/testing/write-repeatedly.ts'],
      outfile: scriptPath,
      bundle: true,
      format: 'esm',
      platform: 'node',
    });

    for (let i = 0; i < 8; i++) {
      const childProcess = spawn(process.execPath, [scriptPath, filePath, 'a', 'b']);
      await once(childProcess.stdout, 'data');
      await delay(i * 7);
      childProcess.kill('SIGKILL');
      await once(childProcess, 'exit');

      const text = await fs.readFile(filePath, 'utf8');
      expect(text.length).toBe(2_000_000);
      expect(new Set(text).size).toBe(1);
    }

    await removeTemporaryFiles(folderPath);
    expect((await fs.readdir(folderPath)).sort()).toEqual(['note.txt', 'write-repeatedly.mjs']);
  }, 30_000);
});

describe('retryWhileLocked', () => {
  it('waits until the file is free', async () => {
    let attemptCount = 0;

    const result = await retryWhileLocked(() => {
      attemptCount++;

      return attemptCount < 3 ? Promise.reject(createLockError()) : Promise.resolve('done');
    });

    expect(result).toBe('done');
  });

  it('gives up in the end', async () => {
    await expect(retryWhileLocked(() => Promise.reject(createLockError()))).rejects.toThrow(
      'The file is in use',
    );
  });

  it('does not repeat other errors', async () => {
    let attemptCount = 0;

    const result = retryWhileLocked(() => {
      attemptCount++;

      return Promise.reject(new Error('No space'));
    });

    await expect(result).rejects.toThrow('No space');
    expect(attemptCount).toBe(1);
  });
});

describe('removeTemporaryFiles', () => {
  it('keeps files with other names', async () => {
    const folderPath = await createTemporaryFolder();
    await writeFiles(folderPath, {
      '.k3f9x2ab.txt.a1b2c3d4.tmp': 'partial',
      'k3f9x2ab.txt': 'note',
      '.hidden': 'other',
      'report.tmp': 'other',
    });

    await removeTemporaryFiles(folderPath);

    expect((await fs.readdir(folderPath)).sort()).toEqual([
      '.hidden',
      'k3f9x2ab.txt',
      'report.tmp',
    ]);
  });
});
