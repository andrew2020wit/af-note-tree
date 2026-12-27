/** The page and its pictures come from the main process under this scheme. */
export const applicationScheme = 'app';
export const backgroundPictureHost = 'backgrounds';

/** A larger picture would take too much memory and could make scrolling uneven. */
export const maximumPictureSide = 4096;
export const maximumPictureFileMegabytes = 20;

/** The name is made from the content, so it also tells whether the copy is still the same. */
export interface PictureCopy {
  fileName: string;
  /** Of the file that the user has chosen. */
  originalName: string;
}

export type PictureProblem =
  | { reason: 'unsupported' }
  | { reason: 'damaged' }
  | { reason: 'animated' }
  | { reason: 'fileTooLarge' }
  | { reason: 'tooManyPixels'; width: number; height: number };

export type CopyPictureResult =
  { status: 'copied'; picture: PictureCopy } | { status: 'rejected'; problem: PictureProblem };

export type ChoosePictureResult = CopyPictureResult | { status: 'cancelled' };

export function getPictureUrl(fileName: string): string {
  return `${applicationScheme}://${backgroundPictureHost}/${fileName}`;
}

/** Names of copies are a part of URLs and paths, so nothing else may be accepted. */
export function isPictureFileName(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{32}\.(png|jpg|webp)$/.test(value);
}
