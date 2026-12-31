import { existsSync, renameSync } from 'node:fs';
import * as path from 'node:path';

/**
 * Returns the folder for the settings and the state of the application. Versions up to 1.6.0 used
 * another name, so their folder is renamed. It must not be in use yet.
 */
export function prepareUserDataFolder(appDataPath: string, isDevelopment: boolean): string {
  const folderPath = path.join(
    appDataPath,
    isDevelopment ? 'af-note-tree-development' : 'af-note-tree',
  );
  const previousFolderPath = path.join(
    appDataPath,
    isDevelopment ? 'AF Note Tree Development' : 'AF Note Tree',
  );

  if (!existsSync(folderPath) && existsSync(previousFolderPath)) {
    try {
      renameSync(previousFolderPath, folderPath);
    } catch (error) {
      // The application then starts with default settings, and the previous folder stays as it was.
      console.error(`Could not rename ${previousFolderPath}`, error);
    }
  }

  return folderPath;
}
