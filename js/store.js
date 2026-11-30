// store.js: the device, its accounts ("profiles"), passcodes, per-account lists and photos.
import { kv, blobs } from './db.js';
import { uid, sha256, defaultH24 } from './util.js';

export const S = { device: null, profiles: {}, cur: null };

export const AVATAR_COLORS = ['#5e5ce6', '#ff375f', '#30d158', '#ff9f0a', '#0a84ff', '#bf5af2', '#ff6482', '#64d2ff', '#ac8e68'];

export function newProfile({ id = uid(), name = '', hidden = false } = {}) {
  return {
    id, name, hidden, created: Date.now(),
    avatar: { emoji: '', color: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)] },
    pin: null,
    lock: {
      wallpaper: { type: 'preset', id: 'aurora' }, dim: 0, blur: 0,
      font: 'classic', color: '#ffffff', size: 1, layout: 'top',
      h24: defaultH24, seconds: false, showDate: true, message: '', notifs: true, carrier: '',
    },
    home: { same: true, wallpaper: null, blur: 0, dim: 0.1, labels: true, cols: 4, glance: true },
    theme: { mode: 'auto', accent: '#0a84ff' },
    layout: { pages: [['clock', 'calendar', 'calculator']], dock: ['camera', 'photos', 'notes', 'settings'] },
    shortcuts: [],
    sys: {
      deviceName: 'Twin', autoLock: 0, lockSleep: 30, screenTimeout: 0, aod: true, wakeTaps: 1,
      sounds: true, haptics: true, dnd: false, brightness: 1, lockOnShortcut: false,
    },
  };
}

// Fill in settings added in later versions so old accounts keep working.
function fill(p) {
  const d = newProfile({ id: p.id });
  for (const k of Object.keys(d)) {
    if (p[k] === undefined) p[k] = d[k];
    else if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && k !== 'pin') p[k] = { ...d[k], ...p[k] };
  }
  return p;
}

export async function load() {
  const d = await kv.get('device');
  if (!d || !d.order || !d.order.length) return false;
  S.device = d;
  for (const id of d.order) {
    const p = await kv.get('p:' + id);
    if (p) S.profiles[id] = fill(p);
  }
  d.order = d.order.filter((id) => S.profiles[id]);
  if (!d.order.length) { S.device = null; return false; }
  if (!S.profiles[d.front] || S.profiles[d.front].hidden) d.front = firstVisible();
  if (!S.profiles[d.owner]) d.owner = d.order[0];
  return true;
}

const timers = {};
export function save(p = S.cur) {
  if (!p) return;
  clearTimeout(timers[p.id]);
  timers[p.id] = setTimeout(() => kv.set('p:' + p.id, p).catch((e) => console.error('save', e)), 200);
}
export const saveNow = (p = S.cur) => { clearTimeout(timers[p.id]); return kv.set('p:' + p.id, p); };
export const saveDevice = () => kv.set('device', S.device);

export async function addProfile(p) {
  S.profiles[p.id] = p;
  if (!S.device) S.device = { order: [], front: p.id, owner: p.id, created: Date.now(), v: 1 };
  S.device.order.push(p.id);
  if (!p.hidden && !S.profiles[S.device.front]) S.device.front = p.id;
  await kv.set('p:' + p.id, p);
  await saveDevice();
}

export async function removeProfile(id) {
  delete S.profiles[id];
  S.device.order = S.device.order.filter((x) => x !== id);
  for (const name of LISTS) await kv.del(name + ':' + id);
  await kv.del('p:' + id);
  for (const r of await blobs.byOwner(id)) await deletePhoto(r.id);
  if (S.device.front === id) S.device.front = firstVisible();
  if (S.device.owner === id) S.device.owner = S.device.order[0];
  await saveDevice();
}

export const all = () => (S.device ? S.device.order.map((id) => S.profiles[id]).filter(Boolean) : []);
export const visible = () => all().filter((p) => !p.hidden);
export const front = () => (S.device ? S.profiles[S.device.front] : null);
export const isOwner = (p = S.cur) => p && S.device && S.device.owner === p.id;
function firstVisible() {
  const v = S.device.order.find((id) => S.profiles[id] && !S.profiles[id].hidden);
  return v || S.device.order[0];
}

// ---------- Passcodes ----------
export function setPin(p, code) {
  if (!code) { p.pin = null; return; }
  const salt = uid();
  p.pin = { salt, hash: sha256(salt + ':' + code), len: code.length };
}
export const pinOK = (p, code) => !!(p && p.pin && sha256(p.pin.salt + ':' + code) === p.pin.hash);
export function matchPin(code, only = null) {
  const list = only ? [only] : all();
  return list.find((p) => p.pin && p.pin.len === code.length && pinOK(p, code)) || null;
}
export const pinLengths = () => [...new Set(all().filter((p) => p.pin).map((p) => p.pin.len))];
export const pinInUse = (code, except) => all().some((p) => p !== except && p.pin && p.pin.len === code.length && pinOK(p, code));

// ---------- Per-account lists (notes, events, notifications, cities) ----------
const LISTS = ['notes', 'events', 'notifs', 'cities'];
export const list = {
  get: async (name, pid = S.cur.id) => (await kv.get(name + ':' + pid)) || [],
  set: (name, arr, pid = S.cur.id) => kv.set(name + ':' + pid, arr),
};

// ---------- Photos ----------
const urls = new Map();

function loadImg(blob) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => res({ img, u });
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Not an image this browser can read')); };
    img.src = u;
  });
}
function toBlob(canvas, type, q) {
  return new Promise((res) => canvas.toBlob(res, type, q));
}
async function scaled(img, max, q) {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k)), hgt = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = hgt;
  c.getContext('2d').drawImage(img, 0, 0, w, hgt);
  return { blob: await toBlob(c, 'image/jpeg', q), w, h: hgt };
}
// Average luminance of the top 40% (where the clock and status bar sit).
function topLum(img) {
  const c = document.createElement('canvas');
  c.width = 24; c.height = 40;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, 24, 40);
  const d = g.getImageData(0, 0, 24, 16).data;
  let s = 0;
  for (let i = 0; i < d.length; i += 4) s += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
  return s / (d.length / 4);
}

// Photos are stored resized to 2560 px on the long side (JPEG 90%) plus a 400 px thumbnail.
export async function addPhoto(owner, blob) {
  const { img, u } = await loadImg(blob);
  try {
    const big = await scaled(img, 2560, 0.9);
    const th = await scaled(img, 400, 0.8);
    const rec = { id: uid(), owner, blob: big.blob, thumb: th.blob, w: big.w, h: big.h, lum: topLum(img), created: Date.now() };
    await blobs.put(rec);
    return rec;
  } finally { URL.revokeObjectURL(u); }
}
export async function photos(owner = S.cur.id) {
  const recs = await blobs.byOwner(owner);
  return recs.sort((a, b) => b.created - a.created);
}
export async function photoURL(id, thumb = false) {
  const key = id + (thumb ? ':t' : '');
  if (urls.has(key)) return urls.get(key);
  const rec = await blobs.get(id);
  if (!rec) return null;
  const u = URL.createObjectURL(thumb ? rec.thumb : rec.blob);
  urls.set(key, u);
  return u;
}
export const photoRec = (id) => blobs.get(id);
export async function deletePhoto(id) {
  await blobs.del(id);
  for (const k of [id, id + ':t']) if (urls.has(k)) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); }
}
