import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { arcs } from './dj.js';

export function roomsFrom(env) {
  const ids = (env.GUILD_IDS || env.GUILD_ID || '').split(',').map(id => id.trim());
  const lang = env.BOT_LANGUAGE || 'en';
  if (ids.some(id => !/^\d{17,20}$/.test(id))) throw Error('Set GUILD_IDS or GUILD_ID in .env');
  if (!['en', 'es'].includes(lang)) throw Error('BOT_LANGUAGE must be en or es');
  return new Map(ids.map(id => [id, { id, name: id, lang, active: null, last: null, ready: false }]));
}

// Radio plugins are data. Loading a new curve never executes third-party JS.
export async function loadPlugins(directory = 'plugins', curves = arcs) {
  const extra = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const plugin = JSON.parse(await readFile(join(directory, entry.name), 'utf8'));
    const { id, name, curve } = plugin ?? {};
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,19}$/.test(id) || id === 'off'
        || id in curves || extra.some(p => p.id === id) || extra.length >= 21
        || typeof name !== 'string' || !name.trim() || name.length > 40
        || !Array.isArray(curve) || curve.length < 2 || curve.length > 32
        || curve.some(n => !Number.isInteger(n) || n < 0 || n > 100)) {
      throw Error('Invalid or duplicate radio plugin: ' + entry.name);
    }
    extra.push({ id, name, curve });
  }
  for (const p of extra) curves[p.id] = Object.freeze(p.curve);
  return extra;
}

export function bindSession(room, create) {
  if (room.active) throw Error('A set is already active');
  const session = create(summary => {
    if (room.active === session) {
      room.last = summary;
      room.active = null;
    }
  });
  room.active = session;
  return session;
}
