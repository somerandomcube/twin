// home.js: home screen pages, dock, glance widget, jiggle/edit mode, app drawer, shortcuts.
import { h, $, $$, reflow, gesture, buzz, sfx, hm, uid, clamp } from './util.js';
import { S, save } from './store.js';
import { T, on, emit, pushBack, dropBack, overlay, confirmBox, actionSheet, toast, refreshStatus } from './core.js';
import { appInfo, iconTile, allAppIds, BUILTIN, refreshLive, ICON } from './icons.js';
import { paintWall, wallIsLight } from './wallpapers.js';
import { openApp } from './wm.js';

let home, pagesEl, dotsEl, dockEl, drawer = null;
let editing = false, lastEmptyTap = 0, st = null, drag = null;
const ROWS = 6;

export function initHome() {
  home = $('#home');
  pagesEl = h('div.pages');
  dotsEl = h('div.dots');
  dockEl = h('div.dock', h('div.dock-in'));
  const editBar = h('div.edit-bar',
    h('button.pill', { onclick: () => addShortcut() }, h('span.gi', { html: ICON.plus }), 'Shortcut'),
    h('button.pill.done', { onclick: () => exitEdit() }, 'Done'));
  home.append(editBar, pagesEl, dotsEl, dockEl);
  pagesEl.addEventListener('scroll', updateDots, { passive: true });
  wirePointer();
  on('battery', updateGlance);
  on('events', updateGlance);
  T.homeTidy = () => {
    if (drawer) { closeDrawer(); return; }
    if (editing) { exitEdit(); return; }
    scrollToPage(0);
  };
  T.closeTransient = () => { if (drawer) closeDrawer(); if (editing) exitEdit(); if (drag) cancelDrag(); };
}

export function homeWallpaper(p = S.cur) {
  return p.home.same || !p.home.wallpaper ? p.lock.wallpaper : p.home.wallpaper;
}

export function renderHome({ keepPage = true } = {}) {
  const p = S.cur;
  const page = keepPage ? curPage() : 0;
  const wp = homeWallpaper(p);
  paintWall($('#home-wall'), wp, { dim: p.home.dim, blur: p.home.blur });
  T.homeLight = wallIsLight(wp) && p.home.dim < 0.3;
  home.style.setProperty('--cols', String(p.home.cols));
  home.classList.toggle('nolabels', !p.home.labels);
  sanitize(p);
  pagesEl.replaceChildren();
  p.layout.pages.forEach((ids, i) => {
    pagesEl.append(h('div.hpage', i === 0 && p.home.glance ? glance() : null, h('div.grid', ids.map(iconEl))));
  });
  dockEl.firstChild.replaceChildren(...p.layout.dock.map(iconEl).filter(Boolean));
  updateGlance();
  scrollToPage(Math.min(page, p.layout.pages.length - 1), true);
  updateDots();
  refreshStatus();
}

function sanitize(p) {
  const ok = new Set(allAppIds(p));
  const seen = new Set();
  const clean = (ids) => ids.filter((id) => ok.has(id) && !seen.has(id) && seen.add(id));
  p.layout.dock = clean(p.layout.dock).slice(0, p.home.cols);
  p.layout.pages = p.layout.pages.map(clean);
  if (!p.layout.pages.length) p.layout.pages = [[]];
}

function iconEl(id) {
  const a = appInfo(id);
  if (!a) return null;
  return h('div.app', { 'data-id': id }, iconTile(id), h('span.lbl', a.name), h('span.rm', '−'));
}

// ---------- Glance widget ----------
function glance() {
  return h('div.glance', h('div.gl-date'), h('div.gl-sub'));
}
export function updateGlance() {
  const g = home && home.querySelector('.glance');
  if (!g) return;
  const d = new Date();
  g.firstChild.textContent = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const parts = [];
  const next = nextEvent();
  if (next) parts.push(`${next.allDay ? 'Today' : hm(new Date(next.start), S.cur.lock.h24)} · ${next.title}`);
  if (T.battery) parts.push(`${T.battery.charging ? 'Charging ' : 'Battery '}${Math.round(T.battery.level * 100)}%`);
  if (!next) parts.unshift('No events today');
  g.lastChild.textContent = parts.join('   ');
}
function nextEvent() {
  const now = Date.now(), end = new Date(); end.setHours(23, 59, 59, 999);
  return (T.events || []).filter((e) => (e.allDay ? sameDay(new Date(e.start), new Date()) : e.start >= now - 600000) && e.start <= end.getTime())
    .sort((a, b) => a.start - b.start)[0] || null;
}
const sameDay = (a, b) => a.toDateString() === b.toDateString();
export function tickHome() { refreshLive(home); updateGlance(); }

// ---------- Pages ----------
function curPage() {
  if (!pagesEl || !pagesEl.clientWidth) return 0;
  return Math.round(pagesEl.scrollLeft / pagesEl.clientWidth);
}
function scrollToPage(i, instant = false) {
  if (!pagesEl) return;
  pagesEl.scrollTo({ left: i * pagesEl.clientWidth, behavior: instant ? 'auto' : 'smooth' });
  setTimeout(updateDots, instant ? 0 : 350);
}
function updateDots() {
  const n = pagesEl.children.length, c = curPage();
  dotsEl.hidden = n < 2;
  dotsEl.replaceChildren(...Array.from({ length: n }, (_, i) => h('i' + (i === c ? '.on' : ''))));
}

// ---------- Pointer handling: tap, long-press, drag, vertical swipes ----------
function wirePointer() {
  home.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || T.screen !== 'home' || st || drawer) return;
    if (e.target.closest('.edit-bar')) return;
    const app = e.target.closest('.app');
    st = { id: e.pointerId, x0: e.clientX, y0: e.clientY, app, mode: null, armed: false, longFired: false,
      scroll0: pagesEl.scrollLeft, type: e.pointerType, rm: !!e.target.closest('.rm') };
    const mine = st;
    st.timer = setTimeout(() => onLong(mine), 520);
  });
  home.addEventListener('touchmove', (e) => {
    if (st && (st.armed || editing || (st.mode && st.mode !== 'native'))) e.preventDefault();
  }, { passive: false });
  home.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x0, dy = e.clientY - st.y0;
    if (st.mode === 'drag') { dragMove(e); return; }
    if (st.mode === 'shade') { T.shadeDrag(dy); return; }
    if (st.mode === 'hscroll') { pagesEl.scrollLeft = st.scroll0 - dx; return; }
    if (st.mode) return;
    if (Math.hypot(dx, dy) < 8) return;
    clearTimeout(st.timer);
    if ((st.armed || editing) && st.app && !st.rm) { st.mode = 'drag'; dragStart(e); return; }
    if (Math.abs(dy) > Math.abs(dx)) {
      st.mode = dy > 0 ? 'shade' : 'drawer';
      if (st.mode === 'shade') { if (editing) exitEdit(); T.shadeDragStart(); }
    } else if (st.type === 'mouse' || editing) { st.mode = 'hscroll'; pagesEl.classList.add('manual'); }
    else st.mode = 'native';
  });
  const end = (e) => {
    if (!st || e.pointerId !== st.id) return;
    const s = st;
    st = null;
    clearTimeout(s.timer);
    const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
    if (s.mode === 'drag') { dragEnd(); return; }
    if (s.mode === 'shade') { T.shadeDragEnd(dy, e.type === 'pointercancel'); return; }
    if (s.mode === 'drawer') { if (dy < -50 && e.type !== 'pointercancel') openDrawer(); return; }
    if (s.mode === 'hscroll') { pagesEl.classList.remove('manual'); snap(dx); return; }
    if (s.mode || s.longFired || e.type === 'pointercancel') return;
    if (editing) {
      if (s.rm && s.app) removeIcon(s.app);
      else if (!s.app) exitEdit();
      return;
    }
    if (s.app) { sfx.tap(); openApp(s.app.dataset.id, s.app.querySelector('.ico')); return; }
    const now = Date.now();
    if (now - lastEmptyTap < 340) { lastEmptyTap = 0; T.screenOff(); } else lastEmptyTap = now;
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
}
function snap(dx) {
  const w = pagesEl.clientWidth || 1;
  let i = Math.round(pagesEl.scrollLeft / w);
  if (Math.abs(dx) > w * 0.15) i = Math.round((pagesEl.scrollLeft + (dx < 0 ? w * 0.35 : -w * 0.35)) / w);
  scrollToPage(clamp(i, 0, pagesEl.children.length - 1));
}
function onLong(s) {
  if (st !== s || s.mode) return;
  s.longFired = true;
  s.armed = true;
  buzz(25);
  if (!editing) enterEdit();
}

// ---------- Edit (jiggle) mode ----------
function enterEdit() {
  editing = true;
  home.classList.add('editing');
  pushBack(editBack);
}
const editBack = (fromBack) => {
  if (!editing) return;
  editing = false;
  if (fromBack !== true) dropBack(editBack);
  home.classList.remove('editing');
  persist();
  renderHome();
};
export const exitEdit = () => editBack();

function persist() {
  const p = S.cur;
  const pages = $$('.hpage', pagesEl).map((pg) => $$('.app', pg).map((a) => a.dataset.id))
    .filter((ids, i) => i === 0 || ids.length);
  p.layout = { pages: pages.length ? pages : [[]], dock: $$('.app', dockEl).map((a) => a.dataset.id) };
  save(p);
}

function cap(cont) {
  return cont.classList.contains('dock-in') ? S.cur.home.cols : S.cur.home.cols * ROWS;
}
function dragStart(e) {
  const app = st.app;
  const r = app.getBoundingClientRect(), scr = $('#screen').getBoundingClientRect();
  const ghost = app.cloneNode(true);
  ghost.classList.add('ghost');
  ghost.style.width = r.width + 'px';
  ghost.style.left = r.left - scr.left + 'px';
  ghost.style.top = r.top - scr.top + 'px';
  $('#screen').append(ghost);
  app.classList.add('placeholder');
  drag = { app, ghost, offX: e.clientX - r.left, offY: e.clientY - r.top, scr, edgeT: 0, edgeDir: 0 };
  buzz(10);
}
function dragMove(e) {
  const d = drag;
  if (!d) return;
  d.ghost.style.left = e.clientX - d.scr.left - d.offX + 'px';
  d.ghost.style.top = e.clientY - d.scr.top - d.offY + 'px';
  const x = e.clientX - d.scr.left;
  const dir = x < 26 ? -1 : x > d.scr.width - 26 ? 1 : 0;
  if (dir !== d.edgeDir) {
    d.edgeDir = dir;
    clearTimeout(d.edgeT);
    if (dir) d.edgeT = setTimeout(() => flipPage(dir), 600);
  }
  const under = document.elementFromPoint(e.clientX, e.clientY);
  if (!under) return;
  let cont = under.closest('.grid, .dock-in');
  if (!cont) { const pg = under.closest('.hpage'); if (pg) cont = pg.querySelector('.grid'); }
  if (!cont) return;
  const target = under.closest('.app');
  if (cont !== d.app.parentElement && cont.children.length >= cap(cont)) return;
  if (target && target !== d.app && cont.contains(target)) {
    const tr = target.getBoundingClientRect();
    const before = e.clientX < tr.left + tr.width / 2;
    if (before && d.app.nextElementSibling !== target) cont.insertBefore(d.app, target);
    else if (!before && target.nextElementSibling !== d.app) cont.insertBefore(d.app, target.nextElementSibling);
  } else if (!target) {
    const last = cont.lastElementChild;
    if (cont !== d.app.parentElement) cont.append(d.app);
    else if (last && last !== d.app) {
      const lr = last.getBoundingClientRect();
      if (e.clientY > lr.bottom || (e.clientY > lr.top && e.clientX > lr.right)) cont.append(d.app);
    }
  }
}
function flipPage(dir) {
  if (!drag) return;
  const n = pagesEl.children.length;
  const i = curPage() + dir;
  if (i < 0) return;
  if (i >= n) {
    const onlyIcon = drag.app.parentElement.children.length <= 1 && drag.app.parentElement.classList.contains('grid');
    if (onlyIcon) return;
    pagesEl.append(h('div.hpage', h('div.grid')));
    updateDots();
  }
  scrollToPage(i);
  drag.edgeT = setTimeout(() => flipPage(dir), 1000);
}
function dragEnd() {
  const d = drag;
  if (!d) return;
  drag = null;
  clearTimeout(d.edgeT);
  const r = d.app.getBoundingClientRect();
  d.ghost.classList.add('drop');
  d.ghost.style.left = r.left - d.scr.left + 'px';
  d.ghost.style.top = r.top - d.scr.top + 'px';
  setTimeout(() => {
    d.ghost.remove();
    d.app.classList.remove('placeholder');
    persist();
    renderHome();
    if (!editing) return;
    home.classList.add('editing');
  }, 200);
}
function cancelDrag() {
  if (!drag) return;
  drag.ghost.remove();
  drag.app.classList.remove('placeholder');
  clearTimeout(drag.edgeT);
  drag = null;
}
async function removeIcon(app) {
  const id = app.dataset.id;
  const a = appInfo(id);
  if (a && a.shortcut) {
    const ok = await confirmBox(`Delete “${a.name}”?`, 'The shortcut will be removed from this account.', { ok: 'Delete', danger: true });
    if (!ok) return;
    S.cur.shortcuts = S.cur.shortcuts.filter((s) => s.id !== a.shortcut.id);
  } else toast('Removed from Home Screen. It’s still in the app drawer (swipe up).');
  app.remove();
  persist();
  renderHome();
}

export function addToHome(id) {
  const p = S.cur;
  if (p.layout.dock.includes(id) || p.layout.pages.some((pg) => pg.includes(id))) { toast('Already on the Home Screen'); return; }
  let page = p.layout.pages.find((pg) => pg.length < p.home.cols * ROWS);
  if (!page) { page = []; p.layout.pages.push(page); }
  page.push(id);
  save(p);
  renderHome();
}

// ---------- App drawer (swipe up on the home screen) ----------
export function openDrawer() {
  if (drawer) return;
  const search = h('input.dr-search', { type: 'search', placeholder: 'Search apps', autocomplete: 'off' });
  const grid = h('div.dr-grid');
  const fill = () => {
    const q = search.value.trim().toLowerCase();
    const ids = allAppIds().filter((id) => { const a = appInfo(id); return a && a.name.toLowerCase().includes(q); })
      .sort((x, y) => appInfo(x).name.localeCompare(appInfo(y).name));
    grid.replaceChildren(...ids.map(drawerIcon));
    if (!ids.length) grid.append(h('div.dr-empty', 'No apps found'));
  };
  search.addEventListener('input', fill);
  const panel = h('div.drawer', h('div.dr-grab'), h('div.dr-search-wrap', h('span.gi', { html: ICON.search }), search), grid);
  drawer = { panel };
  fill();
  home.append(panel);
  reflow(panel);
  panel.classList.add('in');
  pushBack(closeDrawerFn);
  gesture(panel, {
    filter: (e) => !e.target.closest('input'),
    onStart: (s) => s.dy > 0 && Math.abs(s.dy) > Math.abs(s.dx) && grid.scrollTop <= 0,
    onMove: (s) => { panel.style.transform = `translateY(${Math.max(0, s.dy)}px)`; },
    onEnd: (s) => { panel.style.transform = ''; if (s.dy > 90 || s.vy > 0.5) closeDrawer(); },
  });
}
const closeDrawerFn = (fromBack) => {
  if (!drawer) return;
  const { panel } = drawer;
  drawer = null;
  if (fromBack !== true) dropBack(closeDrawerFn);
  panel.classList.remove('in');
  setTimeout(() => panel.remove(), 300);
};
const closeDrawer = () => closeDrawerFn();

function drawerIcon(id) {
  const a = appInfo(id);
  const el = h('div.app', { 'data-id': id }, iconTile(id), h('span.lbl', a.name));
  gesture(el, {
    onTap: () => { closeDrawer(); setTimeout(() => openApp(id, null), 120); },
    onLong: async () => {
      buzz(20);
      const items = [{ label: 'Add to Home Screen', value: 'add' }];
      if (a.shortcut) items.push({ label: 'Edit shortcut', value: 'edit' }, { label: 'Delete shortcut', value: 'del', danger: true });
      const v = await actionSheet(a.name, items);
      if (v === 'add') { addToHome(id); toast('Added to Home Screen'); }
      if (v === 'edit') addShortcut(a.shortcut);
      if (v === 'del' && await confirmBox(`Delete “${a.name}”?`, '', { ok: 'Delete', danger: true })) {
        S.cur.shortcuts = S.cur.shortcuts.filter((s) => s.id !== a.shortcut.id);
        save(); renderHome(); closeDrawer();
      }
    },
  });
  return el;
}

// ---------- Shortcuts ----------
const SC_COLORS = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#0a84ff', '#5e5ce6', '#af52de', '#ff2d55', '#1c1c1e', '#8e8e93', '#a2845e'];
const SC_PRESETS = [
  { name: 'YouTube', url: 'https://m.youtube.com', color: '#ff3b30' },
  { name: 'WhatsApp', url: 'https://web.whatsapp.com', color: '#34c759' },
  { name: 'Maps', url: 'https://maps.google.com', color: '#0a84ff' },
  { name: 'Gmail', url: 'https://mail.google.com', color: '#ff9500' },
  { name: 'Spotify', url: 'https://open.spotify.com', color: '#1c1c1e' },
  { name: 'Wikipedia', url: 'https://en.m.wikipedia.org', color: '#8e8e93' },
];

export function addShortcut(existing = null) {
  const sc = existing ? { ...existing } : { id: uid(), name: '', url: '', emoji: '', color: SC_COLORS[5] };
  overlay((box, close) => {
    const prev = h('div.sc-prev');
    const name = h('input.field', { placeholder: 'Name', value: sc.name, maxlength: 24 });
    const url = h('input.field', { placeholder: 'https://example.com or app link', value: sc.url, type: 'url', autocapitalize: 'off' });
    const emoji = h('input.field.short', { placeholder: 'Emoji (optional)', value: sc.emoji, maxlength: 4 });
    const sw = h('div.swatches');
    const draw = () => {
      sc.name = name.value.trim(); sc.url = url.value.trim(); sc.emoji = emoji.value.trim();
      const ch = sc.emoji || (sc.name || '?').charAt(0).toUpperCase();
      prev.replaceChildren(h('div.ico', { style: { background: sc.color } }, h('span.sc-ch', ch)), h('span', sc.name || 'Shortcut'));
      sw.replaceChildren(...SC_COLORS.map((c) => h('button.sw' + (c === sc.color ? '.on' : ''), { style: { background: c }, onclick: () => { sc.color = c; draw(); } })));
    };
    [name, url, emoji].forEach((i) => i.addEventListener('input', draw));
    const presets = existing ? null : h('div.chips', SC_PRESETS.map((p) => h('button.chip', { onclick: () => { name.value = p.name; url.value = p.url; sc.color = p.color; draw(); } }, p.name)));
    const saveBtn = h('button.btn.primary', { onclick: () => {
      draw();
      if (!sc.name) { toast('Give the shortcut a name'); return; }
      if (!sc.url) { toast('Add a link'); return; }
      if (!/^[a-z][a-z0-9+.-]*:/i.test(sc.url)) sc.url = 'https://' + sc.url;
      const p = S.cur;
      if (existing) p.shortcuts = p.shortcuts.map((s) => (s.id === sc.id ? sc : s));
      else {
        p.shortcuts.push(sc);
        let page = p.layout.pages.find((pg) => pg.length < p.home.cols * ROWS);
        if (!page) { page = []; p.layout.pages.push(page); }
        page.push('sc:' + sc.id);
      }
      save(p);
      renderHome();
      close();
      emit('shortcuts');
      toast(existing ? 'Shortcut saved' : 'Shortcut added to Home Screen');
    } }, existing ? 'Save' : 'Add to Home Screen');
    box.append(h('div.grab'), h('div.sheet-title', existing ? 'Edit shortcut' : 'New shortcut'),
      h('div.sheet-body', prev, presets, name, url, emoji, h('div.label', 'Colour'), sw,
        h('p.hint', 'Shortcuts open the real website or app outside Twin. App links like whatsapp:// or spotify: open the installed app.'),
        saveBtn));
    draw();
  });
}
