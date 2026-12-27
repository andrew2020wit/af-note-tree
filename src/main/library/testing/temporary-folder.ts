import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { onTestFinished } from 'vitest';

/** Creates a folder that is deleted after the current test. */
export async function createTemporaryFolder(): Promise<string> {
  const folderPath = await fs.mkdtemp(path.join(os.tmpdir(), 'af-note-tree-test-'));
  onTestFinished(() => fs.rm(folderPath, { recursive: true, force: true, maxRetries: 10 }));

  return folderPath;
}

/** Writes files given by paths relative to the folder. */
export async function writeFiles(
  folderPath: string,
  files: Record<string, string | Buffer>,
): Promise<void> {
  for (const [relativePath, content] of Object.entries(files)) {
    const filePath = path.join(folderPath, relativePath);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content);
  }
}
