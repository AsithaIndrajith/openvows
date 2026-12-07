// backend.js: a small document store with two interchangeable implementations.
//
// Firestore (signed in, synced, collaborative) and localStorage (no config, no
// network). Everything above this file talks in slash paths
// ("weddings/abc/guests/xyz") and never knows which one it got.
//
// Field sentinels (arrayUnion, arrayRemove, deleteField) are plain objects from
// ops.js; each implementation translates them. Update patches may use dotted
// keys ("roles.uid123") the way Firestore's updateDoc does.

import { firebaseConfig, isConfigured } from "./config.js";
import { isOp } from "./ops.js";

const LOCAL_KEY = "openvows:db";
export const LOCAL_USER = {
  uid: "local-user",
  displayName: "You",
  email: "you@this-browser",
  photoURL: null,
  local: true,
};

const POPUP_WONT_WORK = new Set([
  "auth/popup-blocked",
  "auth/operation-not-supported-in-this-environment",
  "auth/web-storage-unsupported",
]);

const ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export function newId(len = 20) {
  const bytes = new Uint8Array(len);
  (globalThis.crypto || window.crypto).getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += ID_CHARS[b % ID_CHARS.length];
  return out;
}

const parentOf = (path) => path.split("/").slice(0, -1).join("/");
const lastOf = (path) => path.split("/").pop();
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** Apply one field value (possibly a sentinel) onto a current value. */
function resolveValue(current, value) {
  if (!isOp(value)) return clone(value);
  const arr = Array.isArray(current) ? current : [];
  if (value.__op === "arrayUnion") {
    const out = [...arr];
    for (const v of value.values) if (!out.some((x) => JSON.stringify(x) === JSON.stringify(v))) out.push(v);
    return out;
  }
  if (value.__op === "arrayRemove") {
    return arr.filter((x) => !value.values.some((v) => JSON.stringify(x) === JSON.stringify(v)));
  }
  if (value.__op === "increment") return (Number(current) || 0) + value.by;
  return undefined; // deleteField
}

/** Deep-merge `patch` into `target`, honouring sentinels. Used by set(merge). */
function mergeInto(target, patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (isOp(v)) {
      const r = resolveValue(target[k], v);
      if (r === undefined) delete target[k];
      else target[k] = r;
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      if (!target[k] || typeof target[k] !== "object" || Array.isArray(target[k])) target[k] = {};
      mergeInto(target[k], v);
    } else {
      target[k] = clone(v);
    }
  }
  return target;
}

/** Apply an updateDoc-style patch with dotted keys. */
function applyUpdate(target, patch) {
  for (const [key, v] of Object.entries(patch)) {
    const parts = key.split(".");
    let obj = target;
    for (const p of parts.slice(0, -1)) {
      if (!obj[p] || typeof obj[p] !== "object") obj[p] = {};
      obj = obj[p];
    }
    const leaf = parts[parts.length - 1];
    const r = resolveValue(obj[leaf], v);
    if (r === undefined) delete obj[leaf];
    else obj[leaf] = r;
  }
  return target;
}

/** Strip sentinels out of data for a plain (non-merge) set. */
function plain(data) {
  return mergeInto({}, data);
}

function matches(doc, where = []) {
  return where.every(([field, op, value]) => {
    const v = field.split(".").reduce((o, k) => (o == null ? o : o[k]), doc);
    if (op === "==") return v === value;
    if (op === "!=") return v !== value;
    if (op === "array-contains") return Array.isArray(v) && v.includes(value);
    if (op === "in") return value.includes(v);
    throw new Error(`unsupported where op ${op}`);
  });
}

function sortRows(rows, orderBy) {
  if (!orderBy) return rows;
  const [field, dir = "asc"] = Array.isArray(orderBy) ? orderBy : [orderBy];
  const sign = dir === "desc" ? -1 : 1;
  return rows.sort((a, b) => {
    const x = a[field] ?? "";
    const y = b[field] ?? "";
    return x < y ? -sign : x > y ? sign : 0;
  });
}

// ── local backend ─────────────────────────────────────────────────────────────

export function localBackend({ storage = globalThis.localStorage, user = LOCAL_USER } = {}) {
  // Several tabs (the planner in one, the guest site in another) share one
  // storage key. Each write re-reads storage first so a tab never persists a
  // stale copy over another tab's changes, and the `storage` event pushes
  // other tabs' writes to this tab's watchers.
  const load = () => {
    try {
      return JSON.parse(storage?.getItem(LOCAL_KEY) || "{}");
    } catch {
      return {};
    }
  };
  let db = load();
  const watchers = new Set();
  let quotaWarned = false;

  const persist = () => {
    try {
      storage?.setItem(LOCAL_KEY, JSON.stringify(db));
    } catch (err) {
      if (!quotaWarned) {
        quotaWarned = true;
        console.warn("Browser storage is full; recent changes only live until reload.", err);
      }
    }
  };

  const collRows = (collPath, opts = {}) => {
    const depth = collPath.split("/").length + 1;
    const rows = [];
    for (const [path, data] of Object.entries(db)) {
      if (path.split("/").length === depth && parentOf(path) === collPath && matches(data, opts.where)) {
        rows.push({ ...clone(data), id: lastOf(path) });
      }
    }
    return sortRows(rows, opts.orderBy);
  };

  const emit = (changed) => {
    const parents = new Set(changed.map(parentOf));
    for (const w of [...watchers]) {
      if (w.kind === "doc" && changed.includes(w.path)) {
        w.cb(db[w.path] ? { ...clone(db[w.path]), id: lastOf(w.path) } : null);
      } else if (w.kind === "coll" && parents.has(w.path)) {
        w.cb(collRows(w.path, w.opts));
      }
    }
  };

  const write = (fn) => {
    db = load();
    const changed = fn();
    persist();
    emit(changed);
  };

  const emitAll = () => {
    for (const w of [...watchers]) {
      if (w.kind === "doc") w.cb(db[w.path] ? { ...clone(db[w.path]), id: lastOf(w.path) } : null);
      else w.cb(collRows(w.path, w.opts));
    }
  };
  if (typeof window !== "undefined" && storage === globalThis.localStorage) {
    window.addEventListener("storage", (e) => {
      if (e.key !== LOCAL_KEY && e.key !== null) return;
      db = load();
      emitAll();
    });
  }

  const ops = {
    set(path, data, opts) {
      db[path] = opts?.merge ? mergeInto(clone(db[path]) || {}, data) : plain(data);
      return [path];
    },
    update(path, patch) {
      if (!db[path]) throw Object.assign(new Error(`No document to update: ${path}`), { code: "not-found" });
      db[path] = applyUpdate(clone(db[path]), patch);
      return [path];
    },
    delete(path) {
      delete db[path];
      return [path];
    },
  };

  let current = user;
  const userWatchers = new Set();

  return {
    mode: "local",
    get user() {
      return current;
    },
    onUserChange(cb) {
      userWatchers.add(cb);
      cb(current);
      return () => userWatchers.delete(cb);
    },
    async signInWithGoogle() {
      current = user;
      userWatchers.forEach((cb) => cb(current));
      return current;
    },
    async signOutUser() {
      current = null;
      userWatchers.forEach((cb) => cb(current));
    },

    async getDoc(path) {
      return db[path] ? { ...clone(db[path]), id: lastOf(path) } : null;
    },
    async listColl(collPath, opts) {
      return collRows(collPath, opts);
    },
    async setDoc(path, data, opts) {
      write(() => ops.set(path, data, opts));
    },
    async updateDoc(path, patch) {
      write(() => ops.update(path, patch));
    },
    async addDoc(collPath, data) {
      const id = newId();
      write(() => ops.set(`${collPath}/${id}`, data));
      return id;
    },
    async deleteDoc(path) {
      write(() => ops.delete(path));
    },
    /** ops: [{ type: "set" | "update" | "delete", path, data, merge }] */
    async batch(list) {
      write(() => list.flatMap((op) => ops[op.type](op.path, op.data, { merge: op.merge })));
    },
    watchDoc(path, cb) {
      const w = { kind: "doc", path, cb };
      watchers.add(w);
      cb(db[path] ? { ...clone(db[path]), id: lastOf(path) } : null);
      return () => watchers.delete(w);
    },
    watchColl(collPath, cb, opts = {}) {
      const w = { kind: "coll", path: collPath, cb, opts };
      watchers.add(w);
      cb(collRows(collPath, opts));
      return () => watchers.delete(w);
    },
    /** Test hook: wipe everything. */
    _reset() {
      db = {};
      persist();
    },
  };
}

// ── firebase backend ──────────────────────────────────────────────────────────

export async function firebaseBackend() {
  const [{ initializeApp, getApp, getApps }, authMod, fs] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
    import("firebase/firestore"),
  ]);

  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

  // localStorage ahead of IndexedDB: see Tabby's backend.js for the long story
  // (IndexedDB can be closed under a live session; localStorage cannot).
  let auth;
  try {
    auth = authMod.initializeAuth(app, {
      persistence: [authMod.browserLocalPersistence, authMod.indexedDBLocalPersistence, authMod.inMemoryPersistence],
      popupRedirectResolver: authMod.browserPopupRedirectResolver,
    });
  } catch {
    auth = authMod.getAuth(app);
  }

  let db;
  try {
    db = fs.initializeFirestore(app, {
      localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true,
    });
  } catch {
    db = fs.getFirestore(app);
  }

  if (import.meta.env?.VITE_USE_EMULATORS === "true") {
    try {
      fs.connectFirestoreEmulator(db, "127.0.0.1", 8080);
      authMod.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    } catch {
      /* already connected after HMR */
    }
  }

  const toFs = (value) => {
    if (isOp(value)) {
      if (value.__op === "arrayUnion") return fs.arrayUnion(...value.values);
      if (value.__op === "arrayRemove") return fs.arrayRemove(...value.values);
      if (value.__op === "increment") return fs.increment(value.by);
      return fs.deleteField();
    }
    if (Array.isArray(value)) return value.map(toFs);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toFs(v)]));
    }
    return value;
  };

  const ref = (path) => fs.doc(db, path);
  const snapRow = (snap) => ({ ...snap.data(), id: snap.id });
  const buildQuery = (collPath, opts = {}) => {
    const parts = [fs.collection(db, collPath)];
    for (const [f, op, v] of opts.where || []) parts.push(fs.where(f, op, v));
    return fs.query(...parts);
  };

  authMod.getRedirectResult(auth).catch((err) => console.error("redirect sign-in did not complete", err));

  let current = auth.currentUser;

  return {
    mode: "firebase",
    get user() {
      return auth.currentUser || current;
    },
    onUserChange(cb) {
      return authMod.onAuthStateChanged(auth, (u) => {
        current = u;
        cb(u);
      });
    },
    async signInWithGoogle() {
      const provider = new authMod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      try {
        const res = await authMod.signInWithPopup(auth, provider);
        return res.user;
      } catch (err) {
        if (auth.currentUser) return auth.currentUser;
        if (!POPUP_WONT_WORK.has(err.code)) throw err;
        await authMod.signInWithRedirect(auth, provider);
        return null;
      }
    },
    async signOutUser() {
      await authMod.signOut(auth);
    },

    async getDoc(path) {
      const snap = await fs.getDoc(ref(path));
      return snap.exists() ? snapRow(snap) : null;
    },
    async listColl(collPath, opts) {
      // Sorting happens client-side so no composite indexes are needed.
      const snap = await fs.getDocs(buildQuery(collPath, opts));
      return sortRows(snap.docs.map(snapRow), opts?.orderBy);
    },
    async setDoc(path, data, opts) {
      await fs.setDoc(ref(path), toFs(data), opts?.merge ? { merge: true } : {});
    },
    async updateDoc(path, patch) {
      await fs.updateDoc(ref(path), toFs(patch));
    },
    async addDoc(collPath, data) {
      const r = await fs.addDoc(fs.collection(db, collPath), toFs(data));
      return r.id;
    },
    async deleteDoc(path) {
      await fs.deleteDoc(ref(path));
    },
    async batch(list) {
      // Firestore batches cap at 500 writes.
      for (let i = 0; i < list.length; i += 450) {
        const b = fs.writeBatch(db);
        for (const op of list.slice(i, i + 450)) {
          if (op.type === "set") b.set(ref(op.path), toFs(op.data), op.merge ? { merge: true } : {});
          else if (op.type === "update") b.update(ref(op.path), toFs(op.data));
          else b.delete(ref(op.path));
        }
        await b.commit();
      }
    },
    watchDoc(path, cb, onError) {
      return fs.onSnapshot(
        ref(path),
        (snap) => cb(snap.exists() ? snapRow(snap) : null),
        (err) => {
          console.error(`watch ${path} failed`, err);
          onError ? onError(err) : cb(null);
        }
      );
    },
    watchColl(collPath, cb, opts = {}, onError) {
      return fs.onSnapshot(
        buildQuery(collPath, opts),
        (snap) => cb(sortRows(snap.docs.map(snapRow), opts.orderBy)),
        (err) => {
          console.error(`watch ${collPath} failed`, err);
          onError ? onError(err) : cb([]);
        }
      );
    },
  };
}

// ── selection ─────────────────────────────────────────────────────────────────

if (import.meta.hot) {
  import.meta.hot.accept(() => import.meta.hot.invalidate());
}

let pending = null;

/** One backend per page load. */
export function createBackend() {
  if (!pending) pending = startBackend();
  return pending;
}

async function startBackend() {
  if (!isConfigured) return { backend: localBackend(), reason: "no-config" };
  try {
    return { backend: await firebaseBackend(), reason: null };
  } catch (err) {
    console.error("Firebase failed to start, falling back to this browser only:", err);
    return { backend: localBackend(), reason: "firebase-error" };
  }
}
