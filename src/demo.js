import { DJ, spark } from './dj.js';

const library = [
  ['Static Bloom', 24], ['Surface Tension', 68], ['After Hours', 36],
  ['High Voltage', 96], ['Glass Avenue', 55], ['Overdrive', 84],
  ['Cold Front', 16], ['Paper Planes', 43],
].map(([title, energy], id) => ({ id, title, energy }));

const dj = new DJ(library, 'build');
console.log('CORRUPT MUSIC  //  Offline simulation · fictional track names');
console.log('Target | Energy | Selector | Track');
function play() {
  const track = dj.advance();
  const pad = n => String(n).padStart(6);
  console.log(pad(dj.current.target), '|', pad(track.energy), '|', (dj.current.user ?? 'Radio').padEnd(8), '|', track.title);
}
play();
console.log('  ↑ Two listeners ask for more energy.');
dj.votes.set('Sol', 1);
dj.votes.set('Rin', 1);
play();
console.log('  Sol requests two tracks. Rin requests one.');
dj.request(library[3], 'Sol');
dj.request(library[4], 'Sol');
dj.request(library[5], 'Rin');
play();
play();
play();
console.log('  ↓ Both listeners vote to cool down.');
dj.votes.set('Sol', -1);
dj.votes.set('Rin', -1);
play();
play();
play();
console.log('Set curve', spark(dj.history.map(p => p.track.energy)));
