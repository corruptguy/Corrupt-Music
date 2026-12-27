import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder, escapeMarkdown } from 'discord.js';
import { majority, spark } from './dj.js';

export const commands = [
  new SlashCommandBuilder().setName('play').setDescription('Request a track from the local library')
    .addStringOption(o => o.setName('track').setDescription('Search by title or artist').setRequired(true).setAutocomplete(true)),
  new SlashCommandBuilder().setName('radio').setDescription('Start adaptive radio or change the energy curve')
    .addStringOption(o => o.setName('mode').setDescription('Choose the shape of the set').setRequired(true).addChoices(
      { name: 'Build • warm up, peak, cool down', value: 'build' },
      { name: 'Late • stay mellow', value: 'late' },
      { name: 'Rush • keep it high', value: 'rush' },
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

export function matches(library, query) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return library.filter(t => words.every(w => t.title.toLowerCase().includes(w))).slice(0, 25);
}

const name = t => escapeMarkdown(t.title.replace(/[\r\n]/g, ' ').slice(0, 95));
const color = 0x46f2af;
const nextText = dj => {
  const pick = dj.peek();
  return pick ? name(pick.track) + (pick.user ? ' · <@' + pick.user + '>' : ' · Radio') : 'Queue open · use /play';
};

export function panel(s) {
  const { dj } = s;
  const track = dj.current?.track;
  const target = dj.target.energy;
  const embed = new EmbedBuilder().setColor(color)
    .setAuthor({ name: 'CORRUPT MUSIC  //  ' + (s.paused ? 'PAUSED' : 'LIVE') })
    .setTitle(track ? name(track) : 'Connecting…')
    .setDescription((dj.current?.user ? 'Requested by <@' + dj.current.user + '>' : 'Adaptive radio')
      + '  ·  ' + (dj.arc || 'requests').toUpperCase())
    .addFields(
      { name: 'Energy', value: (track?.energy ?? '–') + ' → ' + target + ' / 100', inline: true },
      { name: 'Room votes', value: String(dj.votes.size), inline: true },
      { name: 'Skip', value: dj.skips.size + ' / ' + majority(s.people().size), inline: true },
      { name: 'Likely next', value: nextText(dj) },
    )
    .setFooter({ text: 'Set  ' + spark(dj.history.slice(-24).map(p => p.track.energy)) + '   •   ' + dj.queue.length + ' waiting' });
  const button = (key, label, style = ButtonStyle.Secondary) => new ButtonBuilder()
    .setCustomId(['cm', s.id, dj.history.length, key].join('.')).setLabel(label).setStyle(style);
  return { embeds: [embed], components: [
    new ActionRowBuilder().addComponents(
      button('down', '↓ Mellow'), button('hold', 'Stay on curve'), button('up', '↑ Lift', ButtonStyle.Success)),
    new ActionRowBuilder().addComponents(
      s.paused ? button('resume', 'Resume', ButtonStyle.Primary) : button('pause', 'Pause'),
      button('skip', 'Vote skip'), button('queue', 'Queue'), button('stop', 'End set', ButtonStyle.Danger)),
  ] };
}

export function queueCard(dj) {
  const rows = dj.queue.slice(0, 12).map(q => '• ' + name(q.track) + '  ·  <@' + q.user + '>');
  if (dj.queue.length > 12) rows.push('… and ' + (dj.queue.length - 12) + ' more');
  return { embeds: [new EmbedBuilder().setColor(color).setTitle('Requests · ' + dj.queue.length)
    .setDescription('**Likely next**  ' + nextText(dj) + '\n\n' + (rows.join('\n') || 'No requests waiting.'))
    .setFooter({ text: 'Listed in arrival order. Turns rotate between listeners.' })] };
}

export function recap(dj, end) {
  const played = dj.history.filter(p => !p.failed);
  const votes = played.reduce((n, p) => n + (p.voters ?? dj.votes.size), 0);
  const summary = [played.length + ' tracks', votes + ' energy votes',
    played.filter(p => p.skipped).length + ' skipped'].join('   ·   ');
  const rows = played.slice(-10).map(p => (p.skipped ? '↷ ' : '• ') + name(p.track));
  return { embeds: [new EmbedBuilder().setColor(color).setAuthor({ name: 'CORRUPT MUSIC  //  SET RECAP' })
    .setTitle(summary).setDescription([spark(played.slice(-40).map(p => p.track.energy)), '', ...rows].join('\n') || 'No tracks played.')
    .setFooter({ text: (end || 'Live') + '  •  Last 10 tracks  •  ' + dj.failed.size + ' failed files' })], components: [] };
}
