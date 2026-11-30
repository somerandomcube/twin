// shade.js: pull-down control centre + notification list.
import { h, $, reflow, gesture, clamp, hm, sfx } from './util.js';
import { S, visible, save } from './store.js';
import { T, on, pushBack, dropBack, overlay, applyTheme, notifCard, clearNotifs, toggleTorch, isDark } from './core.js';
import { avatarEl, ICON } from './icons.js';

let shade, panel, scrim, open = false;
let timeEl, dateEl, tilesEl, listEl, bright, acctBtn;

export function initShade() {
  shade = $('#shade');
  scrim = h('div.sh-scrim', { onclick: () => closeShade() });
  timeEl = h('div.sh-time');
  dateEl = h('div.sh-date');
  acctBtn = h('button.sh-acct', { 'aria-label': 'Accounts', onclick: accounts });
  tilesEl = h('div.tiles');
  bright = h('input.bright', { type: 'range', min: '0.25', max: '1', step: '0.01' });
  bright.addEventListener('input', () => { S.cur.sys.brightness = +bright.value; applyTheme(); });
  bright.addEventListener('change', () => save());
  listEl = h('div.sh-list');
  panel = h('div.sh-panel',
    h('div.sh-head', h('div', timeEl, dateEl), h('div.sh-head-r', acctBtn,
      h('button.sh-gear', { 'aria-label': 'Settings', html: ICON.gear, onclick: () => { closeShade(); setTimeout(() => T.openApp('settings'), 200); } }))),
    h('div.bright-wrap', h('span.gi', { html: ICON.sun }), bright),
    tilesEl,
    listEl,
    h('div.sh-grab'));
  shade.append(scrim, panel);
  gesture(panel, {
    filter: (e) => !e.target.closest('input, .n-card'),
    onStart: (s) => s.dy < 0 && Math.abs(s.dy) > Math.abs(s.dx) && panel.scrollTop <= 0,
    onMove: (s) => { shade.classList.add('dragging'); panel.style.transform = `translateY(${Math.min(0, s.dy)}px)`; },
    onEnd: (s) => { shade.classList.remove('dragging'); panel.style.transform = ''; if (s.dy < -60 || s.vy < -0.4) closeShade(); },
  });
  on('notifs', () => { if (open) renderList(); });
  on('torch', () => { if (open) renderTiles(); });
  T.shadeDragStart = dragStart;
  T.shadeDrag = dragTo;
  T.shadeDragEnd = dragEnd;
  T.openShade = openShade;
}

function render() {
  const d = new Date();
  timeEl.textContent = hm(d, S.cur.lock.h24);
  dateEl.textContent = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  acctBtn.replaceChildren(avatarEl(S.cur, 32));
  bright.value = String(S.cur.sys.brightness);
  renderTiles();
  renderList();
}

function renderTiles() {
  const sys = S.cur.sys;
  const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone;
  const tiles = [
    { label: 'Flashlight', on: T.torchOn, ic: 'torch', fn: () => toggleTorch() },
    { label: 'Dark mode', on: isDark(), ic: 'moon', fn: () => { S.cur.theme.mode = isDark() ? 'light' : 'dark'; save(); applyTheme(); } },
    { label: 'Do not disturb', on: sys.dnd, ic: 'dnd', fn: () => { sys.dnd = !sys.dnd; save(); } },
    { label: sys.sounds ? 'Sounds' : 'Silent', on: sys.sounds, ic: sys.sounds ? 'sound' : 'mute', fn: () => { sys.sounds = !sys.sounds; save(); applyTheme(); } },
    !standalone && document.fullscreenEnabled ? { label: 'Full screen', on: !!document.fullscreenElement, ic: 'expand', fn: () => {
      if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
      setTimeout(renderTiles, 300);
    } } : null,
    { label: 'Lock', on: false, ic: 'lock', fn: () => { closeShade(); setTimeout(() => T.screenOff(), 150); } },
  ].filter(Boolean);
  tilesEl.replaceChildren(...tiles.map((t) => h('button.tile' + (t.on ? '.on' : ''), { onclick: () => { sfx.tap(); t.fn(); renderTiles(); } },
    h('span.tile-ic', { html: ICON[t.ic] }), h('span.tile-txt', h('b', t.label), h('small', t.on ? 'On' : 'Off')))));
}

function renderList() {
  const n = T.notifs;
  listEl.replaceChildren();
  if (!n.length) { listEl.append(h('div.sh-empty', 'No notifications')); return; }
  listEl.append(h('div.sh-list-head', h('b', 'Notifications'), h('button.link', { onclick: () => clearNotifs() }, 'Clear all')));
  for (const x of n.slice(0, 30)) listEl.append(notifCard(x, { onOpen: () => { closeShade(); setTimeout(() => T.openApp(x.app), 200); } }));
}

function accounts() {
  const list = visible().filter((p) => p !== S.cur);
  overlay((box, close) => {
    box.append(h('div.grab'), h('div.sheet-title', 'Switch account'),
      h('div.list',
        h('div.row.acct.current', avatarEl(S.cur, 36), h('span.row-label', S.cur.name || 'You', h('small', 'Signed in')), h('span.row-check', { html: ICON.ok })),
        list.map((p) => h('button.row.acct', { onclick: () => { close(); closeShade(); setTimeout(() => T.switchUser(p.id), 200); } }, avatarEl(p, 36), h('span.row-label', p.name || 'Unnamed'))),
        h('button.row.acct', { onclick: () => { close(); closeShade(); setTimeout(() => T.addAccount(), 200); } },
          h('span.avatar.add', { html: ICON.plus }), h('span.row-label', 'Add account'))));
  });
}

// ---------- Open / close / drag ----------
function dragStart() {
  render();
  shade.classList.add('active', 'dragging');
  panel.style.transform = 'translateY(-100%)';
  scrim.style.opacity = '0';
}
function dragTo(dy) {
  const H = panel.offsetHeight || 500;
  panel.style.transform = `translateY(${clamp(dy - H, -H, 0)}px)`;
  scrim.style.opacity = String(clamp(dy / H, 0, 1));
}
function dragEnd(dy, cancelled) {
  shade.classList.remove('dragging');
  panel.style.transform = '';
  scrim.style.opacity = '';
  if (!cancelled && dy > 60) openShade(true);
  else hide();
}
export function openShade(fromDrag = false) {
  if (!fromDrag) render();
  shade.classList.add('active');
  reflow(panel);
  shade.classList.add('open');
  if (!open) { open = true; pushBack(closeFn); }
}
const closeFn = (fromBack) => {
  if (!open) return;
  open = false;
  if (fromBack !== true) dropBack(closeFn);
  hide();
};
export const closeShade = () => closeFn();
function hide() {
  shade.classList.remove('open');
  setTimeout(() => { if (!open && !shade.classList.contains('dragging')) shade.classList.remove('active'); }, 320);
}
export const shadeOpen = () => open;
