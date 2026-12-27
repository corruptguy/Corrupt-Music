import {
  ChannelType, Client, Events, GatewayIntentBits, MessageFlags, PermissionFlagsBits as Perm,
} from 'discord.js';
import { scan } from './library.js';
import { majority } from './dj.js';
import { Session } from './session.js';
import { commands, matches, panel, queueCard, recap } from './panel.js';

const { DISCORD_TOKEN, GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !/^\d{17,20}$/.test(GUILD_ID ?? '')) {
  console.error('Corrupt Music needs DISCORD_TOKEN and GUILD_ID in .env. See README.md or run node src/demo.js.');
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  allowedMentions: { parse: [] },
});
let active, last;
const library = await scan();
if (!library.length) {
  console.error('No playable tracks. Add audio to music/ and restart Corrupt Music.');
  process.exit(1);
}

client.once(Events.ClientReady, async () => {
  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    // Upsert only this bot's named commands. Leave any unrelated commands alone.
    for (const command of commands) await guild.commands.create(command);
    console.log('Corrupt Music ready with', library.length, 'tracks.');
  } catch {
    console.error('Could not register commands. Check GUILD_ID and the server installation.');
    client.destroy();
    process.exitCode = 1;
  }
});

client.on(Events.VoiceStateUpdate, (before, after) => {
  const s = active;
  if (!s || after.guild.id !== GUILD_ID) return;
  if (after.id === client.user.id && after.channelId !== s.channel.id) {
    s.end('Left voice');
  } else if ([before.channelId, after.channelId].includes(s.channel.id)) s.updatePeople();
});

async function handle(i) {
  if (!i.inCachedGuild() || i.guildId !== GUILD_ID) return;
  if (i.isAutocomplete()) {
    const options = matches(library, i.options.getFocused()).map(t => ({
      name: (t.energy + ' • ' + t.title).slice(0, 100), value: t.id,
    }));
    return i.respond(options);
  }
  if (!i.isChatInputCommand() && !i.isButton()) return;
  if (i.isButton() && !i.customId.startsWith('cm.')) return;
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const reply = body => i.editReply(body);
  const s = active;
  const [_, sessionId, turn, action] = i.isButton() ? i.customId.split('.') : [];
  const cmd = action ?? i.commandName;
  if (action && (s?.id !== sessionId || String(s.dj.history.length) !== turn))
    return reply('That player is out of date. Use /now for current controls.');
  if (cmd === 'recap') return reply(s ? recap(s.dj) : last ?? 'No sets yet.');
  const voice = i.member.voice.channel;
  if (voice?.type !== ChannelType.GuildVoice) return reply('Join a regular voice channel first.');
  if (s && voice.id !== s.channel.id) return reply('Join the active voice channel to control this set.');
  const uid = i.user.id;
  const host = s?.host === uid || i.memberPermissions.has(Perm.ManageGuild);
  if (s && ['radio', 'pause', 'resume', 'stop'].includes(cmd) && !host)
    return reply('Only the host or a server manager can do that. The host is <@' + s.host + '>.');

  if (cmd === 'play' || cmd === 'radio') {
    let track, arc = null;
    if (cmd === 'play') {
      const query = i.options.getString('track', true);
      track = library.find(t => t.id === query);
      if (!track) {
        const results = matches(library, query);
        if (results.length !== 1) return reply('Choose one track from the /play suggestions.');
        track = results[0];
      }
    } else {
      const mode = i.options.getString('mode', true);
      arc = mode === 'off' ? null : mode;
    }
    if (s) {
      if (track) {
        const error = s.dj.request(track, uid);
        if (error) return reply(error);
      } else s.dj.arc = arc;
      s.refresh();
      return reply(track ? 'Request added. Use /queue to see the next pick.' : 'Mode set to ' + (arc ?? 'requests only') + '.');
    }
    if (!track && !arc) return reply('Radio is already off.');
    if (!voice.permissionsFor(i.guild.members.me)?.has([Perm.ViewChannel, Perm.Connect, Perm.Speak]))
      return reply('I need View Channel, Connect and Speak in your voice channel.');
    if (!i.channel?.isSendable() || !i.appPermissions.has([Perm.EmbedLinks, i.channel.isThread() ? Perm.SendMessagesInThreads : Perm.SendMessages]))
      return reply('Choose a text channel where I can send messages and embed links.');
    const session = new Session(voice, uid, library, arc, summary => {
      if (active === session) { last = summary; active = undefined; }
    });
    active = session;
    if (track) session.dj.request(track, uid);
    try {
      await session.start(i.channel);
      return reply(session.ended ? 'The set has ended. Use /recap.' : 'Corrupt Music is live. You are the host.');
    } catch {
      session.end('Could not start');
      return reply('Could not start. Check voice access, audio files and text channel permissions.');
    }
  }

  if (!s) return reply('Start a set with /play or /radio.');
  if (cmd === 'stop') {
    s.end('Ended by host');
    return reply('Set ended. Use /recap to see the highlights.');
  }
  if (!s.dj.current) return reply('Still connecting to voice.');
  if (cmd === 'now') return reply(panel(s));
  if (cmd === 'queue') return reply(queueCard(s.dj));
  if (cmd === 'withdraw') {
    const removed = s.dj.withdraw(uid);
    s.refresh();
    return reply(removed ? 'Removed your last pending request.' : 'You have no pending requests.');
  }
  if (cmd === 'pause' || cmd === 'resume') {
    s.pause(cmd === 'pause');
    return reply(s.paused ? 'Paused.' : 'Playing.');
  }
  if (cmd === 'skip') {
    s.dj.skips.add(uid);
    const needed = majority(s.people().size);
    if (s.dj.skips.size >= needed) s.skip();
    s.refresh();
    return reply(s.control.skip ? 'Skipping.' : 'Skip votes ' + s.dj.skips.size + ' / ' + needed);
  }
  if (['up', 'down', 'hold'].includes(cmd)) {
    s.dj.votes.set(uid, { up: 1, down: -1, hold: 0 }[cmd]);
    s.refresh();
    return reply('Vote saved. Next energy target is ' + s.dj.target.energy + ' / 100.');
  }
  return reply('Unknown action.');
}

client.on(Events.InteractionCreate, i => handle(i).catch(() => {
  console.warn('Could not process interaction.');
  if (i.deferred && !i.replied) i.editReply('Unable to complete that action.').catch(() => {});
}));
for (const event of ['SIGINT', 'SIGTERM']) process.once(event, () => {
  active?.end('Bot shutting down');
  client.destroy();
});
try { await client.login(DISCORD_TOKEN); }
catch { console.error('Discord login failed. Check your local bot token and network.'); client.destroy(); process.exitCode = 1; }
