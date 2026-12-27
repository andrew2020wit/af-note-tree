import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

import { GitRepository } from './git-repository';
import { createTemporaryFolder, writeFiles } from './testing/temporary-folder';

const identityConfiguration = '[user]\n\tname = Test\n\temail = test@example.com\n';

/** A library with one note, isolated from the git configuration of this computer. */
async function createRepository(gitConfiguration = identityConfiguration) {
  const configurationFolderPath = await createTemporaryFolder();
  await writeFiles(configurationFolderPath, { '.gitconfig': gitConfiguration });
  const environment = {
    ...process.env,
    GIT_CONFIG_GLOBAL: path.join(configurationFolderPath, '.gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
  };

  const folderPath = await createTemporaryFolder();
  await writeFiles(folderPath, {
    'h4w8c2nt/book.json': '{}',
    'h4w8c2nt/data/aaaaaaaa.txt': 'Заметка\n',
  });

  return {
    folderPath,
    environment,
    gitRepository: new GitRepository(folderPath, environment),
    runGit: (...gitArguments: string[]) =>
      execFileSync('git', gitArguments, { cwd: folderPath, env: environment, encoding: 'utf8' }),
  };
}

describe('commitAll', () => {
  it('creates a repository with the main branch and commits everything', async () => {
    const { folderPath, gitRepository, runGit } = await createRepository(
      `${identityConfiguration}[init]\n\tdefaultBranch = other\n`,
    );
    await writeFiles(folderPath, { 'h4w8c2nt/data/.aaaaaaaa.txt.a1b2c3d4.tmp': 'partial' });

    expect(await gitRepository.commitAll('2026-01-31 09:05:00')).toEqual({ status: 'committed' });
    expect(runGit('log', '--format=%s %an', 'main')).toBe('2026-01-31 09:05:00 Test\n');
    expect(runGit('ls-files')).toBe('h4w8c2nt/book.json\nh4w8c2nt/data/aaaaaaaa.txt\n');
  });

  it('commits deleted files and makes no empty commits', async () => {
    const { folderPath, gitRepository, runGit } = await createRepository();
    await gitRepository.commitAll('first');
    expect(await gitRepository.commitAll('second')).toEqual({ status: 'nothingToCommit' });

    await fs.rm(path.join(folderPath, 'h4w8c2nt/data/aaaaaaaa.txt'));
    expect(await gitRepository.commitAll('third')).toEqual({ status: 'committed' });
    expect(runGit('log', '--format=%s')).toBe('third\nfirst\n');
  });

  it('commits to the current branch', async () => {
    const { gitRepository, runGit } = await createRepository();
    await gitRepository.commitAll('first');
    runGit('switch', '--quiet', '--create', 'drafts');
    await fs.writeFile(path.join(runGit('rev-parse', '--show-toplevel').trim(), 'new.txt'), '');
    await gitRepository.commitAll('second');

    expect(runGit('log', '--format=%s', 'drafts')).toBe('second\nfirst\n');
    expect(runGit('log', '--format=%s', 'main')).toBe('first\n');
  });

  it('creates its own repository inside another one', async () => {
    const { folderPath, environment, gitRepository, runGit } = await createRepository();
    await gitRepository.commitAll('outer');
    const innerFolderPath = path.join(folderPath, 'inner');
    await writeFiles(innerFolderPath, { 'h4w8c2nt/book.json': '{}' });

    await new GitRepository(innerFolderPath, environment).commitAll('inner');

    expect(runGit('log', '--format=%s')).toBe('outer\n');
    expect(runGit('-C', 'inner', 'log', '--format=%s')).toBe('inner\n');
  });

  it('never uses a repository above the library instead of a damaged one', async () => {
    const { folderPath, environment, gitRepository, runGit } = await createRepository();
    await gitRepository.commitAll('outer');
    const innerFolderPath = path.join(folderPath, 'inner');
    await writeFiles(innerFolderPath, { '.git/HEAD': '', 'h4w8c2nt/book.json': '{}' });
    const innerRepository = new GitRepository(innerFolderPath, environment);

    expect(await innerRepository.commitAll('inner')).toMatchObject({ problem: 'gitError' });
    expect(await innerRepository.findUnsavedChanges()).toMatchObject({ problem: 'gitError' });
    expect(runGit('log', '--format=%s')).toBe('outer\n');
  });

  it('ignores variables that point to another repository', async () => {
    const { folderPath, environment, runGit } = await createRepository();
    const otherFolderPath = await createTemporaryFolder();
    const gitRepository = new GitRepository(folderPath, {
      ...environment,
      GIT_DIR: path.join(otherFolderPath, '.git'),
    });

    expect(await gitRepository.commitAll('first')).toEqual({ status: 'committed' });
    expect(runGit('log', '--format=%s')).toBe('first\n');
  });

  it('reports missing git', async () => {
    const { folderPath } = await createRepository();
    const gitRepository = new GitRepository(folderPath, { PATH: folderPath });

    expect(await gitRepository.commitAll('first')).toMatchObject({
      status: 'failed',
      problem: 'gitMissing',
    });
  });

  it('reports a missing identity', async () => {
    const { gitRepository } = await createRepository('[user]\n\tname = Test\n');

    expect(await gitRepository.commitAll('first')).toMatchObject({
      status: 'failed',
      problem: 'identityMissing',
      details: expect.stringContaining('user.email') as string,
    });
  });

  it('does not commit outside a branch', async () => {
    const { folderPath, gitRepository, runGit } = await createRepository();
    await gitRepository.commitAll('first');
    runGit('checkout', '--quiet', '--detach');
    await writeFiles(folderPath, { 'h4w8c2nt/data/aaaaaaaa.txt': 'Changed\n' });

    expect(await gitRepository.commitAll('second')).toMatchObject({ problem: 'detachedHead' });
    expect(runGit('log', '--format=%s')).toBe('first\n');
  });

  it('does not commit unresolved conflicts', async () => {
    const { folderPath, gitRepository, runGit } = await createRepository();
    const notePath = 'h4w8c2nt/data/aaaaaaaa.txt';
    await gitRepository.commitAll('first');
    runGit('switch', '--quiet', '--create', 'drafts');
    await writeFiles(folderPath, { [notePath]: 'Drafts\n' });
    await gitRepository.commitAll('drafts');
    runGit('switch', '--quiet', 'main');
    await writeFiles(folderPath, { [notePath]: 'Main\n' });
    await gitRepository.commitAll('main');
    expect(() => runGit('merge', 'drafts')).toThrow();

    expect(await gitRepository.commitAll('merge')).toMatchObject({
      problem: 'unresolvedConflicts',
    });
  });

  it('reports a git error and works again after it is gone', async () => {
    const { folderPath, gitRepository } = await createRepository();
    await gitRepository.commitAll('first');
    await writeFiles(folderPath, { '.git/index.lock': '', 'new.txt': '' });

    expect(await gitRepository.commitAll('second')).toMatchObject({
      problem: 'gitError',
      details: expect.stringContaining('index.lock') as string,
    });

    await fs.rm(path.join(folderPath, '.git/index.lock'));
    expect(await gitRepository.commitAll('second')).toEqual({ status: 'committed' });
  });
});

describe('findUnsavedChanges', () => {
  it('lists changed, new and deleted notes and books', async () => {
    const { folderPath, gitRepository } = await createRepository();
    await writeFiles(folderPath, { 'h4w8c2nt/data/bbbbbbbb.txt': 'B\n' });

    expect(await gitRepository.findUnsavedChanges()).toEqual({
      status: 'available',
      hasChanges: true,
      noteIds: { h4w8c2nt: ['aaaaaaaa', 'bbbbbbbb'] },
      bookIds: ['h4w8c2nt'],
    });

    await gitRepository.commitAll('first');
    expect(await gitRepository.findUnsavedChanges()).toEqual({
      status: 'available',
      hasChanges: false,
      noteIds: {},
      bookIds: [],
    });

    await fs.rm(path.join(folderPath, 'h4w8c2nt/data/aaaaaaaa.txt'));
    await writeFiles(folderPath, {
      'h4w8c2nt/data/bbbbbbbb.txt': 'Changed\n',
      'h4w8c2nt/data/cccccccc.txt': 'New\n',
    });
    expect(await gitRepository.findUnsavedChanges()).toMatchObject({
      noteIds: { h4w8c2nt: ['aaaaaaaa', 'bbbbbbbb', 'cccccccc'] },
      bookIds: [],
    });
  });

  it('reports missing git', async () => {
    const { folderPath } = await createRepository();

    expect(await new GitRepository(folderPath, {}).findUnsavedChanges()).toMatchObject({
      problem: 'gitMissing',
    });
  });
});

describe('a missing library folder', () => {
  it('is reported as it is, not as missing git', async () => {
    const { folderPath, gitRepository } = await createRepository();
    await fs.rm(folderPath, { recursive: true });

    expect(await gitRepository.commitAll('message')).toMatchObject({
      status: 'failed',
      problem: 'gitError',
      details: expect.stringContaining('does not exist') as string,
    });
    await expect(fs.access(folderPath)).rejects.toThrow('ENOENT');
  });
});
