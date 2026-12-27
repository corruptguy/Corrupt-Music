export const arcs = {
  build: [20, 35, 55, 70, 95, 75, 50, 30],
  late: [40, 30, 25, 35, 45, 35, 20, 15],
  rush: [70, 85, 95, 85, 70, 90, 100, 80],
};

export class DJ {
  constructor(library, arc = null) {
    if (arc !== null && !Object.hasOwn(arcs, arc)) throw new Error('Invalid arc');
    this.library = library;
    this.arc = arc;
    this.queue = [];
    this.history = [];
    this.votes = new Map();
    this.skips = new Set();
    this.failed = new Set();
    this.turns = new Map();
    this.bias = 0;
  }

  get current() { return this.history.at(-1); }

  request(track, user) {
    if (this.failed.has(track.id)) return 'That file failed to play. Choose another track.';
    if (this.current?.track.id === track.id || this.queue.some(q => q.track.id === track.id))
      return 'That track is already in the mix.';
    if (this.queue.length >= 50) return 'The queue is full.';
    if (this.queue.filter(q => q.user === user).length >= 5)
      return 'You have five requests waiting. Let one play first.';
    this.queue.push({ track, user });
    return null;
  }

  withdraw(user) {
    const i = this.queue.findLastIndex(q => q.user === user);
    return i < 0 ? undefined : this.queue.splice(i, 1)[0].track;
  }

  listeners(ids) {
    for (const id of this.votes.keys()) if (!ids.has(id)) this.votes.delete(id);
    for (const id of this.skips) if (!ids.has(id)) this.skips.delete(id);
  }

  // The least recently served listener gets the next turn. Never-served
  // listeners tie in arrival order. Energy only ranks that person's songs.
  get target() {
    const curve = arcs[this.arc] ?? [50];
    const sum = [...this.votes.values()].reduce((s, v) => s + v, 0);
    const signal = sum / Math.max(1, this.votes.size);
    const bias = Math.round(this.bias * 0.5 + signal * 30);
    const base = curve[this.history.length % curve.length];
    return { energy: Math.max(0, Math.min(100, base + bias)), bias };
  }

  peek() {
    const { energy } = this.target;
    let pool = this.queue;
    if (pool.length) {
      const turn = q => this.turns.get(q.user) ?? -1;
      const first = pool.reduce((a, b) => turn(a) <= turn(b) ? a : b);
      pool = pool.filter(q => q.user === first.user);
    } else {
      if (!this.arc) return;
      const available = this.library.filter(t => !this.failed.has(t.id));
      const limit = Math.min(12, available.length - 1);
      const recent = new Set(limit > 0 ? this.history.slice(-limit).map(p => p.track.id) : []);
      pool = available.filter(t => !recent.has(t.id)).map(track => ({ track }));
    }
    const score = ({ track }) => Math.abs(energy - track.energy)
      + (track.artist && track.artist === this.current?.track.artist ? 12 : 0);
    return pool.reduce((a, b) => !a || score(b) < score(a) ? b : a, undefined);
  }

  advance() {
    const pick = this.peek();
    if (!pick) return;
    const { energy, bias } = this.target;
    this.bias = bias;
    if (pick.user) {
      this.turns.set(pick.user, this.history.length);
      this.queue.splice(this.queue.indexOf(pick), 1);
    }
    if (this.current) this.current.voters = this.votes.size;
    this.votes.clear();
    this.skips.clear();
    this.history.push({ ...pick, target: energy });
    return pick.track;
  }

  reject() {
    this.failed.add(this.current.track.id);
    this.current.failed = true;
    this.queue = this.queue.filter(q => !this.failed.has(q.track.id));
  }
}

export const majority = count => Math.floor(count / 2) + 1;
export const spark = values => values.map(v => '▁▂▃▄▅▆▇█'[Math.round(v * 7 / 100)]).join('');
