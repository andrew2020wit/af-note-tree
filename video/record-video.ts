/**
 * Records the video guide with the packaged application, see `scenario.md`.
 *
 *     node video/record-video.ts [--language=en] [--assemble-only]
 */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { parseArgs } from 'node:util';

import { recordFilledLibrary, recordFirstSteps } from './scenes.ts';
import { textsByLanguage } from './texts.ts';
import { countFrames, framesPerSecond, joinTimelines, type Timeline } from './timeline.ts';
import { assembleVideo } from './video-assembly.ts';
import { VideoRecorder } from './video-recorder.ts';

const { values } = parseArgs({
  options: {
    language: { type: 'string', default: 'en' },
    // Uses the frames of the previous recording, for example after a change of the styles.
    'assemble-only': { type: 'boolean', default: false },
  },
});
const { language } = values;
const texts = textsByLanguage[language];

if (!texts) {
  throw new Error(`There are no texts in this language: ${language}`);
}

const outputPath = path.resolve('video/output');
const framesPath = path.join(outputPath, `frames-${language}`);
const timelinePath = path.join(framesPath, 'timeline.json');
const videoPath = path.join(outputPath, `af-note-tree-guide.${language}.mp4`);

if (!values['assemble-only']) {
  await fs.rm(framesPath, { recursive: true, force: true });
  await fs.mkdir(framesPath, { recursive: true });
  const firstRecorder = new VideoRecorder(framesPath, 'first-steps');
  const secondRecorder = new VideoRecorder(framesPath, 'filled-library');

  // Each part runs its own application with its own folders.
  await Promise.all([
    (async () => {
      firstRecorder.showCard(texts.opening, 3.5);
      await recordFirstSteps(firstRecorder, texts);
    })(),
    (async () => {
      await recordFilledLibrary(secondRecorder, texts);
      secondRecorder.showCard(texts.closing, 4);
    })(),
  ]);
  const recordedTimeline = joinTimelines([firstRecorder.timeline, secondRecorder.timeline]);
  await fs.writeFile(timelinePath, JSON.stringify(recordedTimeline, null, 2));
}

const timeline = JSON.parse(await fs.readFile(timelinePath, 'utf8')) as Timeline;
await assembleVideo(timeline, framesPath, videoPath);
const { size } = await fs.stat(videoPath);
const seconds = countFrames(timeline) / framesPerSecond;
console.log(`${videoPath}: ${seconds.toFixed(1)} s, ${(size / 1_000_000).toFixed(1)} MB`);
