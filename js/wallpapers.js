// wallpapers.js: built-in wallpapers (pure CSS/SVG, no image files) and painting.
import { h, lum } from './util.js';
import { photoURL } from './store.js';

const svgUrl = (s) => `url("data:image/svg+xml,${encodeURIComponent(s.replace(/\s+/g, ' ').trim())}") center / cover no-repeat`;
const SV = (body) => `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 390 844' preserveAspectRatio='xMidYMid slice'>${body}</svg>`;

export const PRESETS = [
  { id: 'aurora', name: 'Aurora', css:
    'radial-gradient(120% 70% at 0% 0%, #2dd4bf 0%, rgba(45,212,191,0) 55%), radial-gradient(90% 60% at 100% 25%, #8b5cf6 0%, rgba(139,92,246,0) 60%), radial-gradient(110% 70% at 50% 105%, #0ea5e9 0%, rgba(14,165,233,0) 60%), linear-gradient(160deg, #0b1023, #121a3c)' },
  { id: 'sunset', name: 'Sunset', css:
    'radial-gradient(55% 28% at 50% 64%, #ffe2a0 0%, rgba(255,210,122,0) 72%), linear-gradient(180deg, #24104f 0%, #6b2c8f 34%, #d9507a 60%, #ff965a 80%, #ffcf8a 100%)' },
  { id: 'peaks', name: 'Peaks', css: svgUrl(SV(`
    <defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#141f3a'/><stop offset='.55' stop-color='#5f5f9e'/><stop offset='1' stop-color='#f0a6a0'/></linearGradient></defs>
    <rect width='390' height='844' fill='url(#g)'/><circle cx='118' cy='392' r='36' fill='#ffe2c6' opacity='.85'/>
    <path d='M0 560 L70 468 L122 522 L202 398 L272 502 L322 452 L390 522 V844 H0Z' fill='#4a4f86'/>
    <path d='M0 640 L92 540 L152 602 L232 508 L312 612 L390 560 V844 H0Z' fill='#33386a'/>
    <path d='M0 732 L82 662 L172 722 L262 640 L390 722 V844 H0Z' fill='#21244a'/>
    <path d='M0 802 L122 752 L242 802 L390 762 V844 H0Z' fill='#13152f'/>`)) },
  { id: 'ocean', name: 'Ocean', css:
    'radial-gradient(80% 55% at 25% 15%, #3b82f6 0%, rgba(59,130,246,0) 60%), radial-gradient(70% 55% at 85% 85%, #06b6d4 0%, rgba(6,182,212,0) 62%), linear-gradient(180deg, #0a1a3f, #03122b)' },
  { id: 'dunes', name: 'Dunes', light: true, css: svgUrl(SV(`
    <defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#f8dcb4'/><stop offset='1' stop-color='#f2a27a'/></linearGradient></defs>
    <rect width='390' height='844' fill='url(#s)'/><circle cx='286' cy='300' r='44' fill='#fff4dc' opacity='.95'/>
    <path d='M0 470 C 90 420 180 440 260 480 S 390 520 390 500 V844 H0Z' fill='#e88a5f'/>
    <path d='M0 560 C 120 510 220 600 390 560 V844 H0Z' fill='#d46f4d'/>
    <path d='M0 660 C 100 620 260 700 390 650 V844 H0Z' fill='#b9553c'/>
    <path d='M0 760 C 140 720 250 790 390 750 V844 H0Z' fill='#8f3f2f'/>`)) },
  { id: 'forest', name: 'Forest', css: svgUrl(SV(`
    <defs><linearGradient id='f' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#0d2a28'/><stop offset='.5' stop-color='#3b735e'/><stop offset='1' stop-color='#a9d1ad'/></linearGradient></defs>
    <rect width='390' height='844' fill='url(#f)'/><circle cx='290' cy='330' r='34' fill='#f4f1d0' opacity='.8'/>
    <path d='M0 520 C 80 480 160 500 230 530 S 360 560 390 540 V844 H0Z' fill='#5f9a78'/>
    <path d='M0 600 C 110 550 200 610 290 590 S 390 585 390 585 V844 H0Z' fill='#3f7d5d'/>
    <path d='M0 690 C 90 650 220 700 390 660 V844 H0Z' fill='#2a6047'/>
    <path d='M0 780 C 130 740 260 790 390 760 V844 H0Z' fill='#173f2f'/>`)) },
  { id: 'rings', name: 'Rings', css: svgUrl(SV(`
    <rect width='390' height='844' fill='#101418'/>
    <g fill='none' stroke-width='40'><circle cx='390' cy='844' r='150' stroke='#ff7a59'/><circle cx='390' cy='844' r='232' stroke='#ffa96b'/><circle cx='390' cy='844' r='314' stroke='#ffd68a'/>
    <circle cx='0' cy='120' r='120' stroke='#4f7cff'/><circle cx='0' cy='120' r='200' stroke='#7aa2ff' opacity='.7'/></g>`)) },
  { id: 'midnight', name: 'Midnight', css:
    'radial-gradient(80% 45% at 50% 0%, #1e3a8a 0%, rgba(30,58,138,0) 70%), radial-gradient(60% 40% at 50% 100%, #312e81 0%, rgba(49,46,129,0) 70%), #05070d' },
  { id: 'ember', name: 'Ember', css:
    'radial-gradient(80% 55% at 75% 18%, #f97316 0%, rgba(249,115,22,0) 60%), radial-gradient(90% 60% at 15% 92%, #dc2626 0%, rgba(220,38,38,0) 62%), #1a0606' },
  { id: 'candy', name: 'Candy', css:
    'radial-gradient(70% 50% at 15% 15%, #f472b6 0%, rgba(244,114,182,0) 60%), radial-gradient(70% 50% at 90% 35%, #facc15 0%, rgba(250,204,21,0) 60%), radial-gradient(80% 55% at 45% 95%, #22d3ee 0%, rgba(34,211,238,0) 62%), #7c3aed' },
  { id: 'lilac', name: 'Lilac', light: true, css:
    'radial-gradient(70% 50% at 10% 10%, #f9a8d4 0%, rgba(249,168,212,0) 62%), radial-gradient(70% 50% at 95% 40%, #c4b5fd 0%, rgba(196,181,253,0) 62%), radial-gradient(80% 50% at 40% 100%, #a5f3fc 0%, rgba(165,243,252,0) 62%), #f5f3ff' },
  { id: 'mint', name: 'Mint', light: true, css:
    'radial-gradient(70% 50% at 85% 10%, #bbf7d0 0%, rgba(187,247,208,0) 62%), radial-gradient(80% 55% at 10% 70%, #99f6e4 0%, rgba(153,246,228,0) 62%), #ecfdf5' },
  { id: 'graphite', name: 'Graphite', css: 'linear-gradient(160deg, #48484a 0%, #1c1c1e 55%, #000 100%)' },
];

export const SWATCHES = ['#000000', '#1c1c1e', '#2c3e50', '#1e3a8a', '#065f46', '#7c2d12', '#831843', '#f5f5f4', '#fde68a', '#fecaca', '#bfdbfe', '#c7d2fe'];

export const preset = (id) => PRESETS.find((p) => p.id === id) || PRESETS[0];

export function wallIsLight(wp) {
  if (!wp) return false;
  if (wp.type === 'color') return lum(wp.color) > 0.45;
  if (wp.type === 'photo') return (wp.lum ?? 0) > 0.62;
  return !!preset(wp.id).light;
}

// Paint a wallpaper into a `.wall` element (which contains a `.wall-fill`).
export function paintWall(el, wp, { dim = 0, blur = 0 } = {}) {
  let fill = el.querySelector('.wall-fill');
  if (!fill) { fill = h('div.wall-fill'); el.prepend(fill); }
  const tok = (el._wtok = (el._wtok || 0) + 1);
  el.style.setProperty('--dim', String(dim));
  el.style.setProperty('--blur', blur + 'px');
  el.classList.toggle('blurred', blur > 0);
  fill.style.cssText = '';
  if (wp && wp.type === 'photo') {
    fill.style.background = '#111';
    photoURL(wp.id).then((u) => {
      if (el._wtok !== tok) return;
      if (!u) { fill.style.background = PRESETS[0].css; return; }
      const x = wp.x ?? 50, y = wp.y ?? 50;
      fill.style.background = `#111 url("${u}") ${x}% ${y}% / cover no-repeat`;
      fill.style.transformOrigin = `${x}% ${y}%`;
      fill.style.transform = `scale(${wp.zoom || 1})`;
    });
  } else if (wp && wp.type === 'color') {
    fill.style.background = wp.color;
  } else {
    fill.style.background = preset(wp && wp.id).css;
  }
}

// Small preview tile for pickers.
export function wallThumb(wp, { cls = '' } = {}) {
  const el = h('div.wall.wthumb' + (cls ? '.' + cls : ''), h('div.wall-fill'));
  if (wp.type === 'photo') {
    const f = el.firstChild;
    f.style.background = '#222';
    photoURL(wp.id, true).then((u) => { if (u) f.style.background = `#222 url("${u}") center / cover no-repeat`; });
  } else paintWall(el, wp);
  return el;
}
