import {
  ChannelType, Client, Events, GatewayIntentBits, MessageFlags, PermissionFlagsBits as Perm,
} from 'discord.js';
import { scan } from './library.js';
import { arcs, majority } from './dj.js';
import { Session } from './session.js';
import { commandList, matches, panel, queueCard, recap } from './panel.js';
import { roomsFrom, loadPlugins, bindSession } from './rooms.js';
import { startDashboard } from './dashboard.js';

const { DISCORD_TOKEN, DASHBOARD_PORT } = process.env;
if (!DISCORD_TOKEN) {
  console.error('Set DISCORD_TOKEN in .env or use pnpm preview.');
  process.exit(1);
}
const rooms = roomsFrom(process.env);
const plugins = await loadPlugins();

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  allowedMentions: { parse: [] },
});
let dashboard;
const library = await scan();
if (!library.length) {
  console.error('No playable tracks. Add audio to music/ and restart Corrupt Music.');
  process.exit(1);
}

client.once(Events.ClientReady, async () => {
  for (const room of rooms.values()) {
    try {
      const guild = await client.guilds.fetch(room.id);
      for (const command of commandList(plugins, room.lang)) await guild.commands.create(command);
      room.name = guild.name;
      room.ready = true;
    } catch {
      console.error('Registration failed for', room.id, 'Check installation and guild access.');
    }
  }
  const count = [...rooms.values()].filter(r => r.ready).length;
  if (!count) {
    client.destroy();
    process.exitCode = 1;
    return;
  }
  console.log('Corrupt Music ready in', count, 'servers with', library.length, 'tracks.');
  if (DASHBOARD_PORT) {
    try {
      dashboard = await startDashboard({ rooms, library, plugins, port: Number(DASHBOARD_PORT) });
      console.log('Private operator URL (keep secret):', dashboard.url);
    } catch (error) { console.error('Dashboard disabled:', error.message); }
  }
});

client.on(Events.VoiceStateUpdate, (before, after) => {
  const s = rooms.get(after.guild.id)?.active;
  if (!s) return;
  if (after.id === client.user.id && after.channelId !== s.channel.id) {
    s.end('Left voice');
  } else if ([before.channelId, after.channelId].includes(s.channel.id)) s.updatePeople();
});

async function handle(i) {
  const room = rooms.get(i.guildId);
  if (!i.inCachedGuild() || !room?.ready) return;
  const tr = (en, es) => room.lang === 'es' ? es : en;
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
  const s = room.active;
  const [_, sessionId, turn, action] = i.isButton() ? i.customId.split('.') : [];
  const cmd = action ?? i.commandName;
  if (action && (s?.id !== sessionId || String(s.dj.history.length) !== turn))
    return reply(tr('That player is out of date. Use /now for current controls.', 'Los controles caducaron. Usa /now.'));
  if (cmd === 'recap') return reply(s ? recap(s.dj) : room.last ?? tr('No sets yet.', 'Todavía no hay sesiones.'));
  const voice = i.member.voice.channel;
  if (voice?.type !== ChannelType.GuildVoice) return reply(tr('Join a regular voice channel first.', 'Entra primero en un canal de voz.'));
  if (s && voice.id !== s.channel.id) return reply(tr('Join the active voice channel to control this set.', 'Entra en el canal de voz activo para controlar la sesión.'));
  const uid = i.user.id;
  const host = s?.host === uid || i.memberPermissions.has(Perm.ManageGuild);
  if (s && ['radio', 'pause', 'resume', 'stop'].includes(cmd) && !host)
    return reply(tr('Only the host or a server manager can do that. The host is <@', 'Solo el anfitrión o un administrador puede hacerlo. Anfitrión <@') + s.host + '>.');

  if (cmd === 'play' || cmd === 'radio') {
    let track, arc = null;
    if (cmd === 'play') {
      const query = i.options.getString('track', true);
      track = library.find(t => t.id === query);
      if (!track) {
        const results = matches(library, query);
        if (results.length !== 1) return reply(tr('Choose one track from the /play suggestions.', 'Elige una pista entre las sugerencias de /play.'));
        track = results[0];
      }
    } else {
      const mode = i.options.getString('mode', true);
      if (mode !== 'off' && !Object.hasOwn(arcs, mode))
        return reply(tr('This mode is no longer installed.', 'Este modo ya no está instalado.'));
      arc = mode === 'off' ? null : mode;
    }
    if (s) {
      if (track) {
        const error = s.dj.request(track, uid);
        if (error) return reply(tr(error, 'No se pudo añadir la pista. Comprueba duplicados, el límite de cinco pedidos y la disponibilidad del archivo.'));
      } else s.dj.arc = arc;
      s.refresh();
      return reply(track ? tr('Request added. Use /queue to see the next pick.', 'Pedido añadido. Usa /queue para ver la próxima pista.') : tr('Mode set to ', 'Modo seleccionado · ') + (arc ?? tr('requests only', 'solo pedidos')) + '.');
    }
    if (!track && !arc) return reply(tr('Radio is already off.', 'La radio ya está apagada.'));
    if (!voice.permissionsFor(i.guild.members.me)?.has([Perm.ViewChannel, Perm.Connect, Perm.Speak]))
      return reply(tr('I need View Channel, Connect and Speak in your voice channel.', 'Necesito permisos para ver el canal, conectarme y hablar.'));
    if (!i.channel?.isSendable() || !i.appPermissions.has([Perm.EmbedLinks, i.channel.isThread() ? Perm.SendMessagesInThreads : Perm.SendMessages]))
      return reply(tr('Choose a text channel where I can send messages and embed links.', 'Elige un canal donde pueda enviar mensajes e insertar enlaces.'));
    const session = bindSession(room, done => new Session(voice, uid, library, arc, done, room.lang));
    if (track) session.dj.request(track, uid);
    try {
      await session.start(i.channel);
      return reply(session.ended ? tr('The set has ended. Use /recap.', 'Sesión terminada. Usa /recap.') : tr('Corrupt Music is live. You are the host.', 'Corrupt Music está en vivo. Eres el anfitrión.'));
    } catch {
      session.end('Could not start');
      return reply(tr('Could not start. Check voice access, audio files and text channel permissions.', 'Error al iniciar. Comprueba los permisos de voz y texto y los archivos de audio.'));
    }
  }

  if (!s) return reply(tr('Start a set with /play or /radio.', 'Inicia una sesión con /play o /radio.'));
  if (cmd === 'stop') {
    s.end('Ended by host');
    return reply(tr('Set ended. Use /recap to see the highlights.', 'Sesión terminada. Usa /recap para ver el resumen.'));
  }
  if (!s.dj.current) return reply(tr('Still connecting to voice.', 'Conectando al canal de voz.'));
  if (cmd === 'now') return reply(panel(s));
  if (cmd === 'queue') return reply(queueCard(s.dj));
  if (cmd === 'withdraw') {
    const removed = s.dj.withdraw(uid);
    s.refresh();
    return reply(removed ? tr('Removed your last pending request.', 'Último pedido retirado.') : tr('You have no pending requests.', 'No tienes pedidos pendientes.'));
  }
  if (cmd === 'pause' || cmd === 'resume') {
    s.pause(cmd === 'pause');
    return reply(s.paused ? tr('Paused.', 'En pausa.') : tr('Playing.', 'Reproduciendo.'));
  }
  if (cmd === 'skip') {
    s.dj.skips.add(uid);
    const needed = majority(s.people().size);
    if (s.dj.skips.size >= needed) s.skip();
    s.refresh();
    return reply(s.control.skip ? tr('Skipping.', 'Saltando.') : tr('Skip votes ', 'Votos para saltar ') + s.dj.skips.size + ' / ' + needed);
  }
  if (['up', 'down', 'hold'].includes(cmd)) {
    s.dj.votes.set(uid, { up: 1, down: -1, hold: 0 }[cmd]);
    s.refresh();
    return reply(tr('Vote saved. Next energy target is ', 'Voto guardado. Próximo nivel de energía ') + s.dj.target.energy + ' / 100.');
  }
  return reply(tr('Unknown action.', 'Acción desconocida.'));
}

client.on(Events.InteractionCreate, i => handle(i).catch(() => {
  console.warn('Could not process interaction.');
  if (i.deferred && !i.replied) i.editReply('Unable to complete that action.').catch(() => {});
}));
for (const event of ['SIGINT', 'SIGTERM']) process.once(event, () => {
  dashboard?.server.close();
  for (const room of rooms.values()) room.active?.end('Bot shutting down');
  client.destroy();
});
try { await client.login(DISCORD_TOKEN); }
catch { console.error('Discord login failed. Check your local bot token and network.'); client.destroy(); process.exitCode = 1; }
