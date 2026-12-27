import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { promisify } from 'node:util';

import {
  applicationHeight,
  countFrames,
  framesPerSecond,
  type ShownText,
  type TimedText,
  type Timeline,
  videoSize,
} from './timeline.ts';

const runProgram = promisify(execFile);
const iconPath = path.resolve('build/icon.ico');
/** The largest one, 256 pixels. Without a choice ffmpeg takes the smallest. */
const iconSizeIndex = 9;

const bandColor = '0x10292d';
const cardIconSize = 230;
const fadeSeconds = 0.5;

/** Colors are `&HAABBGGRR`. A key has a box: its outline is the padding. */
const styles = [
  'Style: Chapter,Segoe UI Semibold,30,&H00CDC274,&H00000000,&H00000000,1,0,0,7,70,480,0',
  'Style: Caption,Segoe UI,45,&H00FFFFFF,&H00000000,&H00000000,1,0,0,7,70,480,0',
  'Style: Key,Segoe UI Semibold,42,&H002D2910,&H00F0EFE8,&H00F0EFE8,3,12,0,6,0,0,0',
  'Style: Title,Segoe UI Semibold,110,&H00FFFFFF,&H00000000,&H00000000,1,0,0,8,0,0,0',
  'Style: Line,Segoe UI,54,&H00DDD6B8,&H00000000,&H00000000,1,0,0,8,0,0,0',
];

const subtitlesHeader = `[Script Info]
ScriptType: v4.00+
PlayResX: ${videoSize.width}
PlayResY: ${videoSize.height}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV
${styles.join('\n')}

[Events]
Format: Start, End, Style, Text
`;

/** Joins the recorded frames and the texts into a video that browsers can play. */
export async function assembleVideo(
  timeline: Timeline,
  framesPath: string,
  videoPath: string,
): Promise<void> {
  await createCard(path.join(framesPath, 'card.png'));
  await fs.writeFile(path.join(framesPath, 'frames.txt'), createFrameList(timeline));
  await fs.writeFile(path.join(framesPath, 'texts.ass'), createSubtitles(timeline.texts));

  const frameTotal = countFrames(timeline);
  const seconds = frameTotal / framesPerSecond;
  const filters = [
    `fps=${framesPerSecond}`,
    `pad=${videoSize.width}:${videoSize.height}:0:0:${bandColor}`,
    'subtitles=texts.ass',
    // Only at the end: the first frame is the picture of a video that is not playing yet.
    `fade=t=out:st=${seconds - fadeSeconds}:d=${fadeSeconds}`,
    'scale=out_color_matrix=bt709:out_range=tv',
    'format=yuv420p',
  ];

  await runFfmpeg(
    framesPath,
    ...['-f', 'concat', '-i', 'frames.txt', '-vf', filters.join(',')],
    ...['-frames:v', String(frameTotal)],
    ...['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '18'],
    ...['-tune', 'animation', '-g', String(framesPerSecond * 5)],
    ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
    // The beginning of the file is enough to start playing.
    ...['-movflags', '+faststart', '-map_metadata', '-1', videoPath],
  );
}

/** The background of titles. It continues into the band under it. */
async function createCard(cardPath: string): Promise<void> {
  const { width } = videoSize;
  await runFfmpeg(
    path.dirname(cardPath),
    ...['-f', 'lavfi', '-i', `color=${bandColor}:size=${width}x${applicationHeight},format=rgb24`],
    ...['-i', iconPath],
    ...[
      '-filter_complex',
      `[1:v:${iconSizeIndex}]scale=${cardIconSize}:-1:flags=lanczos[icon];[0][icon]overlay=(W-w)/2:230:format=rgb`,
    ],
    // The format of the screenshots: ffmpeg loses the time of a frame before a change of the format.
    ...['-pix_fmt', 'rgb24', '-frames:v', '1', cardPath],
  );
}

function createFrameList({ frames }: Timeline): string {
  const lines = frames.map(
    ({ fileName, frameCount }) =>
      `file '${fileName}'\nduration ${(frameCount / framesPerSecond).toFixed(6)}`,
  );

  // Without a file after it, the last duration is ignored.
  return `${lines.join('\n')}\nfile '${frames.at(-1)!.fileName}'\n`;
}

function createSubtitles(texts: readonly TimedText<ShownText>[]): string {
  const events = texts.flatMap(({ startFrame, endFrame, content }) => {
    const createEvent = (style: string, position: string, text: string): string =>
      `Dialogue: ${formatTime(startFrame)},${formatTime(endFrame)},${style},{${position}}${text}`;
    const middle = videoSize.width / 2;

    switch (content.kind) {
      case 'caption':
        return [
          createEvent('Chapter', '\\pos(70,962)', content.chapter),
          createEvent('Caption', '\\pos(70,998)', content.text),
        ];
      case 'key':
        return [createEvent('Key', '\\pos(1836,1012)', content.label)];
      case 'card':
        return [
          createEvent('Title', `\\pos(${middle},500)`, content.title),
          ...content.lines.map((line, i) =>
            createEvent('Line', `\\pos(${middle},${660 + i * 68})`, line),
          ),
        ];
    }
  });

  return `${subtitlesHeader}${events.join('\n')}\n`;
}

/** `h:mm:ss.cc` */
function formatTime(frame: number): string {
  const hundredths = Math.round((frame / framesPerSecond) * 100);
  const seconds = ((hundredths % 6000) / 100).toFixed(2).padStart(5, '0');
  const minutes = String(Math.floor(hundredths / 6000) % 60).padStart(2, '0');

  return `${Math.floor(hundredths / 360_000)}:${minutes}:${seconds}`;
}

/** Runs in the folder of the files: a full Windows path would need escaping inside filters. */
async function runFfmpeg(folderPath: string, ...ffmpegArguments: string[]): Promise<void> {
  try {
    await runProgram('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...ffmpegArguments], {
      cwd: folderPath,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error('ffmpeg was not found. Install it and add it to PATH.', { cause: error });
    }

    throw error;
  }
}
