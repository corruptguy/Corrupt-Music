import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DJ, majority } from '../src/dj.js';
import { panel, recap, queueCard, commands, matches } from '../src/panel.js';

const tracks = Array.from({ length: 11 }, (_, id) => ({ id, title: 'Artist - Song ' + id, energy: id * 10 }));

test('one vote per listener, departing votes removed, bias decays', () => {
  const dj = new DJ(tracks, 'build');
  assert.equal(dj.advance().energy, 20);
  dj.votes.set('A', -1);
  dj.votes.set('A', 1);
  dj.votes.set('B', -1);
  dj.skips.add('B');
  assert.equal(dj.target.energy, 35);
  dj.listeners(new Set(['A']));
  assert.equal(dj.skips.size, 0);
  assert.equal(dj.target.energy, 65);
  dj.advance();
  assert.equal(dj.votes.size, 0);
  assert.equal(dj.target.energy, 70);
  assert.deepEqual([1, 2, 3, 4].map(majority), [1, 2, 2, 3]);
});

test('takes turns even if one person floods the queue and another joins late', () => {
  const dj = new DJ(tracks);
  for (let n = 0; n < 5; n++) assert.equal(dj.request(tracks[n], 'A'), null);
  assert.match(dj.request(tracks[5], 'A'), /five/);
  assert.match(dj.request(tracks[2], 'B'), /already/);
  assert.equal(dj.advance(), tracks[4]);
  dj.request(tracks[6], 'B');
  dj.request(tracks[7], 'B');
  dj.request(tracks[8], 'C');
  assert.equal(dj.withdraw('B'), tracks[7]);
  assert.deepEqual([dj.advance(), dj.advance(), dj.advance()], [tracks[6], tracks[8], tracks[3]]);
  assert.equal(dj.withdraw('B'), undefined);
});

test('radio cycles without immediate repeats and excludes unreadable files', () => {
  const dj = new DJ(tracks.slice(0, 3), 'rush');
  const first = [dj.advance(), dj.advance(), dj.advance()];
  assert.equal(new Set(first).size, 3);
  dj.reject();
  assert.equal(dj.advance(), first[0]);
  dj.reject();
  assert.equal(dj.advance(), first[1]);
  dj.reject();
  assert.equal(dj.advance(), undefined);
});

test('request mode drains, radio can be turned off and previews do not consume turns', () => {
  const dj = new DJ(tracks);
  assert.equal(dj.advance(), undefined);
  dj.arc = 'late';
  const peek = dj.peek();
  assert.deepEqual(dj.peek(), peek);
  assert.equal(dj.advance(), peek.track);
  dj.arc = null;
  assert.equal(dj.advance(), undefined);
});

test('Discord command and panel payloads serialize for a live and completed set', () => {
  const dj = new DJ(tracks, 'rush');
  dj.advance();
  const s = { dj, id: 'example', people: () => new Set(['A']) };
  assert.equal(new Set(commands.map(c => c.name)).size, 10);
  assert.equal(matches(tracks, 'Song 9 artist')[0], tracks[9]);
  const json = JSON.parse(JSON.stringify(panel(s)));
  assert.equal(json.components[0].components[2].custom_id, 'cm.example.1.up');
  assert.ok(json.embeds[0].title);
  assert.doesNotThrow(() => JSON.stringify([queueCard(dj), recap(dj, 'Ended')]));
});
