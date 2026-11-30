// lock.js: lock screen, passcode keypad, screen-off / always-on display, unlock.
import { h, $, gesture, hm, longDate, sfx, buzz, reflow, clamp } from './util.js';
import { S, front, visible, matchPin, pinLengths, pinOK, saveDevice } from './store.js';
import { T, emit, on, pushBack, dropBack, overlay, refreshStatus, notifCard, closeAllOverlays, toggleTorch } from './core.js';
import { paintWall, wallIsLight } from './wallpapers.js';
import { avatarEl, ICON, iconTile } from './icons.js';

export const FONTS = [
  { id: 'classic', name: 'Classic' }, { id: 'thin', name: 'Thin' }, { id: 'rounded', name: 'Rounded' },
  { id: 'serif', name: 'Serif' }, { id: 'tall', name: 'Tall' }, { id: 'mono', name: 'Mono' }, { id: 'outline', name: 'Outline' },
];
export const LAYOUTS = [['top', 'Top'], ['stacked', 'Stacked'], ['center', 'Centre']];

// The clock/date/message block. Used by the lock screen, the editor and setup.
export function makeFace() {
  const date = h('div.face-date'), time = h('div.face-time'), msg = h('div.face-msg');
  const el = h('div.face', date, time, msg);
  let L = null, last = '';
  function render(lock) {
    L = lock; last = '';
    el.className = `face f-${L.font} lay-${L.layout}`;
    el.style.setProperty('--clock', L.color);
    el.style.setProperty('--csize', String(L.size));
    date.hidden = !L.showDate;
    msg.textContent = L.message || '';
    msg.hidden = !L.message;
    tick();
  }
  function tick() {
    if (!L) return;
    const d = new Date();
    const t = hm(d, L.h24, L.seconds && L.layout !== 'stacked');
    if (t !== last) {
      last = t;
      if (L.layout === 'stacked') {
        const [a, b] = t.split(':');
        time.replaceChildren(h('span', a.padStart(2, '0')), h('span', b));
      } else time.textContent = t;
    }
    const ds = longDate(d);
    if (date.textContent !== ds) date.textContent = ds;
  }
  return { el, render, tick };
}

let root, wall, content, face, notifsEl, userBtn, offEl, kp, torchBtn;
let kpOpen = false, purpose = 'unlock', entry = '', fails = 0, until = 0, cdTimer = 0, lastTap = 0;

export function initLock() {
  root = $('#lock');
  offEl = $('#off');
  wall = h('div.wall', h('div.wall-fill'));
  face = makeFace();
  notifsEl = h('div.lock-notifs');
  userBtn = h('button.lock-user', { 'aria-label': 'Switch account', onclick: pickUser });
  torchBtn = h('button.lock-round', { 'aria-label': 'Flashlight', html: ICON.torch, onclick: () => toggleTorch() });
  const cam = h('button.lock-round', { 'aria-label': 'Camera', html: ICON.camera, onclick: () => T.openApp('camera', null, { locked: true }) });
  content = h('div.lock-content',
    h('div.lock-face', face.el),
    notifsEl,
    h('div.lock-bottom', torchBtn, h('div.lock-mid', userBtn, h('div.lock-hint', 'Swipe up to open')), cam));
  kp = buildKeypad();
  root.append(wall, content, kp.el);

  gesture(content, {
    filter: (e) => !kpOpen && T.screen === 'lock' && !e.target.closest('button'),
    onStart: (s) => { if (Math.abs(s.dx) > Math.abs(s.dy) || s.dy > 0) return false; content.classList.add('dragging'); },
    onMove: (s) => {
      const dy = Math.min(0, s.dy);
      content.style.transform = `translateY(${dy * 0.55}px)`;
      content.style.opacity = String(clamp(1 + dy / 340, 0, 1));
    },
    onEnd: (s) => { content.classList.remove('dragging'); if (s.dy < -70 || s.vy < -0.45) proceed(); else resetContent(); },
    onTap: (s) => { if (!s.target.closest('.n-card')) nudge(); },
    onLong: (s) => { if (!s.target.closest('.n-card')) customize(); },
  });

  offEl.addEventListener('pointerup', () => {
    const need = (front() && front().sys.wakeTaps) || 1;
    const now = Date.now();
    if (need === 1 || now - lastTap < 380) { lastTap = 0; wake(); } else lastTap = now;
  });
  on('notifs', () => { if (T.screen !== 'home') renderNotifs(); if (T.screen === 'off') renderAOD(); });
  on('torch', () => torchBtn.classList.toggle('on', T.torchOn));
  T.wake = wake;
}

export function renderLock() {
  const f = front();
  if (!f) return;
  const L = f.lock;
  paintWall(wall, L.wallpaper, { dim: L.dim, blur: L.blur });
  face.render(L);
  T.lockLight = wallIsLight(L.wallpaper) && L.dim < 0.3;
  root.classList.toggle('light-wall', T.lockLight);
  const vis = visible();
  userBtn.hidden = vis.length < 2;
  userBtn.replaceChildren(avatarEl(f, 30));
  renderNotifs();
  refreshStatus();
}
export const tickLock = () => { if (T.screen === 'lock') face.tick(); };

function renderNotifs() {
  notifsEl.replaceChildren();
  const f = front();
  if (!f || !f.lock.notifs || S.cur !== f || !T.notifs.length) return;
  const shown = T.notifs.slice(0, 3);
  for (const n of shown) notifsEl.append(notifCard(n, { compact: true, onOpen: () => { T.pendingApp = n.app; proceed(); } }));
  if (T.notifs.length > shown.length) notifsEl.append(h('div.lock-more', `${T.notifs.length - shown.length} more`));
}

function resetContent() {
  content.style.transform = '';
  content.style.opacity = '';
  content.classList.remove('dragging');
}
function nudge() {
  root.classList.remove('nudge');
  reflow(root);
  root.classList.add('nudge');
  setTimeout(() => root.classList.remove('nudge'), 700);
}

// Swipe-up completed (or Enter pressed): passcode or straight in.
export function proceed() {
  if (T.screen !== 'lock' || kpOpen) return;
  const f = front();
  resetContent();
  if (f.pin) showKeypad('unlock');
  else unlockTo(f.id);
}
function customize() {
  if (T.screen !== 'lock') return;
  buzz(20);
  const f = front();
  resetContent();
  if (f.pin) showKeypad('customize');
  else T.openEditor(f);
}

// ---------- Keypad ----------
function buildKeypad() {
  const dots = h('div.kp-dots');
  const title = h('div.kp-title', 'Enter passcode');
  const av = h('div.kp-av');
  const keys = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ']];
  const key = (d, l) => h('button.kp-key', { 'data-d': d, onpointerdown: (e) => { e.preventDefault(); press(d); } }, h('b', d), h('small', l || ' '));
  const grid = h('div.kp-grid',
    keys.map(([d, l]) => key(d, l)),
    h('button.kp-key.kp-fn', { 'aria-label': 'Delete', html: ICON.del, onpointerdown: (e) => { e.preventDefault(); backspace(); } }),
    key('0', '+'),
    h('button.kp-key.kp-fn', { 'aria-label': 'Enter', html: ICON.ok, onpointerdown: (e) => { e.preventDefault(); submit(); } }));
  const cancel = h('button.kp-cancel', { onclick: () => closeKeypad() }, 'Cancel');
  return { el: h('div.keypad', h('div.kp-head', av, title, dots), grid, cancel), dots, title, av };
}
const closeKeypad = (fromBack) => {
  if (!kpOpen) return;
  kpOpen = false;
  if (fromBack !== true) dropBack(closeKeypad);
  root.classList.remove('kp');
  entry = '';
  resetContent();
};
closeKeypad.lockSafe = true;

function showKeypad(why) {
  purpose = why;
  entry = '';
  kpOpen = true;
  const f = front();
  kp.av.replaceChildren(visible().length > 1 ? avatarEl(f, 44) : '');
  setTitle();
  renderDots();
  root.classList.add('kp');
  pushBack(closeKeypad);
}
function setTitle() {
  clearInterval(cdTimer);
  const left = until - Date.now();
  if (left > 0) {
    const upd = () => {
      const s = Math.ceil((until - Date.now()) / 1000);
      if (s <= 0) { clearInterval(cdTimer); setTitle(); return; }
      kp.title.textContent = `Try again in ${s} s`;
    };
    upd();
    cdTimer = setInterval(upd, 1000);
    return;
  }
  kp.title.textContent = purpose === 'customize' ? 'Enter passcode to customise' : 'Enter passcode';
}
function renderDots() {
  const f = front();
  const n = Math.max(f.pin ? f.pin.len : 4, entry.length);
  kp.dots.replaceChildren(...Array.from({ length: n }, (_, i) => h('i' + (i < entry.length ? '.on' : ''))));
}
export function press(d) {
  if (!kpOpen) return;
  if (Date.now() < until) { buzz(30); return; }
  if (entry.length >= 12) return;
  entry += d;
  sfx.key(); buzz(6);
  renderDots();
  const f = front();
  const lens = purpose === 'unlock' ? pinLengths() : [f.pin.len];
  if (lens.includes(entry.length)) {
    const m = purpose === 'unlock' ? matchPin(entry) : (pinOK(f, entry) ? f : null);
    if (m) { success(m); return; }
  }
  if (entry.length >= Math.max(...lens)) fail();
}
export function backspace() {
  if (!kpOpen || !entry) return;
  entry = entry.slice(0, -1);
  sfx.key();
  renderDots();
}
export function submit() {
  if (!kpOpen || !entry) return;
  const f = front();
  const m = purpose === 'unlock' ? matchPin(entry) : (pinOK(f, entry) ? f : null);
  if (m) success(m); else fail();
}
function success(p) {
  fails = 0;
  if (purpose === 'customize') { closeKeypad(); T.openEditor(front()); return; }
  kpOpen = false;
  dropBack(closeKeypad);
  unlockTo(p.id);
}
function fail() {
  fails++;
  sfx.wrong(); buzz([50, 40, 50]);
  kp.dots.classList.remove('shake');
  reflow(kp.dots);
  kp.dots.classList.add('shake');
  const was = entry;
  setTimeout(() => { if (entry === was) { entry = ''; renderDots(); } }, 380);
  if (fails >= 5) {
    until = Date.now() + 30000 * 2 ** Math.min(4, fails - 5);
    setTitle();
  }
}
export const keypadOpen = () => kpOpen;

// ---------- Unlock / lock / wake ----------
export async function unlockTo(id) {
  const p = S.profiles[id];
  if (!p) return;
  if (S.cur.id !== id) await T.switchProfile(id);
  if (!p.hidden && S.device.front !== id) { S.device.front = id; saveDevice(); }
  sfx.unlock();
  T.screen = 'home';
  emit('screen', 'home');
  root.classList.remove('kp');
  root.classList.add('unlocking');
  const scr = $('#screen');
  scr.classList.remove('arrive');
  reflow(scr);
  scr.classList.add('arrive');
  refreshStatus();
  setTimeout(() => {
    if (T.screen !== 'home') return;
    root.classList.add('gone');
    root.classList.remove('unlocking');
    scr.classList.remove('arrive');
    resetContent();
  }, 460);
  if (T.pendingApp) { const a = T.pendingApp; T.pendingApp = null; setTimeout(() => T.openApp(a), 250); }
}

// Turn the "screen" off. With show=false the lock screen appears without the black screen
// (used when switching accounts).
export function screenOff({ instant = false, sound = true, show = false } = {}) {
  if (T.screen === 'off' && !show) return;
  const wasHome = T.screen === 'home';
  closeKeypad();
  closeAllOverlays();
  if (T.closeTransient) T.closeTransient();
  if (T.lockApp && T.closeApp) T.closeApp({ instant: true });
  root.classList.add('notrans');
  root.classList.remove('gone', 'unlocking', 'kp');
  resetContent();
  reflow(root);
  root.classList.remove('notrans');
  T.screen = show ? 'lock' : 'off';
  renderLock();
  if (show) {
    offEl.classList.remove('on', 'instant');
    root.classList.remove('woke'); reflow(root); root.classList.add('woke');
  } else {
    offEl.classList.toggle('instant', instant);
    offEl.classList.add('on');
    renderAOD();
    if (sound && wasHome) { sfx.lock(); buzz(12); }
  }
  emit('screen', T.screen);
  refreshStatus();
  T.lastInput = Date.now();
}
export const showLock = () => screenOff({ show: true });

export function wake() {
  if (T.screen !== 'off') return;
  T.screen = 'lock';
  offEl.classList.remove('on', 'instant');
  renderLock();
  root.classList.remove('woke');
  reflow(root);
  root.classList.add('woke');
  T.lastInput = Date.now();
  emit('screen', 'lock');
  refreshStatus();
}

export function renderAOD() {
  offEl.replaceChildren();
  const f = front();
  if (!f || !f.sys.aod) return;
  const d = new Date(), L = f.lock;
  const icons = S.cur === f ? [...new Set(T.notifs.map((n) => n.app))].slice(0, 5) : [];
  const bat = T.battery ? `${T.battery.charging ? 'Charging · ' : ''}${Math.round(T.battery.level * 100)}%` : '';
  const box = h('div.aod.f-' + L.font,
    h('div.aod-time', hm(d, L.h24)),
    h('div.aod-date', longDate(d)),
    icons.length ? h('div.aod-icons', icons.map((a) => iconTile(a))) : null,
    bat ? h('div.aod-bat', bat) : null);
  // Shift a few pixels each minute, like real always-on displays do against burn-in.
  const m = d.getHours() * 60 + d.getMinutes();
  box.style.transform = `translate(${((m * 7) % 25) - 12}px, ${((m * 11) % 41) - 20}px)`;
  offEl.append(box);
}

function pickUser() {
  const vis = visible();
  overlay((box, close) => {
    box.append(h('div.grab'), h('div.sheet-title', 'Accounts'),
      h('div.list', vis.map((p) => h('button.row.acct', { onclick: () => { close(); setFront(p.id); } },
        avatarEl(p, 36), h('span.row-label', p.name || 'Unnamed'),
        p.id === S.device.front ? h('span.row-check', { html: ICON.ok }) : null))));
  }, { lockSafe: true });
}
function setFront(id) {
  if (S.device.front === id) return;
  S.device.front = id;
  saveDevice();
  root.classList.add('swap');
  setTimeout(() => { renderLock(); root.classList.remove('swap'); }, 220);
}
