import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import {
  AudioPlayerStatus as Player, VoiceConnectionStatus as Voice, StreamType,
  joinVoiceChannel, createAudioPlayer, createAudioResource, entersState, NoSubscriberBehavior,
} from '@discordjs/voice';
import { DJ, majority } from './dj.js';
import { mix, encode } from './mixer.js';
import { panel, recap } from './panel.js';

export class Session {
  constructor(channel, host, library, arc, onEnd, lang = 'en') {
    this.channel = channel;
    this.host = host;
    this.dj = new DJ(library, arc);
    this.dj.lang = lang;
    this.onEnd = onEnd;
    this.id = randomUUID();
    this.abort = new AbortController();
    this.control = { signal: this.abort.signal, skip: false };
    this.player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause, maxMissedFrames: 100 } });
    this.player.on('error', err => {
      console.error('Player failed', err.message);
      this.end('Playback failed');
    });
    this.player.on(Player.Idle, () => this.end('Set complete'));
  }

  people() {
    return new Set(this.channel.members.filter(m => !m.user.bot).keys());
  }

  updatePeople() {
    const ids = this.people();
    this.dj.listeners(ids);
    if (!ids.size && !this.alone) this.alone = setTimeout(() => this.end('Room empty'), 30000);
    if (ids.size) {
      clearTimeout(this.alone);
      this.alone = undefined;
      if (!ids.has(this.host)) this.host = ids.values().next().value;
      if (this.dj.skips.size >= majority(ids.size)) this.skip();
    }
    this.refresh();
  }

  async start(text) {
    this.connection = joinVoiceChannel({
      guildId: this.channel.guild.id, channelId: this.channel.id,
      adapterCreator: this.channel.guild.voiceAdapterCreator, selfDeaf: true,
    });
    this.connection.on('error', err => {
      console.error('Voice failed', err.message);
      this.end('Voice error');
    });
    this.connection.on(Voice.Disconnected, async () => {
      try { await entersState(this.connection, Voice.Ready, 15000); }
      catch { this.end('Voice disconnected'); }
    });
    await entersState(this.connection, Voice.Ready, 20000);
    if (this.ended) return;
    this.connection.subscribe(this.player);
    const pcm = mix(this.dj, this.control, () => this.refresh());
    // Keep 200 ms ready so starting a second FFmpeg process needn't interrupt voice.
    this.stream = Readable.from(encode(pcm), { highWaterMark: 10 });
    this.player.play(createAudioResource(this.stream, { inputType: StreamType.Opus }));
    await entersState(this.player, Player.Playing, 15000);
    if (this.ended) return;
    this.message = await text.send(panel(this));
    if (this.ended) await this.message.edit(this.summary);
    else this.updatePeople();
  }

  // Coalesce bursts of votes and serialize edits to the single public panel.
  refresh() {
    if (this.ended || !this.message || this.pending) return;
    this.pending = setTimeout(() => {
      this.pending = undefined;
      this.edit();
    }, 750);
  }

  edit() {
    this.editing = Promise.resolve(this.editing).then(() =>
      this.message.edit(this.summary ?? panel(this))
    ).catch(() => console.warn('Cannot update player message.'));
  }

  pause(value) {
    if (value ? this.player.pause() : this.player.unpause()) this.paused = value;
    this.refresh();
  }

  skip() {
    this.control.skip = true;
    if (this.paused) this.pause(false);
  }

  end(reason) {
    if (this.ended) return;
    this.ended = true;
    clearTimeout(this.alone);
    clearTimeout(this.pending);
    this.abort.abort();
    this.player.stop(true);
    this.stream?.destroy();
    if (this.connection && this.connection.state.status !== Voice.Destroyed) this.connection.destroy();
    this.summary = recap(this.dj, reason);
    if (this.message) this.edit();
    this.onEnd(this.summary);
  }
}
