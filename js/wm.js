// wm.js: app windows, in-app page navigation, the home-bar gesture, shortcuts.
import { h, $, reflow, gesture, clamp, sfx } from './util.js';
import { S, front } from './store.js';
import { T, emit, pushBack, dropBack, refreshStatus, closeAllOverlays, toast } from './core.js';
import { ICON } from './icons.js';

const loaders = {
  settings: () => import('./apps/settings.js'),
  notes: () => import('./apps/notes.js'),
  calculator: () => import('./apps/calculator.js'),
  clock: () => import('./apps/clock.js'),
  photos: () => import('./apps/photos.js'),
  camera: () => import('./apps/camera.js'),
  calendar: () => import('./apps/calendar.js'),
};
const DARK_APPS = { camera: true, calculator: true };

let cur = null;
export const currentApp = () => cur && cur.id;

export async function openApp(id, fromEl = null, opts = {}) {
  if (!id) return;
  if (id.startsWith('sc:')) { launchShortcut(id); return; }
  if (!loaders[id]) return;
  const locked = !!opts.locked;
  if (!locked && T.screen !== 'home') return;
  if (cur) {
    if (cur.id === id && !locked && !opts.args) return;
    closeApp({ instant: true });
  }
  const host = locked ? $('#lockapp') : $('#apps');
  const win = h('div.win', { 'data-app': id });
  if (fromEl) {
    const scr = $('#screen').getBoundingClientRect(), r = fromEl.getBoundingClientRect();
    win.style.transformOrigin = `${r.left + r.width / 2 - scr.left}px ${r.top + r.height / 2 - scr.top}px`;
  }
  host.append(win);
  host.classList.add('active');
  reflow(win);
  win.classList.add('in');
  const me = { id, win, locked, api: null };
  me.close = (fromBack) => closeApp({ fromBack: fromBack === true });
  me.close.lockSafe = locked;
  cur = me;
  T.appOpen = locked ? null : id;
  T.lockApp = locked ? id : null;
  T.appDark = !!DARK_APPS[id];
  refreshStatus();
  pushBack(me.close);
  emit('app', id);
  try {
    const mod = await loaders[id]();
    if (cur !== me) return;
    me.api = (await mod.open(makeCtx(me, opts))) || {};
  } catch (e) {
    console.error(e);
    win.append(h('div.app-error', h('b', 'This app failed to open'), h('pre', String((e && e.message) || e))));
  }
}

export function closeApp({ instant = false, fromBack = false } = {}) {
  const me = cur;
  if (!me) return;
  cur = null;
  closeAllOverlays();
  if (!fromBack) dropBack(me.close);
  try { if (me.api && me.api.onClose) me.api.onClose(); } catch (e) { console.error(e); }
  T.appOpen = null;
  T.lockApp = null;
  T.appDark = false;
  refreshStatus();
  emit('app', null);
  const win = me.win;
  const tidy = () => { for (const host of [$('#apps'), $('#lockapp')]) host.classList.toggle('active', host.children.length > 0); };
  if (instant) { win.remove(); tidy(); return; }
  win.classList.remove('in');
  win.classList.add('out');
  setTimeout(() => { win.remove(); tidy(); }, 330);
}

function makeCtx(me, opts) {
  const owner = me.locked ? front() : S.cur;
  return {
    win: me.win,
    profile: owner,
    owner: owner.id,
    locked: me.locked,
    args: opts.args || null,
    close: () => me.close(),
    setDark(b) { T.appDark = b; refreshStatus(); },
    nav: makeNav(me),
  };
}

// iOS-style navigation inside an app: pages slide in from the right.
function makeNav(me) {
  const pages = [];
  function push({ title = '', large = true, back = null, right = null, cls = '' } = {}, build) {
    const prev = pages[pages.length - 1];
    const titleEl = h('div.nb-title', title);
    const bigTitle = large ? h('h1.big-title', title) : null;
    const backBtn = prev ? h('button.nb-back', { onclick: () => pg.pop() }, h('span.gi', { html: ICON.back }), h('span', back || prev.title || 'Back')) : h('span.nb-spacer');
    const rightBox = h('div.nb-right', right || null);
    const bar = h('div.navbar' + (large ? '' : '.compact'), backBtn, titleEl, rightBox);
    const body = h('div.page-body', bigTitle);
    const el = h('div.page' + (cls ? '.' + cls : ''), bar, body);
    const pg = {
      el, body, bar, title,
      setTitle(t) { pg.title = t; titleEl.textContent = t; if (bigTitle) bigTitle.textContent = t; },
      setRight(...nodes) { rightBox.replaceChildren(...nodes.filter(Boolean)); },
      pop: (fromBack) => {
        if (pages[pages.length - 1] !== pg || pages.length < 2) return;
        if (fromBack !== true) dropBack(pg.pop);
        pages.pop();
        el.classList.remove('in');
        const below = pages[pages.length - 1];
        below.el.classList.remove('behind');
        if (below.onShow) below.onShow();
        setTimeout(() => el.remove(), 330);
      },
      onShow: null,
    };
    pg.pop.lockSafe = me.locked;
    if (large) body.addEventListener('scroll', () => bar.classList.toggle('scrolled', body.scrollTop > 34), { passive: true });
    else bar.classList.add('scrolled');
    build(body, pg);
    me.win.append(el);
    if (prev) {
      reflow(el);
      el.classList.add('in');
      prev.el.classList.add('behind');
      pushBack(pg.pop);
    } else el.classList.add('in', 'root');
    pages.push(pg);
    return pg;
  }
  return { push, top: () => pages[pages.length - 1], depth: () => pages.length };
}

// ---------- Home bar: swipe up to go home, or to unlock ----------
export function initHomeBar() {
  const bar = $('#homebar');
  gesture(bar, {
    slop: 4,
    onStart: () => { if (cur) cur.win.classList.add('dragging'); },
    onMove: (s) => {
      if (!cur) return;
      const dy = Math.min(0, s.dy);
      const k = clamp(1 + dy / 800, 0.55, 1);
      cur.win.style.transform = `translateY(${dy * 0.45}px) scale(${k})`;
      cur.win.style.borderRadius = `${clamp(-dy / 3, 0, 40)}px`;
    },
    onEnd: (s) => {
      if (cur) {
        const w = cur.win;
        w.classList.remove('dragging');
        w.style.borderRadius = '';
        if (s.dy < -60 || s.vy < -0.4) { w.style.transform = ''; closeApp(); }
        else w.style.transform = '';
        return;
      }
      if (s.dy < -40) goHome();
    },
    onTap: () => goHome(),
  });
}
export function goHome() {
  if (T.screen === 'lock') { if (T.lockApp) closeApp(); else if (T.proceed) T.proceed(); return; }
  if (T.screen !== 'home') return;
  if (cur) { closeApp(); return; }
  if (T.homeTidy) T.homeTidy();
}

// ---------- Shortcuts to real websites / apps ----------
function launchShortcut(id) {
  const sc = S.cur.shortcuts.find((s) => 'sc:' + s.id === id);
  if (!sc) return;
  sfx.tap();
  if (!S.cur.sys.lockOnShortcut) T.grace = true;
  const url = sc.url;
  if (/^https?:\/\//i.test(url)) {
    const w = window.open(url, '_blank');
    if (w) { try { w.opener = null; } catch { /* cross-origin */ } }
    else if (!document.hidden) { T.grace = false; toast('The browser blocked the new tab'); }
  } else {
    location.href = url;
  }
  setTimeout(() => { if (!document.hidden) T.grace = false; }, 2500);
}
