import { createReadStream } from 'node:fs';
import { limits } from '../../../packages/contracts/index.ts';
import { spawn } from 'node:child_process';
import { mkdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

function run(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000 });
    let output = '';
    child.stdout.on('data', (chunk) => {
      if (output.length < 262144) output += chunk;
    });
    child.stderr.resume();
    child.once('error', (error: NodeJS.ErrnoException) =>
      reject(new Error(`${command} unavailable (${error.code || 'error'})`)),
    );
    child.once('close', (code) =>
      code === 0
        ? resolve(output)
        : reject(new Error(`${command} failed; check the audio format and installed FFmpeg`)),
    );
  });
}

export async function prepareAudio(input: string, directory: string, inputFormat?: string) {
  const safeInput = inputFormat ? ['-protocol_whitelist', 'file,pipe', '-f', inputFormat] : [];
  const metadata = JSON.parse(
    await run('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'a:0',
      '-show_entries',
      'stream=codec_type:format=duration',
      '-of',
      'json',
      ...safeInput,
      input,
    ]),
  );
  const duration = Number(metadata.format?.duration);
  if (
    !metadata.streams?.length ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    duration > limits.audioSeconds
  ) {
    throw new Error('Audio must contain a valid stream and last between 0 and 900 seconds');
  }
  await mkdir(directory, { recursive: true });
  const variants = [];
  for (const bitrate of [128, 192]) {
    const path = join(directory, `${bitrate}.mp3`);
    await run('ffmpeg', [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      ...safeInput,
      '-i',
      input,
      '-map',
      '0:a:0',
      '-vn',
      '-t',
      String(limits.audioSeconds),
      '-ac',
      '2',
      '-map_metadata',
      '-1',
      '-c:a',
      'libmp3lame',
      '-b:a',
      `${bitrate}k`,
      '-ar',
      '44100',
      path,
    ]);
    const bytes = (await stat(path)).size;
    variants.push({ bitrate, path, bytes });
  }
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(input)) digest.update(chunk);
  return { duration, variants, hash: digest.digest('hex') };
}

export async function checkAudioTools() {
  const [, encoders] = await Promise.all([
    run('ffprobe', ['-version']),
    run('ffmpeg', ['-hide_banner', '-encoders']),
  ]);
  if (!/\blibmp3lame\b/.test(encoders)) throw new Error('FFmpeg does not include the libmp3lame encoder');
}
