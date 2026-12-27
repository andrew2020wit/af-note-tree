import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

import { isRendererUrl, packagedRendererUrl, resolveRendererFilePath } from './renderer-location';

describe('isRendererUrl', () => {
  it('accepts pages of the renderer', () => {
    expect(isRendererUrl('app://renderer/index.html', packagedRendererUrl)).toBe(true);
    expect(isRendererUrl('http://127.0.0.1:4200/', 'http://127.0.0.1:4200')).toBe(true);
  });

  it('rejects everything else', () => {
    expect(isRendererUrl('app://other/', packagedRendererUrl)).toBe(false);
    expect(isRendererUrl('https://example.com/', packagedRendererUrl)).toBe(false);
    expect(isRendererUrl('http://127.0.0.1:4201/', 'http://127.0.0.1:4200')).toBe(false);
    expect(isRendererUrl('', packagedRendererUrl)).toBe(false);
  });
});

describe('resolveRendererFilePath', () => {
  const rendererFolderPath = path.resolve('renderer');

  it('returns index.html for the root', () => {
    expect(resolveRendererFilePath(rendererFolderPath, packagedRendererUrl)).toBe(
      path.join(rendererFolderPath, 'index.html'),
    );
  });

  it('returns files inside the folder', () => {
    expect(resolveRendererFilePath(rendererFolderPath, 'app://renderer/media/font.woff2')).toBe(
      path.join(rendererFolderPath, 'media', 'font.woff2'),
    );
  });

  it.each([
    'app://renderer/..%2Fsecret.txt',
    'app://renderer/..%5Csecret.txt',
    'app://renderer/%2E%2E%2F%2E%2E%2Fsecret.txt',
    'app://renderer/%E0%A4%A',
  ])('rejects %s', (requestUrl) => {
    const filePath = resolveRendererFilePath(rendererFolderPath, requestUrl);

    // A backslash is an ordinary file name character outside Windows.
    if (path.sep === '/' && requestUrl.includes('%5C')) {
      expect(filePath).toBe(path.join(rendererFolderPath, '..\\secret.txt'));
    } else {
      expect(filePath).toBeNull();
    }
  });
});
