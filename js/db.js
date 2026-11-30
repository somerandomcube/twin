// db.js: IndexedDB key-value + blob store, with an in-memory fallback when
// storage is unavailable (private browsing, blocked site data).

let dbp = null;
export const storage = { persistent: true };
const mem = { kv: new Map(), blobs: new Map() };

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    let r;
    try { r = indexedDB.open('twin', 1); } catch (e) { rej(e); return; }
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs', { keyPath: 'id' }).createIndex('owner', 'owner');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('IndexedDB blocked'));
    setTimeout(() => rej(new Error('IndexedDB timed out')), 5000);
  }).catch((e) => {
    console.warn('Twin: storage unavailable, keeping data in memory only.', e);
    storage.persistent = false;
    return null;
  });
  return dbp;
}

async function run(store, mode, fn, memFn) {
  const d = await open();
  if (!d) return memFn(mem[store]);
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const r = fn(t.objectStore(store));
    t.oncomplete = () => res(r ? r.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

const clone = (v) => (v === undefined ? v : structuredClone(v));

export const kv = {
  get: (k) => run('kv', 'readonly', (s) => s.get(k), (m) => clone(m.get(k))),
  set: (k, v) => run('kv', 'readwrite', (s) => s.put(v, k), (m) => { m.set(k, clone(v)); }),
  del: (k) => run('kv', 'readwrite', (s) => s.delete(k), (m) => { m.delete(k); }),
  keys: () => run('kv', 'readonly', (s) => s.getAllKeys(), (m) => [...m.keys()]),
};

export const blobs = {
  put: (rec) => run('blobs', 'readwrite', (s) => s.put(rec), (m) => { m.set(rec.id, rec); }),
  get: (id) => run('blobs', 'readonly', (s) => s.get(id), (m) => m.get(id)),
  del: (id) => run('blobs', 'readwrite', (s) => s.delete(id), (m) => { m.delete(id); }),
  byOwner: (o) => run('blobs', 'readonly', (s) => s.index('owner').getAll(o), (m) => [...m.values()].filter((r) => r.owner === o)),
};

export async function wipeAll() {
  const d = await open();
  mem.kv.clear(); mem.blobs.clear();
  if (!d) return;
  await new Promise((res, rej) => {
    const t = d.transaction(['kv', 'blobs'], 'readwrite');
    t.objectStore('kv').clear();
    t.objectStore('blobs').clear();
    t.oncomplete = res; t.onerror = () => rej(t.error);
  });
}
