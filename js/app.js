import { Game } from './game.js';
import { LEVELS, WORLDS, worldOf, levelsInWorld } from './levels.js';
import { createNet } from './net.js';

const $ = (id) => document.getElementById(id);
const screens = {
  boot: $('screen-boot'),
  home: $('screen-home'),
  lobby: $('screen-lobby'),
  join: $('screen-join'),
  story: $('screen-story'),
  map: $('screen-map'),
};

function show(name) {
  for (const [k, el] of Object.entries(screens)) el.classList.toggle('on', k === name);
}

const state = {
  me: 'local',
  code: null,
  role: 'sayed',
  joinRole: 'yasmin',
  solo: false,
  ready: false,
  peerReady: false,
  hearts: 0,
  unlocked: 1,
  level: 0,
  players: {},
};

let game = null;

function toast(msg) {
  const box = $('toasts');
  if (!box) return;
  const d = document.createElement('div');
  d.className = 'toast';
  d.textContent = msg;
  box.appendChild(d);
  setTimeout(() => d.remove(), 2400);
}

function showScreenOnly(name) {
  show(name);
  $('hud').classList.add('hidden');
  $('wait-peer').classList.add('hidden');
}

function goHome() {
  net.destroy();
  state.ready = false;
  state.peerReady = false;
  showScreenOnly('home');
}

const net = createNet({
  onJoin() {
    const role = state.role === 'sayed' ? 'yasmin' : 'sayed';
    state.players.peer = { name: role === 'sayed' ? 'سيد' : 'ياسمين', role, ready: false };
    net.send('hello', { role: state.role, name: state.role === 'sayed' ? 'سيد' : 'ياسمين' });
    renderLobby();
    toast('الشريك دخل');
  },
  onLink() {
    $('wait-peer').classList.add('hidden');
  },
  onClose() {
    toast('الشريك خرج');
    if ($('hud') && !$('hud').classList.contains('hidden')) $('wait-peer').classList.remove('hidden');
    state.peerReady = false;
    delete state.players.peer;
    renderLobby();
  },
  onError: toast,
  onMsg: onNet,
});

function onNet(type, data) {
  if (type === 'hello') {
    state.players.peer = { name: data.name, role: data.role, ready: false };
    if (data.role === state.role) {
      state.role = data.role === 'sayed' ? 'yasmin' : 'sayed';
    }
    renderLobby();
  } else if (type === 'ready') {
    if (state.players.peer) state.players.peer.ready = !!data;
    renderLobby();
    maybeStart();
  } else if (type === 'start') {
    state.ready = false;
    openStory(data.level || 0);
  } else if (type === 'move') {
    if (game && !state.solo) game.applyPeer(data);
  } else if (type === 'obj') {
    if (game) game.applyObj(data.key, data.value);
  } else if (type === 'emote') {
    if (game) game.showEmote(data.role, data.emote);
    if (data.role !== state.role) spawnBubble(data.emote, data.role);
  } else if (type === 'chat') {
    toast((data.name || '') + ': ' + data.text);
  } else if (type === 'hearts') {
    state.hearts = data | 0;
    $('hud-hearts').textContent = '❤ ' + state.hearts;
  } else if (type === 'win') {
    state.level = data.next;
    state.unlocked = data.unlocked;
    state.hearts = data.hearts;
  } else if (type === 'restart') {
    if (game) game.restart();
  } else if (type === 'setLevel') {
    openStory(data | 0);
  } else if (type === 'swap') {
    state.role = state.role === 'sayed' ? 'yasmin' : 'sayed';
    if (state.players.me) state.players.me.role = state.role;
    if (state.players.peer) state.players.peer.role = state.role === 'sayed' ? 'yasmin' : 'sayed';
    renderLobby();
  }
}

function drawQR(code) {
  const canvas = $('qr');
  if (!canvas || !window.QRCode) return;
  const url = location.origin + location.pathname + '?room=' + code;
  window.QRCode.toCanvas(canvas, url, { width: 168, margin: 1, color: { dark: '#0b1c24', light: '#ffffff' } }, () => {});
}

function renderLobby() {
  if (!state.code && !screens.lobby.classList.contains('on')) return;
  if (state.code) {
    $('room-code').textContent = state.code;
    $('wait-code').textContent = state.code;
  }
  const box = $('lobby-players');
  if (!box) return;
  const byRole = { sayed: null, yasmin: null };
  const me = state.players.me;
  const peer = state.players.peer;
  if (me) byRole[me.role] = me;
  if (peer) byRole[peer.role] = peer;
  box.innerHTML = ['sayed', 'yasmin'].map((role) => {
    const p = byRole[role];
    const img = role === 'sayed' ? 'assets/sayed.png' : 'assets/yasmin.png';
    const name = role === 'sayed' ? 'سيد' : 'ياسمين';
    if (!p) return `<div class="lp empty"><img src="${img}" alt=""/><b>${name}</b><div class="st">بتستنى…</div></div>`;
    return `<div class="lp"><img src="${img}" alt=""/><b>${p.name}</b><div class="st">${p.ready ? 'جاهز ✓' : 'داخل'}</div></div>`;
  }).join('');
  const n = (me ? 1 : 0) + (peer ? 1 : 0);
  $('lobby-status').textContent = n < 2 ? 'في انتظار الشريك… ابعتي الكود أو الـ QR' : 'اتنين جاهزين؟ دوسوا أنا جاهز';
  $('btn-ready').textContent = state.ready ? 'جاهز ✓ — دوس للإلغاء' : 'أنا جاهز';
}

function maybeStart() {
  if (state.solo) return;
  if (state.ready && state.players.peer && state.players.peer.ready) {
    net.send('start', { level: state.level });
    openStory(state.level);
  }
}

function openStory(levelIndex) {
  const lv = LEVELS[levelIndex];
  if (!lv) return;
  const w = WORLDS[lv.world];
  const firstOfWorld = LEVELS.findIndex((l) => l.world === lv.world) === levelIndex;
  $('story-world').textContent = w.emoji;
  $('story-title').textContent = firstOfWorld ? w.name : lv.name;
  $('story-text').textContent = firstOfWorld ? w.story : (lv.hint || 'حلوا اللغز سوا');
  showScreenOnly('story');
  $('btn-story-go').onclick = () => beginGame(levelIndex);
}

function setAbilityHud(role) {
  const btn = $('btn-skill');
  const chip = $('hud-you');
  if (role === 'sayed') {
    if (btn) { btn.querySelector('span').textContent = '⚒'; btn.querySelector('small').textContent = 'قوة'; }
    if (chip) chip.textContent = 'أنت سيد — القوة';
  } else {
    if (btn) { btn.querySelector('span').textContent = '💨'; btn.querySelector('small').textContent = 'اندفاع'; }
    if (chip) chip.textContent = 'أنت ياسمين — الاندفاع';
  }
}

function beginGame(levelIndex) {
  state.level = levelIndex;
  $('hud').classList.remove('hidden');
  $('win-banner').classList.add('hidden');
  $('finale').classList.add('hidden');
  for (const el of Object.values(screens)) el.classList.remove('on');

  const role = state.solo ? (game ? game.ctrl : 'sayed') : state.role;
  state.role = state.solo ? 'sayed' : role;
  $('solo-switch').classList.toggle('hidden', !state.solo);
  const lv = LEVELS[levelIndex];
  const w = worldOf(levelIndex);
  $('hud-level').textContent = 'المرحلة ' + (levelIndex + 1);
  $('hud-world').textContent = w.emoji + ' ' + w.name;
  $('hud-hint').textContent = lv.hint;
  $('hud-hearts').textContent = '❤ ' + state.hearts;
  setAbilityHud(state.solo ? 'sayed' : state.role);

  if (!game) {
    game = new Game($('c'), {
      solo: state.solo,
      role: state.solo ? 'sayed' : state.role,
      level: levelIndex,
      hearts: state.hearts,
      onMove: (m) => { if (!state.solo) net.send('move', m); },
      onObj: (k, v) => { if (!state.solo) net.send('obj', { key: k, value: v }); },
      onWin,
      onHeart: () => {
        state.hearts += 1;
        $('hud-hearts').textContent = '❤ ' + state.hearts;
        if (!state.solo) net.send('hearts', state.hearts);
        toast('قلب!');
      },
      onToast: toast,
    });
    game.start();
  } else {
    game.solo = state.solo;
    game.myRole = state.solo ? 'sayed' : state.role;
    game.ctrl = state.solo ? 'sayed' : state.role;
  }
  game.load(levelIndex);
}

function onWin(levelIndex) {
  if (state.solo) {
    state.unlocked = Math.max(state.unlocked, levelIndex + 2);
    state.level = levelIndex + 1;
  } else {
    state.unlocked = Math.max(state.unlocked, levelIndex + 2);
    state.level = levelIndex + 1;
    net.send('win', { next: state.level, unlocked: state.unlocked, hearts: state.hearts });
  }
  celebrate(levelIndex);
}

function celebrate(levelIndex) {
  if (levelIndex >= LEVELS.length - 1) {
    $('finale').classList.remove('hidden');
    return;
  }
  $('win-msg').textContent = LEVELS[levelIndex + 1]
    ? ('الجاية: ' + LEVELS[levelIndex + 1].name)
    : 'خلصتوا العالم!';
  $('win-banner').classList.remove('hidden');
}

function buildMap() {
  const root = $('map-scroll');
  root.innerHTML = WORLDS.map((w) => {
    const list = levelsInWorld(w.id);
    const cells = list.map((l) => {
      const open = l.index < state.unlocked || state.solo;
      const cur = l.index === state.level;
      return `<button class="lv ${open ? 'on' : 'lock'} ${cur ? 'cur' : ''}" data-i="${l.index}" ${open ? '' : 'disabled'}>${l.index + 1}</button>`;
    }).join('');
    return `<div class="world-block"><h3><span>${w.emoji} ${w.name}</span><span>${list.length} مراحل</span></h3><div class="lv-grid">${cells}</div></div>`;
  }).join('');
  root.querySelectorAll('.lv.on').forEach((b) => {
    b.onclick = () => {
      const i = +b.dataset.i;
      if (!state.solo) net.send('setLevel', i);
      openStory(i);
    };
  });
  $('hearts-num').textContent = state.hearts;
}

function on(id, ev, fn) {
  const el = $(id);
  if (el) el.addEventListener(ev, fn);
}

on('btn-create', 'click', async () => {
  state.solo = false;
  state.role = 'sayed';
  state.ready = false;
  state.players = { me: { name: 'سيد', role: 'sayed', ready: false } };
  toast('بنفتح الغرفة…');
  try {
    const code = await net.host();
    state.code = code;
    drawQR(code);
    renderLobby();
    showScreenOnly('lobby');
  } catch (e) {
    toast('ما قدرناش نفتح غرفة. حدّث الصفحة وجرّب تاني');
  }
});

$('btn-join').onclick = () => showScreenOnly('join');

$('btn-solo').onclick = () => {
  state.solo = true;
  state.unlocked = LEVELS.length;
  state.role = 'sayed';
  openStory(0);
};

$('lobby-back').onclick = goHome;
$('join-back').onclick = goHome;
$('map-back').onclick = () => {
  $('hud').classList.add('hidden');
  if (state.solo) goHome();
  else showScreenOnly('lobby');
};
$('btn-do-join').onclick = doJoin;
$('join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') doJoin(); });
document.querySelectorAll('.who-btn').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('.who-btn').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    state.joinRole = b.dataset.role;
  };
});
$('btn-copy').onclick = async () => {
  const url = location.origin + location.pathname + '?room=' + state.code;
  try {
    await navigator.clipboard.writeText(state.code + ' — ' + url);
    toast('اتنسخ الكود والرابط');
  } catch { toast(state.code); }
};
$('btn-share').onclick = async () => {
  const url = location.origin + location.pathname + '?room=' + state.code;
  const text = 'تعالي نلعب سيد وياسمين. الكود: ' + state.code;
  if (navigator.share) {
    try { await navigator.share({ title: 'سيد وياسمين', text, url }); } catch {}
  } else {
    try { await navigator.clipboard.writeText(url); toast('الرابط اتنسخ'); } catch {}
  }
};
$('btn-swap').onclick = () => {
  if (!net.isHost) return toast('سيد يبدّل الشخصيات');
  net.send('swap', 1);
  state.role = state.role === 'sayed' ? 'yasmin' : 'sayed';
  if (state.players.me) state.players.me.role = state.role;
  if (state.players.peer) state.players.peer.role = state.role === 'sayed' ? 'yasmin' : 'sayed';
  renderLobby();
};
$('btn-ready').onclick = () => {
  state.ready = !state.ready;
  if (state.players.me) state.players.me.ready = state.ready;
  net.send('ready', state.ready);
  renderLobby();
  maybeStart();
};
$('btn-next').onclick = () => {
  $('win-banner').classList.add('hidden');
  openStory(Math.min(LEVELS.length - 1, state.level));
};
$('btn-replay').onclick = () => {
  $('finale').classList.add('hidden');
  if (!state.solo) net.send('setLevel', 0);
  openStory(0);
};
$('btn-restart').onclick = () => {
  if (game) game.restart();
  if (!state.solo) net.send('restart', 1);
};
$('btn-map').onclick = () => { buildMap(); showScreenOnly('map'); };
$('btn-hint').onclick = () => toast(LEVELS[state.level] ? LEVELS[state.level].hint : '');
$('btn-switch').onclick = () => {
  if (!game) return;
  game.switchSolo();
  setAbilityHud(game.ctrl);
};

$('emotes').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const em = b.dataset.e;
  const role = state.solo ? (game ? game.ctrl : 'sayed') : state.role;
  if (!state.solo) net.send('emote', { role, emote: em });
  if (game) game.showEmote(role, em);
  spawnBubble(em, role);
};
$('quick-chat').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const t = b.dataset.c;
  const name = (state.solo ? (game && game.ctrl === 'yasmin' ? 'ياسمين' : 'سيد') : (state.role === 'sayed' ? 'سيد' : 'ياسمين'));
  toast(name + ': ' + t);
  if (!state.solo) net.send('chat', { name, text: t });
};

function spawnBubble(text, role) {
  if (!game) return;
  const p = game.players[role || state.role];
  if (!p) return;
  const pos = game.project(p);
  const d = document.createElement('div');
  d.className = 'bubble';
  d.textContent = text;
  d.style.left = pos.x + 'px';
  d.style.top = pos.y + 'px';
  $('bubbles').appendChild(d);
  setTimeout(() => d.remove(), 1800);
}

async function doJoin() {
  const code = $('join-code').value.replace(/\D/g, '').slice(0, 4);
  if (code.length < 4) return toast('اكتب الكود كامل');
  state.solo = false;
  state.role = state.joinRole;
  state.ready = false;
  state.players = { me: { name: state.role === 'sayed' ? 'سيد' : 'ياسمين', role: state.role, ready: false } };
  toast('بندور على الغرفة…');
  try {
    await net.join(code);
    state.code = code;
    net.send('hello', { role: state.role, name: state.players.me.name });
    drawQR(code);
    renderLobby();
    showScreenOnly('lobby');
  } catch (e) {
    toast(e.message || 'الكود غلط أو سيد لسه ما فتحش الغرفة');
  }
}

function boot() {
  window.__gameReady = true;
  const q = new URLSearchParams(location.search);
  const room = q.get('room');
  showScreenOnly('home');
  if (room) {
    $('join-code').value = room.replace(/\D/g, '').slice(0, 4);
    showScreenOnly('join');
  }
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(boot, 400));
} else {
  setTimeout(boot, 400);
}

document.addEventListener('touchmove', (e) => {
  if (!screens.map.classList.contains('on') && !screens.home.classList.contains('on')) e.preventDefault();
}, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
