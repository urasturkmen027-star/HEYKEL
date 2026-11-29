// Basit IndexedDB katmanı: kullanıcılar, heykeller, sınıflar.
// Not: Veriler bu tarayıcıda saklanır. Çok kullanıcılı gerçek bir sistem
// için bu dosya bir sunucu (ör. Firebase / Supabase) ile değiştirilebilir;
// uygulamanın geri kalanı sadece buradaki fonksiyonları kullanır.

const DB_NAME = 'heykel-atolyesi';
const DB_VERSION = 1;
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('users')) db.createObjectStore('users', { keyPath: 'username' });
      if (!db.objectStoreNames.contains('sculptures')) {
        const s = db.createObjectStore('sculptures', { keyPath: 'id' });
        s.createIndex('owner', 'owner');
        s.createIndex('classId', 'classId');
      }
      if (!db.objectStoreNames.contains('classes')) {
        const c = db.createObjectStore('classes', { keyPath: 'id' });
        c.createIndex('code', 'code', { unique: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function wrap(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await openDB();
  return db.transaction(name, mode).objectStore(name);
}

export async function get(name, key) {
  return wrap((await store(name)).get(key));
}
export async function put(name, value) {
  return wrap((await store(name, 'readwrite')).put(value));
}
export async function del(name, key) {
  return wrap((await store(name, 'readwrite')).delete(key));
}
export async function all(name) {
  return wrap((await store(name)).getAll());
}
export async function byIndex(name, index, value) {
  return wrap((await store(name)).index(index).getAll(value));
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
