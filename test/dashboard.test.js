import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { roomsFrom, loadPlugins, bindSession } from '../src/rooms.js';
import { startDashboard, snapshot } from '../src/dashboard.js';
import { DJ } from '../src/dj.js';
import { commandList, panel, recap } from '../src/panel.js';

const one = '123456789012345678', two = '987654321098765432';
const library = [23, 41, 75].map((energy, i) => ({
  id: String(i), title: 'Noise ' + i, artist: '', energy, frames: 500, file: 'private/path.wav',
}));

function fixture() {
  const rooms = roomsFrom({ GUILD_IDS: one + ', ' + two });
  for (const room of rooms.values()) {
    room.ready = true;
    bindSession(room, end => ({
      id: room.id + '-session', dj: new DJ(library, 'build'), people: () => new Set(['listener']),
      control: { frame: 20 }, channel: { name: 'Lounge' }, end,
      pause(p) { this.paused = p; }, skip() { this.dj.advance(); }, refresh() {},
    })).dj.advance();
  }
  return rooms;
}

test('separate server sessions and recaps, including late close notifications', () => {
  const rooms = fixture();
  const first = rooms.get(one), other = rooms.get(two);
  const old = first.active;
  old.dj.votes.set('A', 1);
  old.dj.request(library[2], 'B');
  assert.equal(other.active.dj.queue.length, 0);
  assert.equal(other.active.dj.votes.size, 0);
  assert.throws(() => bindSession(first, () => ({})));
  old.end('summary');
  assert.equal(first.last, 'summary');
  assert.equal(other.last, null);
  assert.ok(other.active);
  const replacement = bindSession(first, () => ({}));
  old.end('duplicate');
  assert.equal(first.active, replacement);
  assert.equal(first.last, 'summary');
});

test('single-server configuration stays compatible and rejects ambiguous IDs', () => {
  assert.equal(roomsFrom({ GUILD_ID: one }).get(one).lang, 'en');
  assert.equal(roomsFrom({ GUILD_IDS: one + ',' + one }).size, 1);
  assert.throws(() => roomsFrom({ GUILD_IDS: '123,no' }));
  assert.throws(() => roomsFrom({ GUILD_ID: one, BOT_LANGUAGE: 'bad' }));
});

test('custom radio curve appears in Spanish controls and drives the real scheduler', async () => {
  const plugins = await loadPlugins();
  const orbit = plugins.find(p => p.id === 'orbit');
  const cmd = commandList(plugins, 'es').find(c => c.name === 'radio');
  assert.equal(cmd.options[0].choices.find(c => c.value === 'orbit').name, 'Orbit');
  assert.match(cmd.description, /energía/);
  const s = fixture().get(one).active;
  s.dj.lang = 'es';
  s.dj.arc = 'orbit';
  assert.equal(s.dj.target.energy, orbit.curve[1]);
  assert.match(JSON.stringify(panel(s)), /EN VIVO/);
  assert.match(JSON.stringify(recap(s.dj)), /RESUMEN/);
});

test('invalid plugins cannot replace a built-in or partially install', async t => {
  const path = await mkdtemp(join(tmpdir(), 'cm-test-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  const curves = { build: [1, 2] };
  const write = (filename, id, curve) => writeFile(join(path, filename + '.json'), JSON.stringify({ id, name: 'Test', curve }));
  await write('a', 'custom', [1, 2]);
  for (const [id, curve] of [['build', [3,4]], ['off', [1,2]], ['custom', [1,2]], ['ok', [0,101]], ['ok', [1]]]) {
    await write('b', id, curve);
    await assert.rejects(loadPlugins(path, curves));
    assert.deepEqual(curves, { build: [1, 2] });
  }
});

test('dashboard serves a private catalog without file paths or listener identities', async t => {
  const rooms = fixture();
  const { server, url } = await startDashboard({ rooms, library, port: 0 });
  t.after(() => server.close());
  const { origin, hash } = new URL(url);
  const headers = { authorization: 'Bearer ' + hash.slice(1) };
  assert.ok(hash.length > 60);
  assert.equal((await fetch(origin + '/api/catalog')).status, 401);
  const catalog = await (await fetch(origin + '/api/catalog', { headers })).json();
  assert.equal(catalog.rooms.length, 2);
  assert.ok(!('file' in catalog.library[0]));
  assert.doesNotMatch(JSON.stringify(snapshot(rooms.get(one))), /private|listener"/);
  for (const file of ['/', '/app.js', '/art.js', '/style.css', '/favicon.svg']) {
    assert.equal((await fetch(origin + file)).status, 200);
  }
});

test('operator controls target the selected room and reject stale updates', async t => {
  const rooms = fixture();
  const { server, url } = await startDashboard({ rooms, library, port: 0 });
  t.after(() => server.close());
  const { origin, hash } = new URL(url);
  const session = rooms.get(one).active;
  const send = async (action, value, id = one, site = origin) => {
    const response = await fetch(origin + '/api/control?room=' + id, {
      method: 'POST', headers: { origin: site, authorization: 'Bearer ' + hash.slice(1), 'content-type': 'application/json' },
      body: JSON.stringify({ action, value, session: session.id, turn: 1 }),
    });
    return response.status;
  };
  assert.equal(await send('pause', null, one, 'https://example.com'), 403);
  assert.equal(await send('pause', null, two), 409);
  assert.equal(await send('pause'), 200);
  assert.equal(session.paused, true);
  assert.ok(!rooms.get(two).active.paused);
  assert.equal(await send('resume'), 200);
  assert.equal(await send('add','2'), 200);
  assert.equal(await send('add','2'), 409);
  assert.equal(session.dj.queue.length, 1);
  assert.equal(await send('remove','2'), 200);
  assert.equal(session.dj.queue.length, 0);
  assert.equal(await send('mode','rush'), 200);
  assert.equal(session.dj.arc, 'rush');
  assert.equal(await send('mode','missing'), 409);
  assert.equal(await send('skip'), 200);
  assert.equal(await send('stop'), 409);
  assert.ok(rooms.get(one).active);
});
