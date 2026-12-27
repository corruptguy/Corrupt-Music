import { randomUUID } from 'node:crypto';
import { DJ } from './dj.js';
import { startDashboard } from './dashboard.js';
import { loadPlugins } from './rooms.js';

const plugins = await loadPlugins();
const library = [
  ['Nova Lane', 'Afterglow', 64, 248], ['Atlas Arc', 'Soft Focus', 51, 201],
  ['Solenne', 'Solar Drift', 74, 226], ['Ellis Vale', 'Low Tide', 30, 182],
  ['Mirage Unit', 'Glass Horizon', 82, 254], ['Yuna West', 'Blue Hour', 39, 199],
  ['Mono Pearl', 'Ultraviolet', 90, 274], ['Vesper Bay', 'First Light', 21, 210],
  ['Sky Assembly', 'Perihelion', 46, 240], ['Nova Lane', 'Cerulean', 62, 196],
  ['Kite Lines', 'Daybreak', 67, 221], ['June Lakes', 'Still Life', 12, 157],
].map(([artist, title, energy, seconds], i) => ({
  artist, title: artist + ' - ' + title, energy, frames: seconds * 50, id: String(i),
}));
const rooms = new Map();
for (const [id, name, mode, channel, listeners, order] of [
  ['club', 'Midnight Club', 'build', 'Lounge', 8, [7, 5, 0, 2, 4, 1, 3]],
  ['cafe', 'Daylight Café', 'late', 'Listening room', 4, [9, 3, 5, 11, 1]],
]) {
  const room = { id, name, ready: true, restart() {
    const dj = new DJ(library, mode);
    for (const i of order.slice(0, 3)) {
      dj.request(library[i], 'dj');
      dj.advance();
    }
    for (const i of order.slice(3)) dj.request(library[i], 'guest' + i);
    dj.votes.set('a', 1);
    dj.votes.set('b', -1);
    dj.votes.set('c', 0);
    this.active = {
      dj, id: randomUUID(), channel: { name: channel }, people: () => ({ size: listeners }),
      control: { frame: 4100 }, paused: false, refresh() {},
      pause(value) { this.paused = value; },
      end() { room.active = null; },
      next() { this.control.frame = 0; if (!dj.advance()) this.end(); },
      skip() { dj.current.skipped = true; this.next(); },
    };
  } };
  room.restart();
  rooms.set(id, room);
}
const { url } = await startDashboard({ rooms, library, plugins, demo: true, port: Number(process.env.DASHBOARD_PORT || 8787) });
console.log('Corrupt Music • silent interactive preview', url);
setInterval(() => {
  for (const { active: s } of rooms.values()) {
    if (s && !s.paused && (s.control.frame += 10) >= s.dj.current.track.frames) s.next();
  }
}, 200);
