// core.js: shared runtime: events, the back-button stack, sheets/dialogs/toasts,
// notifications + banners, the status bar, theme and the flashlight.
import { h, $, reflow, gesture, sfx, buzz, hm, prefs, uid, clamp } from './util.js';
import { S, list, front } from './store.js';
import { appInfo, iconTile, SB } from './icons.js';

export const T = {
  screen: 'lock',          // 'off' | 'lock' | 'home'
  notifs: [],
  events: [],
  lastInput: Date.now(),
  appOpen: null, appDark: false,
  lockLight: false, homeLight: false, setupActive: false,
  battery: null, torchOn: false,
  ev: new EventTarget(),
};
export const on = (n, f) => T.ev.addEventListener(n, (e) => f(e.detail));
export const emit = (n, d) => T.ev.dispatchEvent(new CustomEvent(n, { detail: d }));

// ---------- Back stack: Android back button / Escape closes the top layer ----------
const stack = [];
let guard = false, skipPop = 0;
export function pushBack(fn) {
  stack.push(fn);
  if (!guard) { try { history.pushState({ twin: 1 }, ''); guard = true; } catch { /* sandboxed */ } }
  return fn;
}
export function dropBack(fn) {
  const i = stack.lastIndexOf(fn);
  if (i >= 0) stack.splice(i, 1);
  if (!stack.length && guard) { guard = false; skipPop++; history.back(); }
}
export const backDepth = () => stack.length;
addEventListener('popstate', () => {
  if (skipPop) { skipPop--; return; }
  guard = false;
  const fn = stack[stack.length - 1];
  // While locked, only layers that belong to the lock screen respond to back.
  if (fn && T.screen !== 'home' && !fn.lockSafe) { history.pushState({ twin: 1 }, ''); guard = true; return; }
  stack.pop();
  if (fn) fn(true);
  if (stack.length && !guard) { history.pushState({ twin: 1 }, ''); guard = true; }
});
export function goBack() {
  const fn = stack[stack.length - 1];
  if (!fn) return false;
  if (T.screen !== 'home' && !fn.lockSafe) return false;
  fn();
  return true;
}

// ---------- Overlays (bottom sheets, dialogs, full-screen panels) ----------
export function overlay(build, { kind = 'sheet', dismiss = true, onClose, lockSafe = false } = {}) {
  const host = $('#sheets');
  const scrim = h('div.scrim');
  const box = h('div.' + kind);
  let closed = false;
  const close = (fromBack) => {
    if (closed) return;
    closed = true;
    if (fromBack !== true) dropBack(close);
    box.classList.remove('in');
    scrim.classList.remove('in');
    setTimeout(() => { box.remove(); scrim.remove(); host.classList.toggle('active', host.children.length > 0); }, 280);
    if (onClose) onClose();
  };
  close.lockSafe = lockSafe;
  close.box = box;
  build(box, close);
  host.append(scrim, box);
  host.classList.add('active');
  reflow(box);
  box.classList.add('in');
  scrim.classList.add('in');
  if (dismiss) scrim.addEventListener('click', () => close());
  if (kind === 'sheet') {
    const grab = box.querySelector('.grab');
    if (grab && dismiss) gesture(grab, {
      onMove: (s) => { box.style.transform = `translateY(${Math.max(0, s.dy)}px)`; },
      onEnd: (s) => { box.style.transform = ''; if (s.dy > 80 || s.vy > 0.5) close(); },
    });
  }
  pushBack(close);
  return close;
}
export function closeAllOverlays() {
  for (const fn of stack.slice().reverse()) if (fn.box) fn();
}

export function alertBox(title, msg, buttons = [{ label: 'OK', value: true, style: 'bold' }], { lockSafe = false } = {}) {
  return new Promise((res) => {
    let val = null;
    overlay((box, close) => {
      box.append(
        h('div.dlg-body', h('div.dlg-title', title), msg ? h('div.dlg-msg', msg) : null),
        h('div.dlg-btns' + (buttons.length > 2 ? '.stack' : ''),
          buttons.map((b) => h('button.dlg-btn' + (b.style ? '.' + b.style : ''), { onclick: () => { val = b.value; close(); } }, b.label))),
      );
    }, { kind: 'dialog', dismiss: false, lockSafe, onClose: () => res(val) });
  });
}
export const confirmBox = (title, msg, { ok = 'OK', cancel = 'Cancel', danger = false, lockSafe = false } = {}) =>
  alertBox(title, msg, [{ label: cancel, value: false }, { label: ok, value: true, style: danger ? 'danger' : 'bold' }], { lockSafe }).then((v) => !!v);

export function promptBox(title, { msg = '', value = '', placeholder = '', ok = 'Save', type = 'text', max = 120 } = {}) {
  return new Promise((res) => {
    let val = null;
    overlay((box, close) => {
      const inp = h('input.dlg-input', { type, value, placeholder, maxlength: max, enterkeyhint: 'done' });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { val = inp.value; close(); } });
      box.append(
        h('div.dlg-body', h('div.dlg-title', title), msg ? h('div.dlg-msg', msg) : null, inp),
        h('div.dlg-btns', h('button.dlg-btn', { onclick: () => close() }, 'Cancel'),
          h('button.dlg-btn.bold', { onclick: () => { val = inp.value; close(); } }, ok)),
      );
      setTimeout(() => { inp.focus(); inp.select(); }, 60);
    }, { kind: 'dialog', dismiss: false, onClose: () => res(val) });
  });
}

// items: [{label, value, danger}] → resolves to value or null
export function actionSheet(title, items, { lockSafe = false } = {}) {
  return new Promise((res) => {
    let val = null;
    overlay((box, close) => {
      box.append(
        h('div.as-group', title ? h('div.as-title', title) : null,
          items.map((it) => h('button.as-btn' + (it.danger ? '.danger' : ''), { onclick: () => { val = it.value; close(); } }, it.label))),
        h('button.as-btn.as-cancel', { onclick: () => close() }, 'Cancel'),
      );
    }, { kind: 'actions', lockSafe, onClose: () => res(val) });
  });
}

export function toast(msg, ms = 2400) {
  const t = h('div.toast', msg);
  $('#screen').append(t);
  reflow(t);
  t.classList.add('in');
  setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 320); }, ms);
}

// Toggle row + segmented control, shared by Settings and the editor.
export function toggle(checked, onchange) {
  const inp = h('input', { type: 'checkbox', checked });
  inp.addEventListener('change', () => { sfx.tap(); onchange(inp.checked); });
  return h('label.switch', inp, h('i'));
}
export function segmented(options, value, onchange) {
  const el = h('div.seg');
  const draw = () => {
    el.innerHTML = '';
    for (const [v, label] of options) el.append(h('button' + (v === value ? '.on' : ''), { onclick: () => { value = v; draw(); sfx.tap(); onchange(v); } }, label));
  };
  draw();
  return el;
}

// ---------- Notifications ----------
export async function loadNotifs() {
  T.notifs = await list.get('notifs');
  emit('notifs');
}
export function notify({ app, title, body = '', owner = null }) {
  const pid = owner || S.cur.id;
  const n = { id: uid(), app, title, body, ts: Date.now() };
  if (pid !== S.cur.id) {
    list.get('notifs', pid).then((a) => list.set('notifs', [n, ...a].slice(0, 60), pid));
    return;
  }
  T.notifs = [n, ...T.notifs].slice(0, 60);
  list.set('notifs', T.notifs);
  emit('notifs');
  const quiet = S.cur.sys.dnd;
  if (!quiet) { sfx.notify(); buzz([30, 60, 30]); }
  if (quiet) return;
  if (T.screen === 'home') banner(n);
  else if (T.screen === 'off' && S.cur === front() && T.wake) T.wake();
}
export function dismissNotif(id) {
  T.notifs = T.notifs.filter((n) => n.id !== id);
  list.set('notifs', T.notifs);
  emit('notifs');
}
export function clearNotifs() {
  T.notifs = [];
  list.set('notifs', []);
  emit('notifs');
}
export function notifCard(n, { onOpen, compact = false } = {}) {
  const a = appInfo(n.app);
  const el = h('div.n-card' + (compact ? '.compact' : ''),
    h('div.n-ico', iconTile(n.app)),
    h('div.n-main',
      h('div.n-top', h('b', a ? a.name : 'Twin'), h('span.n-time', agoShort(n.ts))),
      h('div.n-title', n.title), n.body ? h('div.n-body', n.body) : null));
  gesture(el, {
    onStart: (s) => Math.abs(s.dx) > Math.abs(s.dy),
    onMove: (s) => { el.style.transform = `translateX(${s.dx}px)`; el.style.opacity = String(1 - Math.min(1, Math.abs(s.dx) / 260)); },
    onEnd: (s) => {
      if (Math.abs(s.dx) > 110 || Math.abs(s.vx) > 0.6) {
        el.style.transition = 'transform .2s, opacity .2s';
        el.style.transform = `translateX(${Math.sign(s.dx) * 420}px)`;
        el.style.opacity = '0';
        setTimeout(() => dismissNotif(n.id), 200);
      } else { el.style.transform = ''; el.style.opacity = ''; }
    },
    onTap: () => onOpen && onOpen(n),
  });
  return el;
}
function agoShort(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h';
  return Math.floor(s / 86400) + 'd';
}
function banner(n) {
  const host = $('#banners');
  const b = notifCard(n, { onOpen: () => { hide(); if (T.openApp) T.openApp(n.app); } });
  b.classList.add('banner');
  host.append(b);
  reflow(b);
  b.classList.add('in');
  let gone = false;
  function hide() { if (gone) return; gone = true; b.classList.remove('in'); setTimeout(() => b.remove(), 380); }
  setTimeout(hide, 4800);
  gesture(b, {
    onStart: (s) => s.dy < 0,
    onMove: (s) => { b.style.transform = `translateY(${Math.min(0, s.dy)}px)`; },
    onEnd: (s) => { b.style.transform = ''; if (s.dy < -18) hide(); },
  });
}

// ---------- Status bar ----------
let sb = null;
export function initStatusBar() {
  sb = $('#statusbar');
  sb.append(h('span.sb-left'), h('span.sb-island'), h('span.sb-right', h('span.sb-sig', { html: SB.signal }), h('span.sb-net'), h('span.sb-bat', h('span.sb-pct'), h('span.sb-cell', h('i')))));
  if (navigator.getBattery) {
    navigator.getBattery().then((b) => {
      const upd = () => { T.battery = { level: b.level, charging: b.charging }; updateStatus(); emit('battery'); };
      b.addEventListener('levelchange', upd);
      b.addEventListener('chargingchange', upd);
      upd();
    }).catch(() => {});
  }
  addEventListener('online', updateStatus);
  addEventListener('offline', updateStatus);
  updateStatus();
}
export function refreshStatus() {
  if (!sb) return;
  let mode, light;
  if (T.setupActive) { mode = 'setup'; light = true; }
  else if (T.screen === 'off') { mode = 'off'; light = true; }
  else if (T.screen === 'lock') { mode = T.lockApp ? 'app' : 'lock'; light = T.lockApp ? true : !T.lockLight; }
  else if (T.appOpen) { mode = 'app'; light = T.appDark || $('#screen').dataset.theme === 'dark'; }
  else { mode = 'home'; light = !T.homeLight; }
  sb.dataset.mode = mode;
  sb.classList.toggle('dark-text', !light);
  const hb = $('#homebar');
  hb.dataset.mode = mode;
  hb.classList.toggle('dark', !light);
  updateStatus();
}
export function updateStatus() {
  if (!sb || !S.cur) return;
  const p = sb.dataset.mode === 'lock' ? front() : S.cur;
  const left = sb.querySelector('.sb-left');
  left.textContent = sb.dataset.mode === 'lock' ? (p.lock.carrier || '') : hm(new Date(), p.lock.h24);
  const net = sb.querySelector('.sb-net');
  const c = navigator.connection;
  if (!navigator.onLine) net.innerHTML = SB.nowifi;
  else if (c && c.type === 'cellular') net.textContent = (c.effectiveType || '4g').toUpperCase().replace('SLOW-', '');
  else net.innerHTML = SB.wifi;
  const bat = sb.querySelector('.sb-bat');
  if (T.battery) {
    const pct = Math.round(T.battery.level * 100);
    bat.hidden = false;
    bat.classList.toggle('charging', T.battery.charging);
    bat.classList.toggle('low', pct <= 20 && !T.battery.charging);
    bat.querySelector('.sb-pct').textContent = pct + '';
    bat.querySelector('.sb-cell i').style.width = clamp(pct, 4, 100) + '%';
  } else bat.hidden = true;
}

// ---------- Theme ----------
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
darkMQ.addEventListener && darkMQ.addEventListener('change', () => S.cur && applyTheme());
export function applyTheme() {
  const p = S.cur;
  const mode = p.theme.mode === 'auto' ? (darkMQ.matches ? 'dark' : 'light') : p.theme.mode;
  const scr = $('#screen');
  scr.dataset.theme = mode;
  scr.style.setProperty('--accent', p.theme.accent);
  prefs.sounds = p.sys.sounds;
  prefs.haptics = p.sys.haptics;
  $('#dim').style.opacity = String((1 - p.sys.brightness) * 0.8);
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = '#000000';
  refreshStatus();
  emit('theme');
}
export const isDark = () => $('#screen').dataset.theme === 'dark';

// ---------- Flashlight (Android Chrome only: needs the camera torch API) ----------
let torchStream = null;
export async function toggleTorch() {
  if (torchStream) {
    torchStream.getTracks().forEach((t) => t.stop());
    torchStream = null; T.torchOn = false; emit('torch');
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast(window.isSecureContext ? 'This browser has no camera access' : 'Flashlight needs the https:// version of Twin');
    return;
  }
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
    const tr = s.getVideoTracks()[0];
    const caps = tr.getCapabilities ? tr.getCapabilities() : {};
    if (!caps.torch) { s.getTracks().forEach((t) => t.stop()); toast('This browser can’t switch the flashlight on'); return; }
    await tr.applyConstraints({ advanced: [{ torch: true }] });
    torchStream = s; T.torchOn = true; emit('torch'); buzz(15);
  } catch (e) {
    toast(e && e.name === 'NotAllowedError' ? 'Allow camera access to use the flashlight' : 'Flashlight unavailable');
  }
}
export const torchOff = () => { if (torchStream) toggleTorch(); };
