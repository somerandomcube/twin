// icons.js: app registry, app icons (inline SVG), avatars and small UI glyphs.
import { h } from './util.js';
import { S } from './store.js';

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function clockGlyph(d = new Date()) {
  const ha = ((d.getHours() % 12) + d.getMinutes() / 60) * 30, ma = d.getMinutes() * 6;
  let ticks = '';
  for (let i = 0; i < 12; i++) ticks += `<line x1='30' y1='9' x2='30' y2='${i % 3 ? 11 : 12.5}' stroke='#1c1c1e' stroke-width='${i % 3 ? 1 : 1.8}' transform='rotate(${i * 30} 30 30)'/>`;
  return `<svg viewBox='0 0 60 60'><circle cx='30' cy='30' r='24' fill='#fff'/>${ticks}
    <line x1='30' y1='31' x2='30' y2='18' stroke='#000' stroke-width='3.2' stroke-linecap='round' transform='rotate(${ha} 30 30)'/>
    <line x1='30' y1='31' x2='30' y2='11.5' stroke='#000' stroke-width='2.2' stroke-linecap='round' transform='rotate(${ma} 30 30)'/>
    <line x1='30' y1='34' x2='30' y2='10' stroke='#ff9500' stroke-width='1' transform='rotate(${ma + 140} 30 30)'/>
    <circle cx='30' cy='30' r='2' fill='#ff9500'/></svg>`;
}
function calGlyph(d = new Date()) {
  const wd = d.toLocaleDateString(undefined, { weekday: 'short' }).replace('.', '').toUpperCase();
  return `<svg viewBox='0 0 60 60'><text x='30' y='17.5' text-anchor='middle' font-size='9.5' font-weight='600' fill='#ff3b30' font-family="${FONT}">${wd}</text>
    <text x='30' y='48' text-anchor='middle' font-size='31' font-weight='300' fill='#1c1c1e' font-family="${FONT}">${d.getDate()}</text></svg>`;
}
const GEAR = `<svg viewBox='0 0 60 60'><g fill='none' stroke='#f2f2f7'>
  <circle cx='30' cy='30' r='17.5' stroke-width='7' stroke-dasharray='5.5 5.5'/><circle cx='30' cy='30' r='13' stroke-width='6'/></g>
  <circle cx='30' cy='30' r='5' fill='none' stroke='#f2f2f7' stroke-width='2.5'/></svg>`;
const NOTES = `<svg viewBox='0 0 60 60'><rect width='60' height='17' fill='#ffcc00'/>
  <line x1='0' y1='18' x2='60' y2='18' stroke='#c9c9c9' stroke-dasharray='1.6 2.2'/>
  <g stroke='#d6d6d6' stroke-width='1.3'><line x1='8' y1='28' x2='52' y2='28'/><line x1='8' y1='36' x2='52' y2='36'/><line x1='8' y1='44' x2='52' y2='44'/><line x1='8' y1='52' x2='40' y2='52'/></g></svg>`;
const CALC = (() => {
  let s = `<svg viewBox='0 0 60 60'>`;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const fill = c === 2 ? '#ff9f0a' : r === 0 ? '#a5a5a5' : '#5a5a5e';
    s += `<circle cx='${16 + c * 14}' cy='${17 + r * 13}' r='5.4' fill='${fill}'/>`;
  }
  return s + `</svg>`;
})();
const PHOTOS = (() => {
  const cols = ['#ff9f0a', '#ffd60a', '#30d158', '#34c7be', '#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f'];
  let s = `<svg viewBox='0 0 60 60'><g style='mix-blend-mode:multiply'>`;
  cols.forEach((c, i) => { s += `<ellipse cx='30' cy='18' rx='6.6' ry='11.5' fill='${c}' opacity='.82' transform='rotate(${i * 45} 30 30)'/>`; });
  return s + `</g></svg>`;
})();
const CAMERA = `<svg viewBox='0 0 60 60'><rect x='9' y='19' width='42' height='27' rx='6' fill='#2c2c2e'/><rect x='22' y='14.5' width='16' height='7' rx='2.2' fill='#2c2c2e'/>
  <circle cx='30' cy='32.5' r='9.6' fill='#8e8e93'/><circle cx='30' cy='32.5' r='7' fill='#1c1c1e'/><circle cx='27.4' cy='30' r='2' fill='#fff' opacity='.55'/><circle cx='44.5' cy='24' r='1.7' fill='#ffd60a'/></svg>`;

export const APPS = {
  settings: { name: 'Settings', bg: 'linear-gradient(160deg,#a1a1a8,#5d5d63)', glyph: () => GEAR },
  notes: { name: 'Notes', bg: 'linear-gradient(180deg,#ffffff,#f1f1f1)', glyph: () => NOTES },
  calculator: { name: 'Calculator', bg: 'linear-gradient(160deg,#3a3a3c,#0e0e0f)', glyph: () => CALC },
  clock: { name: 'Clock', bg: '#0c0c0c', glyph: clockGlyph, live: true },
  photos: { name: 'Photos', bg: '#ffffff', glyph: () => PHOTOS },
  camera: { name: 'Camera', bg: 'linear-gradient(160deg,#e5e5ea,#8e8e93)', glyph: () => CAMERA },
  calendar: { name: 'Calendar', bg: '#ffffff', glyph: calGlyph, live: true },
};
export const BUILTIN = Object.keys(APPS);

export function appInfo(id, p = S.cur) {
  if (APPS[id]) return { id, ...APPS[id] };
  if (id && id.startsWith('sc:') && p) {
    const sc = p.shortcuts.find((s) => 'sc:' + s.id === id);
    if (!sc) return null;
    const ch = sc.emoji || (sc.name || '?').trim().charAt(0).toUpperCase();
    return { id, name: sc.name, bg: sc.color, shortcut: sc,
      glyph: () => `<svg viewBox='0 0 60 60'><text x='30' y='${sc.emoji ? 40 : 41}' text-anchor='middle' font-size='${sc.emoji ? 30 : 30}' font-weight='600' fill='#fff' font-family="${FONT}">${esc(ch)}</text></svg>` };
  }
  return null;
}
export const allAppIds = (p = S.cur) => [...BUILTIN, ...p.shortcuts.map((s) => 'sc:' + s.id)];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function iconTile(id, p) {
  const a = appInfo(id, p);
  if (!a) return h('div.ico');
  return h('div.ico', { style: { background: a.bg }, html: a.glyph() });
}
export function refreshLive(root = document) {
  for (const id of BUILTIN.filter((k) => APPS[k].live)) {
    for (const el of root.querySelectorAll(`.app[data-id="${id}"] .ico`)) el.innerHTML = APPS[id].glyph();
  }
}

export function avatarEl(p, size = 40) {
  const ch = p.avatar.emoji || (p.name || '').trim().charAt(0).toUpperCase() || '?';
  return h('span.avatar', { style: { width: size + 'px', height: size + 'px', minWidth: size + 'px', background: p.avatar.color, fontSize: Math.round(size * (p.avatar.emoji ? 0.56 : 0.44)) + 'px' } }, ch);
}

// Small UI glyphs (stroke icons, currentColor).
const I = (d, vb = 24) => `<svg viewBox='0 0 ${vb} ${vb}' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${d}</svg>`;
export const ICON = {
  torch: I(`<path d='M8 2h8v5l-2 3v12h-4V10L8 7z'/><line x1='12' y1='13' x2='12' y2='15'/>`),
  camera: I(`<path d='M3 8a2 2 0 0 1 2-2h2.5l1.5-2h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'/><circle cx='12' cy='13' r='3.6'/>`),
  del: I(`<path d='M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z'/><line x1='17' y1='9' x2='12' y2='14'/><line x1='12' y1='9' x2='17' y2='14'/>`),
  ok: I(`<polyline points='5 12.5 10 17.5 19 7'/>`),
  back: I(`<polyline points='15 5 8 12 15 19'/>`),
  chev: I(`<polyline points='9 6 15 12 9 18'/>`),
  plus: I(`<line x1='12' y1='5' x2='12' y2='19'/><line x1='5' y1='12' x2='19' y2='12'/>`),
  x: I(`<line x1='6' y1='6' x2='18' y2='18'/><line x1='18' y1='6' x2='6' y2='18'/>`),
  moon: I(`<path d='M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'/>`),
  bell: I(`<path d='M6 16V11a6 6 0 0 1 12 0v5l2 2H4z'/><path d='M10 20a2 2 0 0 0 4 0'/>`),
  dnd: I(`<circle cx='12' cy='12' r='9'/><line x1='7.5' y1='12' x2='16.5' y2='12'/>`),
  sound: I(`<path d='M4 9h4l5-4v14l-5-4H4z'/><path d='M16.5 8.5a5 5 0 0 1 0 7'/><path d='M19 6a8.5 8.5 0 0 1 0 12'/>`),
  mute: I(`<path d='M4 9h4l5-4v14l-5-4H4z'/><line x1='17' y1='9' x2='22' y2='14'/><line x1='22' y1='9' x2='17' y2='14'/>`),
  lock: I(`<rect x='5' y='11' width='14' height='10' rx='2'/><path d='M8 11V8a4 4 0 0 1 8 0v3'/>`),
  expand: I(`<polyline points='4 9 4 4 9 4'/><polyline points='20 9 20 4 15 4'/><polyline points='4 15 4 20 9 20'/><polyline points='20 15 20 20 15 20'/>`),
  gear: I(`<circle cx='12' cy='12' r='3'/><path d='M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 0 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 0 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 0 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 0 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z'/>`),
  sun: I(`<circle cx='12' cy='12' r='4'/><path d='M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'/>`),
  flip: I(`<path d='M3 8a2 2 0 0 1 2-2h2.5l1.5-2h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'/><path d='M9 13a3 3 0 0 1 5.2-2'/><polyline points='14.5 9 14.5 11.2 12.3 11.2'/><path d='M15 13a3 3 0 0 1-5.2 2'/><polyline points='9.5 17 9.5 14.8 11.7 14.8'/>`),
  trash: I(`<polyline points='4 7 20 7'/><path d='M6 7l1 13h10l1-13'/><path d='M9 7V4h6v3'/>`),
  share: I(`<path d='M12 3v12'/><polyline points='8 7 12 3 16 7'/><path d='M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7'/>`),
  image: I(`<rect x='3' y='4' width='18' height='16' rx='2'/><circle cx='9' cy='10' r='2'/><path d='M21 16l-5-5-9 9'/>`),
  search: I(`<circle cx='11' cy='11' r='7'/><line x1='16.5' y1='16.5' x2='21' y2='21'/>`),
  edit: I(`<path d='M4 20h4L19 9l-4-4L4 16z'/><line x1='13.5' y1='6.5' x2='17.5' y2='10.5'/>`),
  user: I(`<circle cx='12' cy='8' r='4'/><path d='M4 21a8 8 0 0 1 16 0'/>`),
  users: I(`<circle cx='9' cy='8' r='3.5'/><path d='M2.5 20a6.5 6.5 0 0 1 13 0'/><path d='M16 4.5a3.5 3.5 0 0 1 0 7'/><path d='M18 14a6.5 6.5 0 0 1 4 6'/>`),
};
export const icon = (name) => h('span.gi', { html: ICON[name] || '' });

// Status bar glyphs (filled).
export const SB = {
  signal: `<svg viewBox='0 0 18 12' fill='currentColor'><rect x='0' y='8' width='3' height='4' rx='.7'/><rect x='5' y='5.5' width='3' height='6.5' rx='.7'/><rect x='10' y='3' width='3' height='9' rx='.7'/><rect x='15' y='0' width='3' height='12' rx='.7'/></svg>`,
  wifi: `<svg viewBox='0 0 16 12' fill='currentColor'><path d='M8 2.2c2.3 0 4.4.9 6 2.4l1.3-1.4A10.3 10.3 0 0 0 8 .2 10.3 10.3 0 0 0 .7 3.2L2 4.6a8.4 8.4 0 0 1 6-2.4zm0 3.7c1.3 0 2.5.5 3.4 1.3l1.3-1.4A6.8 6.8 0 0 0 8 3.9 6.8 6.8 0 0 0 3.3 5.8l1.3 1.4A5 5 0 0 1 8 5.9zm0 3.4L10 7.4a3 3 0 0 0-4 0z'/><circle cx='8' cy='10.4' r='1.5'/></svg>`,
  nowifi: `<svg viewBox='0 0 16 12' fill='none' stroke='currentColor' stroke-width='1.6' stroke-linecap='round'><path d='M1.5 4a9.5 9.5 0 0 1 13 0' opacity='.45'/><path d='M4 6.6a6 6 0 0 1 8 0' opacity='.45'/><line x1='3' y1='1' x2='13' y2='11'/></svg>`,
};
