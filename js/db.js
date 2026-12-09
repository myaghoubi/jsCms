/* لایه ذخیره‌سازی: IndexedDB (داده اصلی، فایل‌ها، نسخه‌ها) + localStorage (آینه سریع و تنظیمات) */
(function () {
  'use strict';
  const J = (window.JCMS = window.JCMS || {});
  const DB_NAME = 'jcms-db';
  const DB_VER = 1;
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('versions')) db.createObjectStore('versions', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbp = null; reject(req.error); };
    });
    return dbp;
  }

  function tx(store, mode, fn) {
    return open().then(
      (db) =>
        new Promise((resolve, reject) => {
          const t = db.transaction(store, mode);
          const s = t.objectStore(store);
          let out;
          const r = fn(s);
          if (r) r.onsuccess = () => (out = r.result);
          t.oncomplete = () => resolve(out);
          t.onerror = () => reject(t.error);
          t.onabort = () => reject(t.error);
        })
    );
  }

  const idb = {
    get: (s, k) => tx(s, 'readonly', (st) => st.get(k)),
    put: (s, v, k) => tx(s, 'readwrite', (st) => (k === undefined ? st.put(v) : st.put(v, k))),
    del: (s, k) => tx(s, 'readwrite', (st) => st.delete(k)),
    all: (s) => tx(s, 'readonly', (st) => st.getAll()),
    keys: (s) => tx(s, 'readonly', (st) => st.getAllKeys())
  };

  const ls = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v == null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
        return true;
      } catch (e) {
        return false;
      }
    },
    del(k) {
      try {
        localStorage.removeItem(k);
      } catch (e) {}
    },
    keys() {
      const out = [];
      try {
        for (let i = 0; i < localStorage.length; i++) out.push(localStorage.key(i));
      } catch (e) {}
      return out;
    }
  };

  async function wipe() {
    ls.keys().filter((k) => k.startsWith('jcms.')).forEach((k) => ls.del(k));
    try {
      const db = await open();
      db.close();
    } catch (e) {}
    dbp = null;
    await new Promise((res) => {
      const r = indexedDB.deleteDatabase(DB_NAME);
      r.onsuccess = r.onerror = r.onblocked = () => res();
    });
  }

  J.db = { idb, ls, wipe };
})();
