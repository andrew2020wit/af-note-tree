import { execFile } from 'node:child_process';
import * as path from 'node:path';
import { promisify } from 'node:util';

/** Handles of layouts, see `HKL` in the documentation of Windows. */
export interface KeyboardLayouts {
  currentLayout: number;
  installedLayouts: number[];
}

const timeoutMilliseconds = 10_000;

/** Prints the current layout and then all installed ones. */
const script = [
  "[void][Reflection.Assembly]::Load('System.Windows.Forms, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089')",
  '[System.Windows.Forms.InputLanguage]::CurrentInputLanguage.Handle',
  '[System.Windows.Forms.InputLanguage]::InstalledInputLanguages.Handle',
].join('; ');

/**
 * Asks Windows PowerShell, which is a part of Windows. A new process gets the layout that the user
 * has at the moment, the same as a new window. It takes about 0.2 seconds, so it is good only for
 * asking once.
 */
export async function readKeyboardLayouts(): Promise<KeyboardLayouts> {
  // The full path, so that no other program with this name is ever started.
  const executablePath = path.join(
    process.env['SystemRoot'] ?? 'C:\\Windows',
    'System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  );
  const { stdout } = await promisify(execFile)(
    executablePath,
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
    { timeout: timeoutMilliseconds, windowsHide: true },
  );

  return parseKeyboardLayouts(stdout);
}

export function parseKeyboardLayouts(output: string): KeyboardLayouts {
  const [currentLayout, ...installedLayouts] = (output.match(/\S+/g) ?? []).map(Number);

  if (
    currentLayout === undefined ||
    ![currentLayout, ...installedLayouts].every(Number.isInteger)
  ) {
    throw new Error(`Unexpected list of keyboard layouts: "${output}"`);
  }

  return { currentLayout, installedLayouts };
}
