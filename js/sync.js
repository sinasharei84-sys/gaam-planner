// Sync engine. One Firestore document per record (users/{uid}/{collection}/{id}),
// last-writer-wins per document, live listeners while the app is open,
// a durable outbox in IndexedDB so offline edits are never lost.
import { idb, getMeta, setMeta, SYNCED } from './db.js';
import { applyRemote, emit, on } from './store.js';
import { t } from './i18n.js';

export const state = { status: 'local', error: '', pending: 0, email: '', last: 0, configured: false };
let backend = null;
let unsubs = [];
let flushTimer = null, retryTimer = null, flushing = false, backoff = 2000;

function set(p) { Object.assign(state, p); emit('sync', { ...state }); }

async function countPending() {
  try { state.pending = await idb.count('outbox'); } catch {}
  emit('sync', { ...state });
}

// ---------- Firebase backend (lazy-loaded, vendored files work offline) ----------
function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}
function firebaseBackend() {
  let app, auth, db;
  return {
    async init(cfg) {
      await loadScript('vendor/firebase-app-compat.js');
      await loadScript('vendor/firebase-auth-compat.js');
      await loadScript('vendor/firebase-firestore-compat.js');
      const fb = window.firebase;
      app = fb.apps.find(a => a.name === 'gaam') || fb.initializeApp(cfg, 'gaam');
      auth = app.auth();
      db = app.firestore();
      try { db.settings({ ignoreUndefinedProperties: true, merge: true }); } catch {}
    },
    onAuth(cb) { return auth.onAuthStateChanged(u => cb(u ? { uid: u.uid, email: u.email } : null)); },
    signIn: (e, p) => auth.signInWithEmailAndPassword(e, p),
    signUp: (e, p) => auth.createUserWithEmailAndPassword(e, p),
    signOut: () => auth.signOut(),
    listen(uid, col, sinceMs, onDocs, onErr) {
      const fs = window.firebase.firestore;
      let q = db.collection(`users/${uid}/${col}`);
      if (sinceMs > 0) q = q.where('st', '>', fs.Timestamp.fromMillis(sinceMs - 60000)); // 1 min overlap is harmless (LWW)
      return q.onSnapshot(snap => {
        const docs = [];
        let maxSt = 0;
        snap.docChanges().forEach(ch => {
          if (ch.type === 'removed') return;
          const d = ch.doc;
          if (d.metadata.hasPendingWrites) return;
          const data = d.data();
          const st = data.st?.toMillis?.() || 0;
          maxSt = Math.max(maxSt, st);
          delete data.st;
          docs.push(data);
        });
        onDocs(docs, maxSt, snap.metadata.fromCache);
      }, onErr);
    },
    async write(uid, items) {
      const fs = window.firebase.firestore;
      for (let i = 0; i < items.length; i += 400) {
        const b = db.batch();
        for (const { col, doc } of items.slice(i, i + 400)) {
          b.set(db.doc(`users/${uid}/${col}/${doc.id}`), { ...JSON.parse(JSON.stringify(doc)), st: fs.FieldValue.serverTimestamp() });
        }
        await withTimeout(b.commit(), 20000);
      }
    },
  };
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout (offline?)')), ms))]);

let user = null;

export async function startSync() {
  const cfg = await getMeta('syncCfg');
  await countPending();
  if (!cfg && !window.__gaamTestBackend) { set({ status: 'local', configured: false }); return; }
  set({ configured: true, status: 'connecting' });
  try {
    backend = window.__gaamTestBackend || firebaseBackend();
    await backend.init(cfg);
    backend.onAuth(async u => {
      user = u;
      stopListeners();
      if (!u) { set({ status: 'signedout', email: '' }); return; }
      set({ email: u.email || '', status: 'syncing' });
      const prevUid = await getMeta('syncUid');
      if (prevUid !== u.uid) {
        // first sign-in on this device (or another account): upload everything local
        await setMeta('cursor', {});
        for (const c of SYNCED) {
          const docs = await idb.all(c);
          if (c === 'prefs') {
            // let the account's existing settings win over this device's fresh defaults
            for (const d of docs) { d.u = 0; d.fu = {}; }
            if (docs.length) await idb.putMany(c, docs, false);
            continue;
          }
          if (docs.length) await idb.putMany(c, docs, true);
        }
        await setMeta('syncUid', u.uid);
      }
      await startListeners();
      flushSoon(50);
    });
  } catch (e) {
    set({ status: 'error', error: String(e.message || e) });
  }
}

async function startListeners() {
  const cursor = (await getMeta('cursor')) || {};
  let ready = 0;
  for (const col of SYNCED) {
    const un = backend.listen(user.uid, col, cursor[col] || 0, async (docs, maxSt, fromCache) => {
      try {
        if (docs.length) await applyRemote(col, docs);
        if (maxSt) { cursor[col] = Math.max(cursor[col] || 0, maxSt); await setMeta('cursor', cursor); }
        if (!fromCache) {
          ready++;
          if (state.status !== 'error' || ready >= SYNCED.length) set({ last: Date.now(), status: state.pending ? 'syncing' : 'synced', error: '' });
        }
      } catch (e) { set({ status: 'error', error: String(e.message || e) }); }
    }, err => set({ status: 'error', error: friendly(err) }));
    unsubs.push(un);
  }
}
function stopListeners() { unsubs.forEach(u => { try { u(); } catch {} }); unsubs = []; }

function friendly(err) {
  const c = String(err?.code || '') + ' ' + String(err?.message || '');
  if (c.includes('permission')) return t('eRules');
  if (c.includes('api-key')) return t('eApiKey');
  if (c.includes('unavailable')) return t('eUnavail');
  if (c.includes('wrong-password') || c.includes('invalid-credential') || c.includes('invalid-login')) return t('eWrongPw');
  if (c.includes('user-not-found')) return t('eNoUser');
  if (c.includes('email-already')) return t('eExists');
  if (c.includes('weak-password')) return t('eWeakPw');
  if (c.includes('invalid-email')) return t('eBadEmail');
  if (c.includes('timeout')) return t('eTimeout');
  if (c.includes('network')) return t('eNetwork');
  return String(err?.message || err);
}

export function flushSoon(ms = 800) {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, ms);
}

export async function flush() {
  if (!backend || !user || flushing) return;
  if (!navigator.onLine) { set({ status: 'offline' }); return; }
  flushing = true;
  try {
    const box = await idb.all('outbox');
    if (!box.length) { set({ status: 'synced', last: Date.now(), error: '', pending: 0 }); return; }
    set({ status: 'syncing', pending: box.length });
    const items = [];
    for (const o of box) {
      const doc = await idb.get(o.col, o.docId);
      if (doc) items.push({ col: o.col, doc, o });
    }
    await backend.write(user.uid, items);
    // remove outbox rows only if no newer local edit happened meanwhile
    for (const it of items) {
      const cur = await idb.get('outbox', it.o.id);
      if (cur && cur.u === it.o.u) await idb.del('outbox', it.o.id);
    }
    for (const o of box) if (!items.find(i => i.o.id === o.id)) await idb.del('outbox', o.id);
    backoff = 2000;
    await countPending();
    set({ status: state.pending ? 'syncing' : 'synced', last: Date.now(), error: '' });
    if (state.pending) flushSoon(300);
  } catch (e) {
    set({ status: navigator.onLine ? 'error' : 'offline', error: friendly(e) });
    clearTimeout(retryTimer);
    retryTimer = setTimeout(flush, backoff);
    backoff = Math.min(backoff * 2, 120000);
  } finally { flushing = false; }
}

export async function configure(cfg) {
  await setMeta('syncCfg', cfg);
  await startSync();
}
export async function signIn(email, pw, create) {
  if (!backend) throw new Error(t('eNotConfigured'));
  try { create ? await backend.signUp(email, pw) : await backend.signIn(email, pw); }
  catch (e) { const m = friendly(e); set({ error: m }); throw new Error(m); }
}
export async function signOut() { if (backend) await backend.signOut(); await setMeta('syncUid', null); }
export async function disconnect() {
  try { if (backend && user) await backend.signOut(); } catch {}
  stopListeners(); backend = null; user = null;
  await setMeta('syncCfg', null); await setMeta('syncUid', null);
  set({ status: 'local', configured: false, email: '', error: '' });
}

on('saved', () => { countPending(); flushSoon(); });
addEventListener('online', () => { if (user) { set({ status: 'syncing' }); flushSoon(100); } });
addEventListener('offline', () => { if (user) set({ status: 'offline' }); });

// Parse a pasted firebaseConfig snippet (JS object literal or JSON)
export function parseConfig(text) {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  const body = m[0];
  const cfg = {};
  for (const k of ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']) {
    const r = body.match(new RegExp('["\']?' + k + '["\']?\\s*:\\s*["\']([^"\']+)["\']'));
    if (r) cfg[k] = r[1];
  }
  return cfg.apiKey && cfg.projectId ? cfg : null;
}
export const RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    match /users/{uid}/{col}/{id} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}`;
