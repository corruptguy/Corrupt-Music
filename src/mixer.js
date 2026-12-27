import OpusScript from 'opusscript';
import { decode } from './library.js';

const BYTES = 960 * 2 * 2; // 20 ms at 48 kHz, stereo signed 16-bit PCM
const silence = Buffer.alloc(BYTES);

async function* frames(track, signal) {
  let tail = Buffer.alloc(0);
  for await (const chunk of decode(track.file, false, signal)) {
    const data = tail.length ? Buffer.concat([tail, chunk]) : chunk;
    let i = 0;
    for (; i + BYTES <= data.length; i += BYTES) yield data.subarray(i, i + BYTES);
    tail = data.subarray(i);
  }
  if (tail.length) {
    const end = Buffer.alloc(BYTES);
    tail.copy(end);
    yield end;
  }
}

function blend(a, b, gainA, gainB) {
  const output = Buffer.allocUnsafe(BYTES);
  for (let i = 0; i < BYTES; i += 2) {
    const x = a.readInt16LE(i) * gainA + b.readInt16LE(i) * gainB;
    output.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x))), i);
  }
  return output;
}

// Treat the incoming deck as current from the start of the transition.
// Both decks are pulled at the player's speed, including after a pause.
export async function* mix(dj, control, changed = () => {}) {
  let deck, outgoing, fade = 0;
  const close = async d => { if (d) await d.source.return(); };
  async function next() {
    const track = dj.advance();
    if (!track) return;
    control.frame = 0;
    changed();
    return { track, source: frames(track, control.signal), pos: 0 };
  }
  try {
    deck = await next();
    while (deck && !control.signal?.aborted) {
      if (control.skip) {
        control.skip = false;
        dj.current.skipped = true;
        await close(outgoing);
        outgoing = undefined;
        await close(deck);
        deck = await next();
        continue;
      }
      const left = deck.track.frames - deck.pos;
      if (!outgoing && left > 0 && left <= 120 && left <= deck.pos / 2) {
        const pick = dj.peek();
        if (pick && left <= pick.track.frames / 3) {
          outgoing = deck;
          fade = left;
          deck = await next();
        }
      }
      let frame;
      try {
        frame = (await deck.source.next()).value;
        if (!frame && !deck.pos && !control.signal?.aborted) throw new Error('No audio');
      } catch (error) {
        console.warn('Cannot play', deck.track.title, error.message);
        dj.reject();
      }
      if (!frame) {
        await close(outgoing);
        outgoing = undefined;
        if (control.signal?.aborted) break;
        deck = await next();
        continue;
      }
      let old = silence, weight = Math.PI / 2, oldGain = 0;
      if (outgoing) {
        old = (await outgoing.source.next().catch(() => ({}))).value ?? silence;
        weight *= (deck.pos + 1) / fade;
        oldGain = outgoing.track.gain * Math.cos(weight);
        if (deck.pos + 1 === fade) {
          await close(outgoing);
          outgoing = undefined;
        }
      }
      deck.pos++;
      control.frame = deck.pos;
      yield blend(old, frame, oldGain, deck.track.gain * Math.sin(weight));
    }
  } finally {
    await Promise.all([close(deck), close(outgoing)]);
  }
}

export async function* encode(pcm) {
  const encoder = new OpusScript(48000, 2, OpusScript.Application.AUDIO);
  try {
    for await (const frame of pcm) yield encoder.encode(frame, 960);
  } finally {
    encoder.delete();
  }
}
