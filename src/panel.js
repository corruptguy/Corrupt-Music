import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder, escapeMarkdown } from 'discord.js';
import { majority, spark } from './dj.js';

export function commandList(plugins = [], lang = 'en') {
  const es = lang === 'es';
  const labels = ['Pide una pista de la biblioteca', 'Inicia la radio o cambia la curva de energía',
    'Muestra los pedidos y la próxima pista', 'Retira tu último pedido pendiente', 'Muestra el reproductor y los controles',
    'Vota para saltar la pista', 'Pausa la sesión', 'Reanuda la sesión', 'Termina la sesión y sal del canal', 'Muestra el resumen de la sesión'];
  const list = [
  new SlashCommandBuilder().setName('play').setDescription('Request a track from the local library')
    .addStringOption(o => o.setName('track').setDescription('Search by title or artist').setRequired(true).setAutocomplete(true)),
  new SlashCommandBuilder().setName('radio').setDescription('Start adaptive radio or change the energy curve')
    .addStringOption(o => o.setName('mode').setDescription('Choose the shape of the set').setRequired(true).addChoices(
      { name: 'Build • warm up, peak, cool down', value: 'build' },
      { name: 'Late • stay mellow', value: 'late' },
      { name: 'Rush • keep it high', value: 'rush' },
      ...plugins.map(p => ({ name: p.name, value: p.id })),
      { name: 'Off • finish requests only', value: 'off' })),
  ...Object.entries({
    queue: 'See requests and the predicted next track',
    withdraw: 'Remove your most recent pending request',
    now: 'Show the active player and controls',
    skip: 'Vote to skip this track',
    pause: 'Pause the set',
    resume: 'Resume the set',
    stop: 'End the session and leave voice',
    recap: 'See the current set or the last finished set',
  }).map(([name, description]) => new SlashCommandBuilder().setName(name).setDescription(description)),
  ].map(c => c.toJSON());
  if (es) {
    list.forEach((cmd, i) => { cmd.description = labels[i]; });
    list[0].options[0].description = 'Busca por título o artista';
    const mode = list[1].options[0];
    mode.description = 'Elige la curva de la sesión';
    const names = new Map([['build', 'Build • subida y bajada'], ['late', 'Late • tranquilo'], ['rush', 'Rush • intenso'], ['off', 'Off • solo pedidos']]);
    for (const choice of mode.choices) choice.name = names.get(choice.value) ?? choice.name;
  }
  return list;
}

export const commands = commandList();

export function matches(library, query) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return library.filter(t => words.every(w => t.title.toLowerCase().includes(w))).slice(0, 25);
}

const name = t => escapeMarkdown(t.title.replace(/[\r\n]/g, ' ').slice(0, 95));
const color = 0xc1fa6b;
const who = id => id === 'operator' ? 'DJ' : '<@' + id + '>';
const nextText = dj => {
  const pick = dj.peek();
  return pick ? name(pick.track) + (pick.user ? ' · ' + who(pick.user) : ' · Radio') : dj.lang === 'es' ? 'Cola abierta · usa /play' : 'Queue open · use /play';
};

export function panel(s) {
  const { dj } = s;
  const es = dj.lang === 'es';
  const track = dj.current?.track;
  const target = dj.target.energy;
  const embed = new EmbedBuilder().setColor(color)
    .setAuthor({ name: 'CORRUPT MUSIC  //  ' + (es ? (s.paused ? 'EN PAUSA' : 'EN VIVO') : (s.paused ? 'PAUSED' : 'LIVE')) })
    .setTitle(track ? name(track) : es ? 'Conectando…' : 'Connecting…')
    .setDescription((dj.current?.user ? (es ? 'Pedido de ' : 'Requested by ') + who(dj.current.user) : es ? 'Radio adaptativa' : 'Adaptive radio')
      + '  ·  ' + (dj.arc || (es ? 'pedidos' : 'requests')).toUpperCase())
    .addFields(
      { name: es ? 'Energía' : 'Energy', value: (track?.energy ?? '–') + ' → ' + target + ' / 100', inline: true },
      { name: es ? 'Votos' : 'Room votes', value: String(dj.votes.size), inline: true },
      { name: es ? 'Saltar' : 'Skip', value: dj.skips.size + ' / ' + majority(s.people().size), inline: true },
      { name: es ? 'Siguiente' : 'Likely next', value: nextText(dj) },
    )
    .setFooter({ text: 'Set  ' + spark(dj.history.slice(-24).map(p => p.track.energy)) + '   •   ' + dj.queue.length + (es ? ' en cola' : ' waiting') });
  const button = (key, label, style = ButtonStyle.Secondary) => new ButtonBuilder()
    .setCustomId(['cm', s.id, dj.history.length, key].join('.')).setLabel(es ? {
      down: '↓ Suave', hold: 'Seguir curva', up: '↑ Subir', pause: 'Pausa', resume: 'Reanudar',
      skip: 'Votar salto', queue: 'Cola', stop: 'Terminar',
    }[key] : label).setStyle(style);
  return { embeds: [embed], components: [
    new ActionRowBuilder().addComponents(
      button('down', '↓ Mellow'), button('hold', 'Stay on curve'), button('up', '↑ Lift', ButtonStyle.Success)),
    new ActionRowBuilder().addComponents(
      s.paused ? button('resume', 'Resume', ButtonStyle.Primary) : button('pause', 'Pause'),
      button('skip', 'Vote skip'), button('queue', 'Queue'), button('stop', 'End set', ButtonStyle.Danger)),
  ] };
}

export function queueCard(dj) {
  const es = dj.lang === 'es';
  const rows = dj.queue.slice(0, 12).map(q => '• ' + name(q.track) + '  ·  ' + who(q.user));
  if (dj.queue.length > 12) rows.push((es ? '… y ' : '… and ') + (dj.queue.length - 12) + (es ? ' más' : ' more'));
  return { embeds: [new EmbedBuilder().setColor(color).setTitle((es ? 'Pedidos · ' : 'Requests · ') + dj.queue.length)
    .setDescription((es ? '**Siguiente**  ' : '**Likely next**  ') + nextText(dj) + '\n\n' + (rows.join('\n') || (es ? 'Sin pedidos.' : 'No requests waiting.')))
    .setFooter({ text: es ? 'Orden de llegada. Los turnos se alternan entre oyentes.' : 'Listed in arrival order. Turns rotate between listeners.' })] };
}

export function recap(dj, end) {
  const es = dj.lang === 'es';
  const played = dj.history.filter(p => !p.failed);
  const votes = played.reduce((n, p) => n + (p.voters ?? dj.votes.size), 0);
  const summary = [played.length + (es ? ' pistas' : ' tracks'), votes + (es ? ' votos' : ' energy votes'),
    played.filter(p => p.skipped).length + (es ? ' saltos' : ' skipped')].join('   ·   ');
  const rows = played.slice(-10).map(p => (p.skipped ? '↷ ' : '• ') + name(p.track));
  return { embeds: [new EmbedBuilder().setColor(color).setAuthor({ name: es ? 'CORRUPT MUSIC  //  RESUMEN' : 'CORRUPT MUSIC  //  SET RECAP' })
    .setTitle(summary).setDescription([spark(played.slice(-40).map(p => p.track.energy)), '', ...rows].join('\n') || (es ? 'Sin pistas.' : 'No tracks played.'))
    .setFooter({ text: es ? ((end ? 'Fin' : 'En vivo') + '  •  Últimas 10 pistas  •  Errores: ' + dj.failed.size) : (end || 'Live') + '  •  Last 10 tracks  •  ' + dj.failed.size + ' failed files' })], components: [] };
}
