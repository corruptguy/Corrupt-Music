import { readdir, readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve, parse } from 'node:path';
import { createHash } from 'node:crypto';
import { path as binary } from '@seankit/ffmpeg';

export const ffmpeg = process.env.FFMPEG_PATH || binary || 'ffmpeg';

export async function* decode(file, analysis = false, signal) {
  const proc = spawn(ffmpeg, [
    '-nostdin', '-v', 'error', '-protocol_whitelist', 'file',
    '-format_whitelist', 'mp3,wav,flac,ogg,mov,mp4,m4a,3gp,3g2,mj2,aac',
    '-i', file, '-map', '0:a:0', '-vn', '-sn', '-dn',
    '-ac', analysis ? '1' : '2', '-ar', analysis ? '8000' : '48000',
    '-f', 's16le', 'pipe:1',
  ], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  const result = new Promise(resolve => {
    proc.once('error', () => resolve(false));
    proc.once('close', code => resolve(code === 0));
  });
  const kill = () => { if (proc.exitCode === null) proc.kill(); };
  signal?.addEventListener('abort', kill, { once: true });
  try {
    if (signal?.aborted) return;
    yield* proc.stdout;
    if (!await result && !signal?.aborted) throw new Error('FFmpeg decoding failed');
  } finally {
    signal?.removeEventListener('abort', kill);
    kill();
  }
}

// Measure 50 ms windows. A bright, dense recording with frequent attacks
// scores higher. These are heuristics, so the filename can override the score.
export async function analyze(file) {
  let samples = 0, previous = 0, power = 0, delta = 0, total = 0;
  let last = 0, active = 0, attacks = 0, bright = 0, odd = null;
  for await (let chunk of decode(file, true)) {
    if (odd !== null) chunk = Buffer.concat([Buffer.from([odd]), chunk]);
    odd = chunk.length % 2 ? chunk.at(-1) : null;
    for (let i = 0; i + 1 < chunk.length; i += 2) {
      const x = chunk.readInt16LE(i) / 32768;
      power += x * x;
      delta += (x - previous) ** 2;
      previous = x;
      if (++samples % 400) continue;
      const rms = Math.sqrt(power / 400);
      total += power;
      if (rms > 0.003) {
        active++;
        bright += Math.min(1, Math.sqrt(delta / power));
        if (rms > last * 1.55) attacks++;
      }
      last = rms;
      power = delta = 0;
    }
  }
  if (samples < 8000 || !active) throw new Error('Silent or shorter than a second');
  const rms = Math.sqrt(total / samples);
  const energy = Math.min(100, Math.round(45 * bright / active
    + 32 * Math.min(1, rms / 0.16) + 23 * Math.min(1, attacks * 4 / active)));
  return { energy, frames: Math.round(samples / 160), gain: Math.min(1.8, 0.09 / rms) };
}

export async function scan(directory = 'music', cacheDir = '.corrupt') {
  await mkdir(directory, { recursive: true });
  await mkdir(cacheDir, { recursive: true });
  const index = resolve(cacheDir, 'index-v1.json');
  let cache = {};
  try { cache = JSON.parse(await readFile(index, 'utf8')); } catch { /* first run */ }
  const tracks = [], updated = {};
  for (const item of await readdir(directory, { withFileTypes: true })) {
    if (!item.isFile() || !/\.(mp3|flac|wav|m4a|ogg|opus|aac)$/i.test(item.name)) continue;
    const file = resolve(directory, item.name);
    const id = createHash('sha256').update(item.name).digest('hex').slice(0, 24);
    try {
      const { size, mtimeMs } = await stat(file);
      const key = [id, size, mtimeMs].join('-');
      const info = updated[key] = cache?.[key] ?? await analyze(file);
      const raw = parse(item.name).name;
      const tag = raw.match(/^\[(100|\d{1,2})\]\s*/);
      const title = raw.slice(tag?.[0].length ?? 0).trim() || raw;
      const artist = title.includes(' - ') ? title.split(' - ')[0] : '';
      tracks.push({ id, file, title, artist, ...info, energy: tag ? Number(tag[1]) : info.energy });
    } catch (err) {
      console.warn('Skipping', item.name, err.message);
    }
  }
  await writeFile(index, JSON.stringify(updated));
  return tracks.sort((a, b) => a.title.localeCompare(b.title));
}
