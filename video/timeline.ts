export const framesPerSecond = 30;

/** The application takes the upper part of the video, captions the rest. */
export const videoSize = { width: 1920, height: 1080 };
export const applicationHeight = 944;

export interface TimedFrame {
  fileName: string;
  frameCount: number;
}

/** Shown from this frame until the next text of the same kind, or until `endFrame`. */
export interface TimedText<Content> {
  startFrame: number;
  endFrame: number;
  content: Content;
}

export type ShownText =
  | { kind: 'caption'; chapter: string; text: string }
  | { kind: 'key'; label: string }
  | { kind: 'card'; title: string; lines: string[] };

/** Everything that is needed to assemble the video without the application. */
export interface Timeline {
  frames: TimedFrame[];
  texts: TimedText<ShownText>[];
}

export function countFrames({ frames }: Timeline): number {
  return frames.reduce((total, { frameCount }) => total + frameCount, 0);
}

/** Puts parts one after another. */
export function joinTimelines(parts: readonly Timeline[]): Timeline {
  const joined: Timeline = { frames: [], texts: [] };

  for (const part of parts) {
    const partStart = countFrames(joined);
    joined.frames.push(...part.frames);
    joined.texts.push(
      ...part.texts.map(({ startFrame, endFrame, content }) => ({
        startFrame: startFrame + partStart,
        endFrame: endFrame + partStart,
        content,
      })),
    );
  }

  return joined;
}
