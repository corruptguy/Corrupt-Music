// Generate a deterministic sleeve per track. No external artwork or fonts.
const palettes = [
  ['#181444', '#a14ade', '#ff8851', '#ffdf88', '#100d24'],
  ['#132a47', '#2f7eaf', '#64f4df', '#ffeed6', '#071933'],
  ['#551632', '#f25144', '#ffb83d', '#ffefad', '#260b23'],
  ['#091345', '#4750dd', '#91a8ff', '#f8c5ff', '#0e0a2e'],
  ['#342345', '#b64198', '#ff9ebc', '#ffeadd', '#200c30'],
  ['#182f36', '#38847b', '#9ec881', '#ffefad', '#0b2429'],
];

export function sleeve(n, large = false) {
  const [top, mid, low, sun, ground] = palettes[n % palettes.length];
  const prefix = (large ? 'big' : 'small') + n;
  const mountain = (i) => {
    const y = x => 120 + i * 11 + 40 * Math.sin(Math.PI * x / 300)
      + 8 * Math.cos(x * .059 + i + n) + 5 * Math.sin(x * .13 + n + i) + 2 * Math.sin(x * .45 + i);
    let path = 'M0 300';
    for (let x = 0; x <= 300; x += large ? 2 : 10) path += 'L' + x + ' ' + Math.round(y(x));
    return '<path d="' + path + 'V300Z" fill="' + ground + '" opacity="' + (0.24 + i * .18) + '"/>';
  };
  const rand = i => Math.abs(Math.sin(12.453 * i + 3.43 * n) * 1537) % 1;
  const repeat = (count, f) => Array.from({ length: count }, (_, i) => f(i)).join('');
  return `<svg class="cover" viewBox="0 0 300 300" aria-hidden="true">
    <defs>
      <linearGradient id="${prefix}s" x2="0" y2="1">
        <stop stop-color="${top}"/><stop offset=".32" stop-color="${mid}"/><stop offset=".58" stop-color="${low}"/><stop offset="1" stop-color="${ground}"/>
      </linearGradient>
      <linearGradient id="${prefix}w" x2="0" y2="1"><stop stop-color="${low}"/><stop offset=".38" stop-color="${mid}"/><stop offset="1" stop-color="${ground}"/></linearGradient>
      <linearGradient id="${prefix}d" x2="0" y2="1"><stop stop-color="${sun}"/><stop offset="1" stop-color="${low}"/></linearGradient>
    </defs>
    <rect width="300" height="300" fill="url(#${prefix}s)"/>
    ${large ? repeat(95,i=>`<circle cx="${rand(i)*300}" cy="${rand(220+i)*100}" r="${rand(i+40)*.85}" fill="white" opacity=".75"/>`) : ''}
    <circle cx="150" cy="118" r="68" fill="url(#${prefix}d)"/>
    ${large ? repeat(8, i=>`<path d="M64 ${121+i*6}h174" stroke="${low}" opacity=".6" stroke-width="${1+i*.32}"/>`) : ''}
    ${repeat(4, mountain)}
    <path d="M0 189H300V300H0Z" fill="url(#${prefix}w)"/>
    ${repeat(large ? 112 : 19, i=>`<path d="M${150+(rand(i)-.5)*(52+i*.6)} ${189+i*(large?.8:4)}h${2+rand(i+30)*24}" opacity="${.9-i*.008}" stroke="${sun}" stroke-width="${rand(i+20)*2}"/>`)}
    <path d="M0 151L16 160 26 159 55 184 80 188 118 201 78 205 52 215 98 222 81 228 139 240 73 254 112 265 207 300H0Z" fill="${ground}"/>
    <path d="M300 149L262 177 258 176 228 190 194 197 245 207 216 217 277 227 245 232 193 250 239 261 182 279 118 300H300Z" fill="${ground}"/>
    ${large ? repeat(60,i=>`<path d="M${i<30?rand(i)*65:235+rand(i)*65} ${194+rand(i+7)*5}l-3 -4h1l-1 -3 3 -${rand(23+i)*22+4} 4 15 -1 1 1 6Z" fill="${ground}"/>`) : ''}
  </svg>`;
}

const paths = {
  player:'M3 10v4m4-8v12M12 3v18m5-15v12m4-8v4', music:'M9 18V5l12-2v13M9 18a3 3 0 1 1-3-3h3m12 1a3 3 0 1 1-3-3h3',
  history:'M3 4v6h6M3 10a9 9 0 1 1 2 8m7-11v5l3 2', chevron:'m6 9 6 6 6-6',
  channel:'M3 9v6h4l5 4V5L7 9H3Zm13 0q3 3 0 6m3-9q6 6 0 12',
  listeners:'M3 15v-3a9 9 0 0 1 18 0v3M3 15v3a2 2 0 0 0 2 2h2v-7H3Zm18 0v3a2 2 0 0 1-2 2h-2v-7h4Z',
  plus:'M12 5v14M5 12h14', remove:'m6 6 12 12M6 18 18 6', energy:'M14 2 4 14h7l-1 8 10-12h-7Z',
  queue:'M3 6h18M3 12h11M3 18h8m6-4 5 3-5 3Z', radio:'M12 11a1 1 0 1 1 0 2 1 1 0 1 1 0-2M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14',
  pause:'M6 5h4v14H6zm8 0h4v14h-4z', resume:'M6 4v16l14-8z', skip:'M5 5v14l11-7zM18 5h1v14h-1z', stop:'M6 6h12v12H6z',
};
export function icon(id) {
  const solid = ['pause','resume','skip','stop'].includes(id);
  return `<svg width="19" height="19" viewBox="0 0 24 24" fill="${solid ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[id]}"/></svg>`;
}
