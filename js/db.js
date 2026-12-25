// IndexedDB wrapper. Every record lives in its own row (one document per task),
// indexed by logical date so only the needed slice is ever loaded.
const DB_NAME = 'gaam';
const DB_VERSION = 2; // 2: notes
export const SYNCED = ['tasks', 'series', 'habits', 'logs', 'focus', 'days', 'prefs', 'notes'];

let dbp = null;
export function openDB() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!('indexedDB' in self)) return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const mk = (name, idx = []) => {
        if (db.objectStoreNames.contains(name)) return; // upgrading: keep existing stores and data
        const s = db.createObjectStore(name, { keyPath: 'id' });
        idx.forEach(i => s.createIndex(i, i));
      };
      mk('tasks', ['date', 'seriesId', 'u']);
      mk('series', ['u']);
      mk('habits', ['u']);
      mk('logs', ['date', 'habitId', 'u']);
      mk('focus', ['date', 'taskId', 'u']);
      mk('days', ['u']);
      mk('prefs', ['u']);
      mk('notes', ['u']);
      mk('stats');      // per-day cache of XP / counts (derived, not synced)
      mk('meta');       // device-local: sync cursors, timer, device id
      mk('outbox');     // pending uploads: id = "col/docId"
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database blocked by another tab'));
  });
  return dbp;
}

function wrap(req) {
  return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
}

async function tx(stores, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    let out;
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error || new Error('Transaction error'));
    t.onabort = () => reject(t.error || new Error('Transaction aborted (storage full?)'));
    Promise.resolve(fn(t)).then(v => { out = v; }, e => { try { t.abort(); } catch {} reject(e); });
  });
}

export const idb = {
  get: (store, id) => tx([store], 'readonly', t => wrap(t.objectStore(store).get(id))),
  all: (store) => tx([store], 'readonly', t => wrap(t.objectStore(store).getAll())),
  count: (store) => tx([store], 'readonly', t => wrap(t.objectStore(store).count())),
  range: (store, index, lo, hi) => tx([store], 'readonly', t =>
    wrap(t.objectStore(store).index(index).getAll(IDBKeyRange.bound(lo, hi)))),
  keys: (store, lo, hi) => tx([store], 'readonly', t =>
    wrap(t.objectStore(store).getAll(IDBKeyRange.bound(lo, hi)))),
  byIndex: (store, index, value) => tx([store], 'readonly', t =>
    wrap(t.objectStore(store).index(index).getAll(value))),
  put: (store, obj) => tx([store], 'readwrite', t => wrap(t.objectStore(store).put(obj))),
  del: (store, id) => tx([store], 'readwrite', t => wrap(t.objectStore(store).delete(id))),
  clear: (store) => tx([store], 'readwrite', t => wrap(t.objectStore(store).clear())),
  // Writes docs + their outbox entries atomically.
  putMany: (store, docs, outbox = false) => tx(outbox ? [store, 'outbox'] : [store], 'readwrite', t => {
    const s = t.objectStore(store);
    const o = outbox ? t.objectStore('outbox') : null;
    for (const d of docs) {
      s.put(d);
      if (o) o.put({ id: store + '/' + d.id, col: store, docId: d.id, u: d.u });
    }
  }),
};

export async function getMeta(key, dflt = null) {
  try { const r = await idb.get('meta', key); return r ? r.v : dflt; } catch { return dflt; }
}
export function setMeta(key, v) { return idb.put('meta', { id: key, v }); }
