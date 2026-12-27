import { icon, sleeve } from './art.js';
const $ = id => document.getElementById(id);
const esc = val => String(val).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const time = frames => Math.floor(frames / 3000) + ':' + String(Math.floor(frames / 50) % 60).padStart(2, '0');
const key = location.hash.slice(1) || sessionStorage.getItem('cm-key');
if (location.hash) {
  sessionStorage.setItem('cm-key', key);
  history.replaceState(null, '', '/');
}
let es = localStorage.getItem('cm-language') === 'es';
const t = (en, spanish) => es ? spanish : en;
let catalog, data, page = 'player', room, signature, clock, busy = false, sequence = 0;
let query = '', limit = 30, timer, confirmation;
const tracks = new Map();
function toast(message) {
  $('toast').hidden = false;
  $('toast').textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => $('toast').hidden = true, 3200);
}
async function api(path, body) {
  const headers = {};
  if (key) headers.Authorization = 'Bearer ' + key;
  const options = { headers, signal: AbortSignal.timeout(5000) };
  if (body) {
    headers['Content-Type'] = 'application/json';
    options.method = 'POST';
    options.body = JSON.stringify(body);
  }
  const r = await fetch('/api/' + path + '?room=' + encodeURIComponent(room ?? ''), options);
  if (r.status === 401) throw Error(t('Open the private dashboard link printed by the bot.', 'Abre el enlace privado que aparece en la consola del bot.'));
  const result = await r.json();
  if (!r.ok) throw Error(result.error === 'unavailable'
    ? t('Track unavailable, already queued or request limit reached.', 'Pista no disponible, repetida o límite alcanzado.')
    : t('Session changed. Check the current track.', 'La sesión cambió. Comprueba la pista actual.'));
  return result;
}
function navigation() {
  document.documentElement.lang = es ? 'es' : 'en';
  $('lang').textContent = es ? 'EN' : 'ES';
  $('lang').title = es ? 'English' : 'Español';
  $('nav').innerHTML = [['player', t('Player','Reproductor')],['music', t('Library','Biblioteca')],['history',t('History','Historial')]]
    .map(([id, title]) => `<button data-page="${id}" aria-current="${page === id ? 'page' : 'false'}">${icon(id)}${title}</button>`).join('');
  $('chevron').innerHTML = icon('chevron');
  $('add').innerHTML = icon('plus') + t('Add tracks','Añadir pistas');
  $('add').hidden = page === 'music';
  $('foot').textContent = catalog.demo ? t('Silent preview · Fictional tracks · No Discord connection','Vista previa sin audio · Pistas ficticias · Sin conexión a Discord') : t('Local controls · Audio plays in Discord','Controles locales · Audio en Discord');
}
function status(offline = false) {
  $('status').classList.toggle('offline', offline);
  $('status').textContent = offline ? t('Offline','Sin conexión') : catalog.demo ? t('Demo mode','Modo demo') : t('Connected','Conectado');
}
function wave(n) {
  let bars = '';
  for (let i = 0; i < 102; i++) {
    const h = 6 + (12 + 26 * Math.abs(Math.sin(i / 10 + n))) * (.3 + .7 * Math.abs(Math.sin(i * 17.93 + 1)));
    bars += `<rect x="${i*5}" y="${24-h/2}" rx="1.4" width="2.9" height="${h}"/>`;
  }
  return `<svg class="wave" viewBox="0 0 510 48" preserveAspectRatio="none" aria-hidden="true">
    <defs><clipPath id="progress"><rect id="elapsed" height="48"/></clipPath></defs>
    <g fill="#494b50">${bars}</g><g clip-path="url(#progress)" fill="currentColor">${bars}</g></svg>`;
}
function updateClock() {
  if (!$('elapsed') || !data?.session) return;
  const frames = tracks.get(data.current).frames;
  const pos = Math.min(frames, data.frame + (data.paused ? 0 : Math.min(150, (performance.now() - clock) / 20)));
  $('elapsed').setAttribute('width', 510 * pos / frames);
  $('position').textContent = time(pos);
}
function player() {
  const track = tracks.get(data.current);
  const state = data.paused ? 'resume' : 'pause';
  const button = (a, label) => `<button class="control ${a}" data-action="${a}" aria-label="${label}" title="${label}">${icon(a)}</button>`;
  return `<article class="card playing">
    <div class="art">${sleeve(track.index, true)}</div>
    <div class="details">
      <div class="eyebrow">${icon('player')}${data.paused ? t('Paused','En pausa') : t('Now playing','Sonando')}</div>
      <h1>${esc(track.song)}</h1>
      <div class="artist">${esc(track.artist || t('Unknown artist','Artista desconocido'))}</div>
      ${wave(track.index)}
      <div class="times"><span id="position"></span>${time(track.frames)}</div>
      <div class="transport">
        ${button(state, data.paused ? t('Resume','Reanudar') : t('Pause','Pausar'))}
        ${button('skip',t('Skip','Saltar'))}
        ${button('stop',t('End set','Terminar sesión'))}
        <span class="energy">${icon('energy')}${track.energy} ${t('energy','energía')}</span>
      </div>
    </div>
  </article>`;
}
function radio() {
  const modes = [...catalog.modes, { id:'off', name:t('Off','Off'), curve:[50,50] }];
  const curve = modes.find(m => m.id === data.mode).curve;
  const pts = curve.map((v,i) => [6 + i * 288 / (curve.length - 1), 88 - v * .8]);
  const index = data.turn % pts.length;
  pts[index][1] = 88 - data.target * .8;
  const path = pts.map(p => p.join(',')).join(' ');
  return `<article class="card radio">
    <h2>${icon('radio')}${t('Adaptive radio','Radio adaptativa')}</h2>
    <div class="modes">${modes.map(m => `<button data-action="mode" data-value="${esc(m.id)}" aria-pressed="${m.id===data.mode}">${esc(m.name)}</button>`).join('')}</div>
    <div class="metric"><div>${t('Next energy target','Objetivo de energía')}</div><strong>${data.target}<small> / 100</small></strong></div>
    <svg class="chart" viewBox="0 0 300 96" preserveAspectRatio="none" role="img" aria-label="${curve.join(' → ')}">
      <defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".31"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      <path d="M6 10H294M6 50H294M6 90H294" stroke="#3e4143" stroke-dasharray="3 4"/>
      <polygon points="6,96 ${path} 294,96" fill="url(#shade)"/>
      <polyline points="${path}" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" fill="none"/>
      ${pts.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i === index ? 5 : 2.7}" fill="${i===index?'currentColor':'#191a1e'}" stroke="currentColor" stroke-width="1.6"/>`).join('')}
    </svg>
    <div class="legend"><span>${t('Room votes','Votos')} <b>${data.votes}</b></span><span>${data.mode === 'off' ? t('Requests only','Solo pedidos') : t('Step ','Paso ') + (index+1) + ' / ' + pts.length}</span></div>
  </article>`;
}
function list(items, kind) {
  if (!items.length) return `<p class="empty">${kind === 'music' ? t('No matching tracks.','No hay resultados.') : t('No tracks here yet.','Aún no hay pistas.')}</p>`;
  return `<div class="list">${items.map(({id,skipped}, n)=>{
    const track = tracks.get(id);
    const next = kind === 'player' && id === data.next;
    const add = kind === 'music';
    const already = data.queue?.includes(id) || data.current === id;
    const action = add ? 'add' : 'remove';
    const label = add ? (already ? t('Already in set','Ya en la sesión') : t('Add','Añadir')) : t('Remove','Quitar');
    const button = `<button class="rowbtn" data-action="${action}" data-value="${esc(id)}" title="${label}" aria-label="${label} · ${esc(track.song)}" ${add && (already || !data.session) ? 'disabled':''}>${icon(add ? 'plus' : 'remove')}</button>`;
    return `<div class="row">
      <span class="num">${String(n+1).padStart(2,'0')}</span>
      ${sleeve(track.index)}
      <div class="names"><b>${esc(track.song)}</b><span>${esc(track.artist)}</span></div>
      <div>${next ? '<span class="next">'+t('Up next','Siguiente')+'</span>' : skipped ? t('Skipped','Saltada') : ''}</div>
      <span class="level" title="${t('Energy','Energía')}">${icon('energy')}${track.energy}</span>
      <span class="duration">${time(track.frames)}</span>
      ${kind === 'history' ? '' : button}
    </div>`;
  }).join('')}</div>`;
}
function searchResults() {
  const found = catalog.library.filter(track => track.title.toLowerCase().includes(query.toLowerCase().trim()));
  $('results').innerHTML = list(found.slice(0,limit), 'music') + (found.length > limit ? '<button id="more">'+t('Show more','Ver más')+'</button>' : '');
}
function render() {
  navigation();
  const view = $('view');
  $('channel').innerHTML = data.session ? icon('channel') + esc(data.channel) + '<i></i>' + icon('listeners') + data.listeners + t(' listeners',' oyentes') : t('No active set','Sin sesión activa');
  if (page === 'music') {
    const focus = document.activeElement === $('search');
    const pos = $('search')?.selectionStart;
    view.innerHTML = `<article class="card table"><div class="section"><h2>${icon('music')}${t('Library','Biblioteca')}<small>${catalog.library.length}</small></h2><input type="search" id="search" placeholder="${t('Search tracks or artists','Buscar pistas o artistas')}" aria-label="${t('Search','Buscar')}"></div><div id="results"></div></article>`;
    $('search').value = query;
    if (focus) { $('search').focus(); $('search').setSelectionRange(pos,pos); }
    $('search').oninput = e => { query = e.target.value; limit = 30; searchResults(); };
    searchResults();
  } else if (!data.session) {
    view.innerHTML = `<article class="card empty"><h2>${data.connecting ? t('Connecting…','Conectando…') : t('No active set','Sin sesión activa')}</h2>${catalog.demo ?
      '<button class="primary" data-action="restart">'+t('Restart demo','Reiniciar demo')+'</button>' :
      t('Join a Discord voice channel and start with /play or /radio.','Entra en un canal de voz y usa /play o /radio.')}</article>`;
  } else if (page === 'history') {
    view.innerHTML = `<article class="card table"><h2>${icon('history')}${t('Current set','Sesión actual')}<small>${data.turn}</small></h2>${list(data.history,'history')}</article>`;
  } else {
    const items = data.queue.map(id=>({id})).sort((a,b)=>Number(b.id===data.next)-Number(a.id===data.next));
    view.innerHTML = `<div class="grid">${player()}${radio()}</div>
      <article class="card table"><div class="section"><h2>${icon('queue')}${t('Play queue','Cola de reproducción')}<small>${items.length}</small></h2>
      <span class="sub">${t('Rotating listener turns','Turnos entre oyentes')}</span></div>
      ${!items.length && data.next ? '<p class="empty">'+t('Next on radio · ','Siguiente en la radio · ')+esc(tracks.get(data.next).title)+'</p>' : list(items,'player')}</article>`;
    updateClock();
  }
}
async function sync(body) {
  if (busy && !body) return;
  if (body) { busy = true; $('room').disabled = true; }
  const ticket = ++sequence;
  try {
    const result = await api(body ? 'control' : 'state', body);
    if (ticket !== sequence) return;
    status();
    data = result;
    clock = performance.now();
    const next = JSON.stringify({ ...data, frame: 0 });
    if (signature !== next) { signature = next; render(); }
    if (body?.action === 'add') toast(t('Added to queue','Añadida a la cola'));
  } catch (e) {
    if (ticket !== sequence) return;
    if (body) toast(e.message);
    else status(true);
  } finally { if (body) { busy = false; $('room').disabled = false; } }
}
$('lang').onclick = () => { es = !es; localStorage.setItem('cm-language', es?'es':'en'); if (data) { status(); render(); } };
$('room').onchange = async e => {
  room = e.target.value;
  signature = null;
  data = null;
  $('view').replaceChildren();
  $('channel').textContent = '…';
  await sync();
};
$('confirm').onclose = () => {
  if ($('confirm').returnValue === 'stop' && confirmation.room === room) sync(confirmation.body);
};
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !data || busy) return;
  if (b.id === 'more') { limit += 30; searchResults(); return; }
  if (b.dataset.page || b.id === 'add') {
    page = b.dataset.page || 'music';
    render();
    if (page === 'music') $('search').focus();
    return;
  }
  const {action, value} = b.dataset;
  if (!action) return;
  const body = { action, value, session: data.session, turn: data.turn };
  if (action !== 'stop') return sync(body);
  confirmation = { room, body };
  $('confirm-title').textContent = t('End this set?', '¿Terminar esta sesión?');
  $('confirm-info').textContent = t('Playback will stop and the queue will be cleared.', 'La música se detendrá y se vaciará la cola.');
  $('cancel').textContent = t('Cancel','Cancelar');
  $('end').textContent = t('End set','Terminar');
  $('confirm').returnValue = '';
  $('confirm').showModal();
});
try {
  catalog = await api('catalog');
  catalog.library.forEach((track, index) => tracks.set(track.id, { ...track, index,
    song: track.artist ? track.title.slice(track.artist.length + 3) : track.title }));
  $('room').replaceChildren(...catalog.rooms.map(r => new Option(r.name, r.id)));
  room = $('room').value;
  $('intro').hidden = true;
  document.querySelector('.toolbar').hidden = false;
  await sync();
  setInterval(() => sync(), 1800);
  setInterval(updateClock, 200);
} catch (error) { $('notice').textContent = error.message; }
