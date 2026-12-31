import { pathToFileURL } from 'node:url';

import { net, protocol } from 'electron';

import { applicationScheme, backgroundPictureHost } from '../shared/background-picture';
import type { BackgroundPictures } from './backgrounds/background-pictures';
import { resolveRendererFilePath } from './renderer-location';

const contentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  // Angular adds component styles as <style> elements.
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: ${applicationScheme}://${backgroundPictureHost}`,
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
  // A string can never become HTML or a script, except for what Angular itself has checked.
  "require-trusted-types-for 'script'",
  'trusted-types angular',
].join('; ');

/** Must be called before the application is ready. */
export function registerRendererScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: applicationScheme,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
    },
  ]);
}

export function serveRenderer(
  rendererFolderPath: string,
  backgroundPictures: BackgroundPictures,
): void {
  protocol.handle(applicationScheme, async (request) => {
    const { host, pathname } = new URL(request.url);

    if (host === backgroundPictureHost) {
      return servePicture(backgroundPictures, pathname.slice(1));
    }

    const filePath = resolveRendererFilePath(rendererFolderPath, request.url);

    if (!filePath) {
      return new Response(null, { status: 404 });
    }

    try {
      const fileResponse = await net.fetch(pathToFileURL(filePath).toString());
      const headers = new Headers(fileResponse.headers);
      headers.set('Content-Security-Policy', contentSecurityPolicy);

      return new Response(fileResponse.body, { status: fileResponse.status, headers });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

async function servePicture(
  backgroundPictures: BackgroundPictures,
  fileName: string,
): Promise<Response> {
  try {
    const picture = await backgroundPictures.read(fileName);

    if (picture) {
      return new Response(new Uint8Array(picture.content), {
        headers: {
          'Content-Type': picture.contentType,
          'X-Content-Type-Options': 'nosniff',
          // The page has another origin. It needs this to find the average color.
          'Access-Control-Allow-Origin': '*',
        },
      });
    }
  } catch (error) {
    console.error(`Could not read the picture ${fileName}`, error);
  }

  return new Response(null, { status: 404 });
}
