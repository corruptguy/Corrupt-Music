import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { arcs } from './dj.js';

const files = new Map([
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
  ['/', ['index.html', 'text/html']], ['/style.css', ['style.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']], ['/art.js', ['art.js', 'text/javascript']],
]);
const publicTrack = ({ id, title, artist, energy, frames }) => ({ id, title, artist, energy, frames });
const modes = plugins => Object.entries(arcs).map(([id, curve]) => ({
  id, curve, name: plugins.find(p => p.id === id)?.name ?? id[0].toUpperCase() + id.slice(1),
}));

export function snapshot(room) {
  const s = room.active;
  if (!s || !s.dj.current) return { session: null, connecting: Boolean(s) };
  const { dj } = s;
  const picked = dj.peek();
  return {
    session: s.id, turn: dj.history.length, frame: s.control.frame ?? 0,
    paused: Boolean(s.paused), channel: s.channel.name, listeners: s.people().size,
    mode: dj.arc ?? 'off', target: dj.target.energy, votes: dj.votes.size,
    current: dj.current.track.id, next: picked?.track.id,
    queue: dj.queue.map(q => q.track.id),
    history: dj.history.slice(-50).reverse().map(p => ({ id: p.track.id, skipped: Boolean(p.skipped) })),
  };
}

function action(room, data) {
  const s = room.active;
  if (data.action === 'restart' && room.restart && !s) {
    room.restart();
    return;
  }
  if (!s?.dj.current || s.id !== data.session || s.dj.history.length !== data.turn || s.control.skip)
    return 'stale';
  const { dj } = s;
  switch (data.action) {
    case 'pause': case 'resume': s.pause(data.action === 'pause'); break;
    case 'skip': s.skip(); break;
    case 'stop': s.end('Ended by operator'); return;
    case 'mode':
      if (typeof data.value !== 'string' || !(data.value === 'off' || Object.hasOwn(arcs, data.value))) return 'invalid';
      dj.arc = data.value === 'off' ? null : data.value;
      break;
    case 'add': {
      const track = dj.library.find(t => t.id === data.value);
      if (!track) return 'invalid';
      if (dj.request(track, 'operator')) return 'unavailable';
      break;
    }
    case 'remove': {
      const index = dj.queue.findIndex(q => q.track.id === data.value);
      if (index < 0) return 'stale';
      dj.queue.splice(index, 1);
      break;
    }
    default: return 'invalid';
  }
  s.refresh();
}

export async function startDashboard({ rooms, library, plugins = [], port, demo = false }) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid dashboard port');
  const key = demo ? '' : randomBytes(32).toString('hex');
  const assets = new Map();
  for (const [path, [file, type]] of files) {
    assets.set(path, { type, body: await readFile(new URL('../web/' + file, import.meta.url)) });
  }
  const catalog = JSON.stringify({ demo, library: library.map(publicTrack), modes: modes(plugins),
    rooms: [...rooms.values()].filter(r => r.ready).map(({ id, name }) => ({ id, name })) });
  const server = createServer(async (req, res) => {
    const send = (code, body, type = 'application/json') => {
      res.writeHead(code, {
        'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
      });
      res.end(body);
    };
    try {
      if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin)) return send(403, '{}');
      const url = new URL(req.url, origin);
      const asset = assets.get(url.pathname);
      if (asset && req.method === 'GET') return send(200, asset.body, asset.type);
      if (!demo && req.headers.authorization !== 'Bearer ' + key) return send(401, '{}');
      if (url.pathname === '/api/catalog' && req.method === 'GET') return send(200, catalog);
      const room = rooms.get(url.searchParams.get('room'));
      if (!room?.ready) return send(404, '{}');
      if (url.pathname === '/api/control' && req.method === 'POST') {
        if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') return send(403, '{}');
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 2048) return send(413, '{}');
        }
        const error = action(room, JSON.parse(body));
        if (error) return send(409, JSON.stringify({ error }));
      } else if (url.pathname !== '/api/state' || req.method !== 'GET') return send(404, '{}');
      return send(200, JSON.stringify(snapshot(room)));
    } catch { return send(400, '{}'); }
  });
  server.listen(port, process.env.CM_CONTAINER === '1' ? '0.0.0.0' : '127.0.0.1');
  await once(server, 'listening');
  const host = '127.0.0.1:' + server.address().port;
  const origin = 'http://' + host;
  return { server, url: origin + '/' + (key ? '#' + key : '') };
}
