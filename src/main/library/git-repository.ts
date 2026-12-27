import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import type {
  GitFailure,
  GitProblem,
  SaveLibraryResult,
  UnsavedChangesResult,
} from '../../shared/library';
import { OperationQueue } from '../../shared/operation-queue';
import { getErrorCode, isFolder } from './file-system';

const commandTimeoutMilliseconds = 60_000;
const maximumOutputBytes = 64 * 1024 * 1024;

// These variables would redirect git to another repository.
const repositoryVariableNames = [
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_DIR',
  'GIT_INDEX_FILE',
  'GIT_NAMESPACE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_PREFIX',
  'GIT_WORK_TREE',
];

interface GitOutput {
  exitCode: number;
  standardOutput: string;
  standardError: string;
}

class GitError extends Error {
  readonly problem: GitProblem;

  constructor(problem: GitProblem, message: string) {
    super(message);
    this.problem = problem;
  }
}

/** The git repository of a library, used through the git installed on the system. */
export class GitRepository {
  private readonly operationQueue = new OperationQueue();
  private readonly folderPath: string;
  private readonly environment: NodeJS.ProcessEnv;

  constructor(folderPath: string, environment: NodeJS.ProcessEnv = process.env) {
    this.folderPath = folderPath;
    this.environment = {
      ...Object.fromEntries(
        Object.entries(environment).filter(([name]) => !repositoryVariableNames.includes(name)),
      ),
      // When the repository of the library is damaged, git would go on to the folders above and
      // commit the notes to a repository that has nothing to do with them.
      GIT_CEILING_DIRECTORIES: path.dirname(folderPath),
      GIT_TERMINAL_PROMPT: '0',
      LC_ALL: 'C',
    };
  }

  /** Commits all changes in the library to the current branch. */
  commitAll(message: string): Promise<SaveLibraryResult> {
    return this.runOperation(async (): Promise<SaveLibraryResult> => {
      await this.ensureRepository();
      await this.assertCommitIsPossible();
      // Temporary files belong to writes in progress.
      await this.runGit(['add', '--all', '--', '.', ':(exclude,glob)**/.*.tmp']);
      const { exitCode } = await this.runGit(['diff', '--cached', '--quiet'], [0, 1]);

      if (exitCode === 0) {
        return { status: 'nothingToCommit' };
      }

      await this.runGit(['commit', '--quiet', '--message', message]);

      return { status: 'committed' };
    });
  }

  /** Differences between the files on disk and the last commit. */
  findUnsavedChanges(): Promise<UnsavedChangesResult> {
    return this.runOperation(async (): Promise<UnsavedChangesResult> => {
      await this.ensureRepository();
      const { standardOutput } = await this.runGit([
        '--no-optional-locks',
        'status',
        '--porcelain',
        '--no-renames',
        '--untracked-files=all',
        '-z',
        '--',
        '.',
        ':(exclude,glob)**/.*.tmp',
      ]);
      const filePaths = standardOutput
        .split('\0')
        .filter((entry) => entry !== '')
        .map((entry) => entry.slice(3));
      const noteIds: Record<string, string[]> = {};
      const bookIds: string[] = [];

      for (const filePath of filePaths) {
        const [, bookId, noteId] = /^([a-z0-9]{8})\/data\/([a-z0-9]{8})\.txt$/.exec(filePath) ?? [];

        if (bookId && noteId) {
          (noteIds[bookId] ??= []).push(noteId);
        }

        const [, changedBookId] = /^([a-z0-9]{8})\/book\.json$/.exec(filePath) ?? [];

        if (changedBookId) {
          bookIds.push(changedBookId);
        }
      }

      return { status: 'available', hasChanges: filePaths.length > 0, noteIds, bookIds };
    });
  }

  /** Resolves when all operations that have already started are finished. */
  async waitForPendingOperations(): Promise<void> {
    await this.operationQueue.run(() => Promise.resolve());
  }

  private runOperation<Result>(operation: () => Promise<Result>): Promise<Result | GitFailure> {
    return this.operationQueue.run(async () => {
      try {
        // Otherwise the system reports that git itself was not found.
        if (!(await isFolder(this.folderPath))) {
          throw new GitError('gitError', `The library folder ${this.folderPath} does not exist`);
        }

        return await operation();
      } catch (error) {
        return {
          status: 'failed',
          problem: error instanceof GitError ? error.problem : 'gitError',
          details: error instanceof Error ? error.message : String(error),
        };
      }
    });
  }

  /** Creates a repository unless the library folder itself has one. */
  private async ensureRepository(): Promise<void> {
    try {
      await fs.access(path.join(this.folderPath, '.git'));
    } catch {
      await this.runGit(['init', '--quiet']);
      await this.runGit(['symbolic-ref', 'HEAD', 'refs/heads/main']);
    }
  }

  private async assertCommitIsPossible(): Promise<void> {
    for (const settingName of ['user.name', 'user.email']) {
      const { standardOutput } = await this.runGit(['config', '--get', settingName], [0, 1]);

      if (standardOutput.trim() === '') {
        throw new GitError('identityMissing', `git setting ${settingName} is not configured`);
      }
    }

    const { exitCode } = await this.runGit(['symbolic-ref', '--quiet', 'HEAD'], [0, 1]);

    if (exitCode === 1) {
      throw new GitError('detachedHead', 'The library is not on a branch');
    }

    const { standardOutput } = await this.runGit(['ls-files', '--unmerged']);

    if (standardOutput !== '') {
      throw new GitError('unresolvedConflicts', 'The library has unresolved merge conflicts');
    }
  }

  private async runGit(
    gitArguments: readonly string[],
    expectedExitCodes: readonly number[] = [0],
  ): Promise<GitOutput> {
    const gitPath = await findExecutable('git', this.environment);

    if (!gitPath) {
      throw new GitError('gitMissing', 'git was not found');
    }

    const output = await runProcess(gitPath, gitArguments, this.folderPath, this.environment);

    if (!expectedExitCodes.includes(output.exitCode)) {
      const details = output.standardError.trim() || output.standardOutput.trim();
      throw new GitError('gitError', details || `git ${gitArguments[0]} failed`);
    }

    return output;
  }
}

/**
 * Finds a program by PATH only. Starting it by a bare name on Windows would first look in
 * the current folder, so a library could bring its own `git.exe`.
 */
async function findExecutable(
  name: string,
  environment: NodeJS.ProcessEnv,
): Promise<string | null> {
  const isWindows = process.platform === 'win32';
  const pathValue =
    Object.entries(environment).find(([variableName]) =>
      isWindows ? variableName.toUpperCase() === 'PATH' : variableName === 'PATH',
    )?.[1] ?? '';

  for (const folderPath of pathValue.split(path.delimiter)) {
    if (!path.isAbsolute(folderPath)) {
      continue;
    }

    const executablePath = path.join(folderPath, isWindows ? `${name}.exe` : name);

    try {
      await fs.access(executablePath, constants.X_OK);

      return executablePath;
    } catch {
      // Not in this folder.
    }
  }

  return null;
}

function runProcess(
  executablePath: string,
  processArguments: readonly string[],
  folderPath: string,
  environment: NodeJS.ProcessEnv,
): Promise<GitOutput> {
  return new Promise((resolve, reject) => {
    execFile(
      executablePath,
      processArguments,
      {
        cwd: folderPath,
        env: environment,
        maxBuffer: maximumOutputBytes,
        timeout: commandTimeoutMilliseconds,
        windowsHide: true,
      },
      (error, standardOutput, standardError) => {
        const exitCode = error ? error.code : 0;

        if (typeof exitCode === 'number') {
          resolve({ exitCode, standardOutput, standardError });
        } else {
          reject(new Error(`git did not finish: ${getErrorCode(error) ?? 'timeout'}`));
        }
      },
    );
  });
}
