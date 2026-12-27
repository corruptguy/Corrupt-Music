import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { once } from 'node:events';
import { createAudioResource, StreamType } from '@discordjs/voice';
import { scan, ffmpeg } from '../src/library.js';
import { mix, encode } from '../src/mixer.js';
import { DJ } from '../src/dj.js';

test('indexes the other supported formats from local files', async t => {
  const root = await mkdtemp(resolve('corrupt-test-'));
  t.after(() => rm(root, { force: true, recursive: true, maxRetries: 3 }));
  const formats = ['mp3', 'm4a', 'ogg', 'opus', 'aac'];
  for (const ext of formats) {
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i',
      'anoisesrc=d=1.5:r=48000:seed=1', resolve(root, 'fixture-' + ext + '.' + ext)], { windowsHide: true });
  }
  const tracks = await scan(root, root);
  assert.deepEqual(tracks.map(t => t.title), formats.sort().map(ext => 'fixture-' + ext));
});

async function fixture(t) {
  const root = await mkdtemp(resolve('corrupt-test-'));
  t.after(() => rm(root, { force: true, recursive: true, maxRetries: 3 }));
  for (const filename of ['[20] Noise A.wav', 'Noise B.flac']) {
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i',
      'anoisesrc=d=3:a=0.12:r=48000:seed=7', resolve(root, filename)], { windowsHide: true });
  }
  const tracks = await scan(root, root);
  assert.equal(tracks.length, 2);
  assert.deepEqual(await scan(root, root), tracks);
  const dj = new DJ(tracks);
  dj.request(tracks[0], 'A');
  dj.request(tracks[1], 'B');
  return dj;
}

test('decodes, analyzes and crossfades two noise fixtures into live Discord Opus packets', async t => {
  const dj = await fixture(t);
  assert.equal(dj.library[0].energy, 20);
  assert.equal(dj.library[0].frames, 150);
  assert.ok(dj.library[1].energy > 0 && dj.library[1].energy <= 100);
  const stream = Readable.from(encode(mix(dj, {})), { highWaterMark: 1 });
  const resource = createAudioResource(stream, { inputType: StreamType.Opus });
  const packets = [];
  stream.on('data', packet => packets.push(packet));
  await once(stream, 'end');
  assert.equal(resource.playStream, stream);
  assert.equal(packets.length, 250); // 150 + 150 less a one-second overlap
  assert.ok(packets.every(p => Buffer.isBuffer(p) && p.length > 3));
  assert.equal(dj.history.length, 2);
});

test('skip moves to the next track and abort releases decoder processes', async t => {
  const dj = await fixture(t);
  const abort = new AbortController();
  const control = { signal: abort.signal };
  const stream = mix(dj, control);
  assert.equal((await stream.next()).value.length, 3840);
  control.skip = true;
  assert.equal((await stream.next()).value.length, 3840);
  assert.equal(dj.current.user, 'B');
  assert.equal(dj.history[0].skipped, true);
  abort.abort();
  assert.ok((await stream.next()).done);
});
