// store.js — IndexedDB, with a localStorage fallback for locked-down browsers.
// We store categories, not speech: no audio, no transcript text, no real names.

const DB_NAME = "bolkar-bujho";
const DB_VERSION = 1;
const STORES = ["classes", "turns", "meta"];

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in globalThis)) return reject(new Error("no-indexeddb"));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: "id" });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const LS_KEY = "bolkar-bujho-v1";

function lsAll() {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || '{"classes":[],"turns":[],"meta":[]}');
  } catch {
    return { classes: [], turns: [], meta: [] };
  }
}

function lsSave(data) {
  localStorage.setItem(LS_KEY, JSON.stringify(data));
}

async function tx(store, mode, fn) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const os = t.objectStore(store);
      const req = fn(os);
      t.oncomplete = () => resolve(req?.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } catch {
    const data = lsAll();
    const result = fn({
      put: (v) => {
        const i = data[store].findIndex((x) => x.id === v.id);
        if (i >= 0) data[store][i] = v;
        else data[store].push(v);
        lsSave(data);
        return { result: v };
      },
      getAll: () => ({ result: data[store] }),
      delete: (id) => {
        data[store] = data[store].filter((x) => x.id !== id);
        lsSave(data);
        return { result: id };
      },
      clear: () => {
        data[store] = [];
        lsSave(data);
        return { result: true };
      },
      get: (id) => ({ result: data[store].find((x) => x.id === id) }),
    });
    return result?.result;
  }
}

export const store = {
  async get(storeName, id) {
    return tx(storeName, "readonly", (os) => os.get(id));
  },
  async all(storeName) {
    return (await tx(storeName, "readonly", (os) => os.getAll())) || [];
  },
  async put(storeName, value) {
    return tx(storeName, "readwrite", (os) => os.put(value));
  },
  async remove(storeName, id) {
    return tx(storeName, "readwrite", (os) => os.delete(id));
  },
  async clearAll() {
    for (const name of STORES) await tx(name, "readwrite", (os) => os.clear());
    try {
      localStorage.removeItem(LS_KEY);
    } catch {}
  },
  async ensureClass() {
    const classes = await this.all("classes");
    if (classes.length) return classes[0];
    const cls = {
      id: "class-patna-5",
      name: "Patna · Class 5",
      aliases: ["Pooja", "Arjun", "Meena"],
      skill: "subtraction-with-borrowing",
      createdAt: Date.now(),
    };
    await this.put("classes", cls);
    return cls;
  },
};
