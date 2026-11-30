// util.js: DOM helpers, gestures, hashing, sound, haptics, time formatting.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// h('div.a.b', {attrs}, ...children). attrs may be omitted.
export function h(tag, attrs, ...kids) {
  if (attrs == null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) {
    if (attrs != null) kids.unshift(attrs);
    attrs = {};
  }
  const parts = tag.split('.');
  const e = document.createElement(parts[0] || 'div');
  if (parts.length > 1) e.className = parts.slice(1).join(' ');
  for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.classList.add(...String(v).split(/\s+/).filter(Boolean));
    else if (k === 'style') {
      if (typeof v === 'string') e.style.cssText = v;
      else for (const sk in v) sk.startsWith('--') ? e.style.setProperty(sk, v[sk]) : (e.style[sk] = v[sk]);
    } else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(9)) if (k != null && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
}

export function svg(str) {
  const t = document.createElement('template');
  t.innerHTML = str.trim();
  return t.content.firstElementChild;
}

// Force a style flush so a class added next actually transitions (no rAF:
// rAF is suspended in hidden tabs, which would leave things stuck).
export const reflow = (el) => void el.getBoundingClientRect();

// Pointer gesture helper. Callbacks get a state object {dx, dy, vx, vy, ...}.
export function gesture(el, { onStart, onMove, onEnd, onTap, onLong, longMs = 550, slop = 8, filter } = {}) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    if (filter && !filter(e)) return;
    const now = performance.now();
    const s = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, dx: 0, dy: 0, vx: 0, vy: 0,
      t0: now, lt: now, lx: e.clientX, ly: e.clientY, moved: false, dead: false, id: e.pointerId, target: e.target, type: e.pointerType };
    const lt = onLong ? setTimeout(() => { if (!s.moved && !s.dead) { s.dead = true; onLong(s, e); } }, longMs) : 0;
    const mv = (ev) => {
      if (ev.pointerId !== s.id || s.dead) return;
      const t = performance.now(), dt = Math.max(1, t - s.lt);
      s.vx = 0.6 * s.vx + 0.4 * ((ev.clientX - s.lx) / dt);
      s.vy = 0.6 * s.vy + 0.4 * ((ev.clientY - s.ly) / dt);
      s.lx = ev.clientX; s.ly = ev.clientY; s.lt = t;
      s.x = ev.clientX; s.y = ev.clientY; s.dx = s.x - s.x0; s.dy = s.y - s.y0;
      if (!s.moved && Math.hypot(s.dx, s.dy) > slop) {
        s.moved = true; clearTimeout(lt);
        if (onStart && onStart(s, ev) === false) { s.dead = true; return; }
      }
      if (s.moved && onMove) onMove(s, ev);
    };
    const up = (ev) => {
      if (ev.pointerId !== s.id) return;
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      clearTimeout(lt);
      if (s.dead) return;
      if (s.moved) onEnd && onEnd(s, ev);
      else if (ev.type === 'pointerup') onTap && onTap(s, ev);
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  });
}

// ---------- SHA-256 (works in insecure contexts too, unlike crypto.subtle) ----------
let K256 = null, H256 = null;
function initSha() {
  K256 = []; H256 = [];
  const frac = (x) => ((x - Math.floor(x)) * 4294967296) >>> 0;
  const prime = (n) => { for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; };
  for (let n = 2, c = 0; c < 64; n++) {
    if (!prime(n)) continue;
    if (c < 8) H256[c] = frac(Math.sqrt(n));
    K256[c++] = frac(Math.cbrt(n));
  }
}
export function sha256(str) {
  if (!K256) initSha();
  const bytes = new TextEncoder().encode(str);
  const len = bytes.length;
  const buf = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  buf.set(bytes);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(buf.length - 4, (len * 8) >>> 0);
  dv.setUint32(buf.length - 8, Math.floor((len * 8) / 4294967296));
  const W = new Uint32Array(64);
  const hs = H256.slice();
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < buf.length; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15], b = W[i - 2];
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = hs;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K256[i] + W[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    hs[0] = (hs[0] + a) | 0; hs[1] = (hs[1] + b) | 0; hs[2] = (hs[2] + c) | 0; hs[3] = (hs[3] + d) | 0;
    hs[4] = (hs[4] + e) | 0; hs[5] = (hs[5] + f) | 0; hs[6] = (hs[6] + g) | 0; hs[7] = (hs[7] + hh) | 0;
  }
  return hs.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

// ---------- Sound + haptics (synthesised, no audio files) ----------
export const prefs = { sounds: true, haptics: true };
let ac = null;
function audio() {
  if (!prefs.sounds) return null;
  try {
    if (!ac) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return null;
      ac = new A();
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  } catch { return null; }
}
function blip(f, d, { type = 'sine', vol = 0.06, at = 0, f2 = 0 } = {}) {
  const c = audio(); if (!c) return;
  const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + d + 0.03);
}
function noise(d, { vol = 0.05, at = 0, freq = 3000, q = 1 } = {}) {
  const c = audio(); if (!c) return;
  const t = c.currentTime + at;
  const n = Math.max(1, Math.floor(c.sampleRate * d));
  const b = c.createBuffer(1, n, c.sampleRate), ch = b.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
  src.buffer = b; bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q; g.gain.value = vol;
  src.connect(bp).connect(g).connect(c.destination);
  src.start(t);
}
export const sfx = {
  key() { blip(1250, 0.03, { type: 'triangle', vol: 0.03 }); },
  tap() { noise(0.018, { vol: 0.05, freq: 4200 }); },
  lock() { noise(0.045, { vol: 0.12, freq: 900, q: 0.7 }); blip(150, 0.07, { type: 'triangle', vol: 0.05 }); },
  unlock() { blip(620, 0.08, { vol: 0.035, f2: 980 }); },
  wrong() { blip(230, 0.11, { type: 'sawtooth', vol: 0.025 }); blip(185, 0.14, { type: 'sawtooth', vol: 0.025, at: 0.12 }); },
  notify() { blip(988, 0.16, { vol: 0.05 }); blip(1319, 0.28, { vol: 0.04, at: 0.11 }); },
  shutter() { noise(0.05, { vol: 0.25, freq: 2600 }); noise(0.06, { vol: 0.2, freq: 1700, at: 0.07 }); },
  alarm() { for (let i = 0; i < 4; i++) blip(880, 0.12, { vol: 0.08, at: i * 0.22, type: 'square' }); },
};
export function buzz(p) {
  if (!prefs.haptics || !navigator.vibrate) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { navigator.vibrate(p); } catch { /* not allowed */ }
}

// ---------- Time ----------
export const defaultH24 = (() => {
  try {
    const hc = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle;
    return hc === 'h23' || hc === 'h24';
  } catch { return false; }
})();
export function hm(d, h24, sec = false) {
  let hh = d.getHours();
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = sec ? ':' + String(d.getSeconds()).padStart(2, '0') : '';
  if (!h24) return `${hh % 12 || 12}:${mm}${ss}`;
  return `${String(hh).padStart(2, '0')}:${mm}${ss}`;
}
export const longDate = (d) => d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = (d) => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
export function ago(ts, h24) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  const d = new Date(ts), t = new Date();
  if (d.toDateString() === t.toDateString()) return hm(d, h24);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
export function dur(ms, cs = true) {
  ms = Math.max(0, ms);
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  const c = Math.floor(ms / 10) % 100;
  const p = (n) => String(n).padStart(2, '0');
  return (h ? h + ':' + p(m) : p(m)) + ':' + p(s) + (cs ? ',' + p(c) : '');
}

// Relative luminance of a CSS hex colour (0 = black, 1 = white).
export function lum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function pickFiles({ accept = 'image/*', multiple = false } = {}) {
  return new Promise((res) => {
    const inp = h('input', { type: 'file', accept, style: 'position:fixed;left:-999px;top:0' });
    if (multiple) inp.multiple = true;
    inp.onchange = () => { res([...inp.files]); inp.remove(); };
    inp.addEventListener('cancel', () => { res([]); inp.remove(); });
    document.body.append(inp);
    inp.click();
  });
}
