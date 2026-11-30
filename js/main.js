// main.js: boot, account switching, screen on/off when the app is left and reopened,
// keyboard, timers, desktop phone frame, offline support.
import { $ } from './util.js';
import { S, load, addProfile, front, saveDevice, list } from './store.js';
import { storage } from './db.js';
import { T, emit, initStatusBar, refreshStatus, updateStatus, applyTheme, loadNotifs, notify, toast, goBack, closeAllOverlays } from './core.js';
import { initLock, renderLock, tickLock, screenOff, showLock, wake, proceed, keypadOpen, press, backspace, submit, renderAOD } from './lock.js';
import { initHome, renderHome, tickHome } from './home.js';
import { initShade, closeShade } from './shade.js';
import { openApp, closeApp, initHomeBar } from './wm.js';
import { openEditor } from './editor.js';
import { runSetup } from './setup.js';

Object.assign(T, { openApp, closeApp, screenOff, proceed, openEditor, renderLock, renderHome });

async function loadEvents() {
  T.events = await list.get('events');
  emit('events');
}

T.switchProfile = async (id) => {
  closeApp({ instant: true });
  closeAllOverlays();
  closeShade();
  S.cur = S.profiles[id];
  applyTheme();
  await Promise.all([loadNotifs(), loadEvents()]);
  renderHome({ keepPage: false });
  emit('profile', id);
};

// From the control centre: show another account's lock screen.
T.switchUser = (id) => {
  if (!S.profiles[id]) return;
  S.device.front = id;
  saveDevice();
  showLock();
};

T.addAccount = async () => {
  closeApp({ instant: true });
  closeAllOverlays();
  const p = await runSetup({ first: false });
  if (!p) return;
  await addProfile(p);
  await T.switchProfile(p.id);
  if (!p.hidden) { S.device.front = p.id; await saveDevice(); }
  renderLock();
  arrive();
  setTimeout(() => notify({ app: 'settings', title: `Welcome, ${p.name}`, body: 'This account is separate from the others on this phone.' }), 900);
};

function arrive() {
  const scr = $('#screen');
  scr.classList.remove('arrive');
  void scr.offsetWidth;
  scr.classList.add('arrive');
  setTimeout(() => scr.classList.remove('arrive'), 700);
}

// ---------- Desktop: show the phone inside a frame ----------
function frame() {
  const W = innerWidth, H = innerHeight;
  const framed = W >= 640 && H >= 560 && !matchMedia('(pointer: coarse)').matches;
  document.body.classList.toggle('framed', framed);
  if (framed) {
    const hh = Math.min(880, H - 56);
    document.body.style.setProperty('--dev-h', hh + 'px');
    document.body.style.setProperty('--dev-w', Math.round(hh * 0.4615) + 'px');
  }
  document.body.classList.toggle('ios-standalone', navigator.standalone === true);
}

// ---------- Leaving and reopening the app = screen off and on ----------
function onHidden() {
  if (!S.cur || T.setupActive) return;
  T.hiddenAt = Date.now();
  if (T.grace) return;
  if (T.screen === 'lock' || (T.screen === 'home' && S.cur.sys.autoLock === 0)) screenOff({ instant: true, sound: false });
}
function onVisible() {
  if (!S.cur || T.setupActive) return;
  const away = Date.now() - (T.hiddenAt || Date.now());
  const grace = T.grace;
  T.grace = false;
  if (T.screen === 'home') {
    const al = S.cur.sys.autoLock;
    const limit = grace ? Math.max(al, 300) : al;
    if (al >= 0 && away >= limit * 1000) screenOff({ instant: true, sound: false });
  }
  if (T.screen === 'off') setTimeout(wake, 60);
}
document.addEventListener('visibilitychange', () => (document.hidden ? onHidden() : onVisible()));
addEventListener('pageshow', (e) => { if (e.persisted) onVisible(); });

// ---------- Keyboard (desktop) ----------
addEventListener('keydown', (e) => {
  T.lastInput = Date.now();
  if (T.setupActive || !S.cur) return;
  if (T.screen === 'off') { e.preventDefault(); wake(); return; }
  const sheetsOpen = $('#sheets').classList.contains('active');
  if (T.screen === 'lock' && !T.lockApp && !sheetsOpen) {
    if (keypadOpen()) {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') backspace();
      else if (e.key === 'Enter') submit();
      else if (e.key === 'Escape') goBack();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowUp') { e.preventDefault(); proceed(); return; }
  }
  if (e.key === 'Escape') goBack();
});
addEventListener('pointerdown', () => { T.lastInput = Date.now(); }, true);

// ---------- Timers: clock, always-on display, idle sleep, calendar alerts ----------
let lastMinute = -1;
const alerted = new Set();
function tick() {
  const now = new Date();
  tickLock();
  const m = now.getHours() * 60 + now.getMinutes();
  if (m !== lastMinute) {
    lastMinute = m;
    updateStatus();
    tickHome();
    if (T.screen === 'off') renderAOD();
    checkEvents(now);
  }
  if (!S.cur || T.setupActive) return;
  const idle = Date.now() - T.lastInput;
  const f = front();
  if (T.screen === 'lock' && !T.editorOpen && !T.lockApp && f.sys.lockSleep > 0 && idle > f.sys.lockSleep * 1000) screenOff({ sound: false });
  if (T.screen === 'home' && S.cur.sys.screenTimeout > 0 && !T.keepAwake && idle > S.cur.sys.screenTimeout * 1000) screenOff();
}
function checkEvents(now) {
  for (const e of T.events || []) {
    if (e.allDay || alerted.has(e.id)) continue;
    const dt = now.getTime() - e.start;
    if (dt >= 0 && dt < 90000) {
      alerted.add(e.id);
      notify({ app: 'calendar', title: e.title, body: 'Starting now' });
    }
  }
}

// ---------- Boot ----------
async function boot() {
  frame();
  addEventListener('resize', frame);
  initStatusBar();
  initLock();
  initHome();
  initShade();
  initHomeBar();
  const ht = T.closeTransient;
  T.closeTransient = () => { if (ht) ht(); closeShade(); };
  $('#power').addEventListener('click', () => (T.screen === 'off' ? wake() : screenOff()));

  const had = await load();
  if (!had) {
    $('#lock').classList.add('gone');
    $('#off').classList.remove('on', 'instant');
    T.screen = 'home';
    const p = await runSetup({ first: true });
    await addProfile(p);
    S.cur = p;
    applyTheme();
    await Promise.all([loadNotifs(), loadEvents()]);
    renderHome({ keepPage: false });
    renderLock();
    arrive();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    setTimeout(() => notify({ app: 'settings', title: 'Welcome to Twin', body: 'Long-press the lock screen to customise it. Swipe down for controls, swipe up for all apps.' }), 1100);
  } else {
    S.cur = front();
    applyTheme();
    await Promise.all([loadNotifs(), loadEvents()]);
    renderHome({ keepPage: false });
    // Start dark, then "press the power button".
    screenOff({ instant: true, sound: false });
    $('#off').replaceChildren();
    setTimeout(wake, 220);
  }
  if (!storage.persistent) setTimeout(() => toast('This browser is blocking storage, so nothing will be saved after you close Twin.', 5000), 1500);
  document.body.classList.add('ready');
  refreshStatus();
  setInterval(tick, 1000);
}

boot().catch((e) => {
  console.error(e);
  document.body.classList.add('ready');
  const box = document.createElement('pre');
  box.className = 'boot-error';
  box.textContent = 'Twin failed to start:\n' + ((e && e.stack) || e);
  document.body.append(box);
});

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !/[?&]nosw\b/.test(location.search)) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
