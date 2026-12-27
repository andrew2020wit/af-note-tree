import * as path from 'node:path';

import { applicationScheme } from '../shared/background-picture';

export const packagedRendererUrl = `${applicationScheme}://renderer/`;

/** Whether the URL belongs to the application's own page. */
export function isRendererUrl(url: string, rendererUrl: string): boolean {
  if (!URL.canParse(url)) {
    return false;
  }

  const parsedUrl = new URL(url);
  const parsedRendererUrl = new URL(rendererUrl);

  // `origin` is "null" for custom schemes, so compare its parts.
  return (
    parsedUrl.protocol === parsedRendererUrl.protocol && parsedUrl.host === parsedRendererUrl.host
  );
}

/** Maps a renderer URL to a file, or returns null when it points outside the renderer folder. */
export function resolveRendererFilePath(
  rendererFolderPath: string,
  requestUrl: string,
): string | null {
  let relativePath: string;

  try {
    relativePath = decodeURIComponent(new URL(requestUrl).pathname).replace(/^\/+/, '');
  } catch {
    return null;
  }

  const folderPath = path.resolve(rendererFolderPath);
  const filePath = path.resolve(folderPath, relativePath || 'index.html');

  return filePath.startsWith(folderPath + path.sep) ? filePath : null;
}
