/* مدل داده، عملیات روی درخت سایت، ذخیره خودکار، نسخه‌ها، فایل‌ها (blob)، خروجی/ورودی */
(function () {
  'use strict';
  const J = window.JCMS;
  const { idb, ls } = J.db;
  const SCHEMA = window.APP_SCHEMA || 1;

  const state = {
    site: null,
    rev: 0,
    activeTabs: {}, // containerId -> index زبانه فعال (فقط در حافظه)
    preview: false,
    lastAdded: null,
    snapCounter: 0
  };

  const listeners = {};
  function on(ev, fn) {
    (listeners[ev] = listeners[ev] || []).push(fn);
  }
  function emit(ev, arg) {
    (listeners[ev] || []).forEach((fn) => {
      try { fn(arg); } catch (e) { console.error(e); }
    });
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function clone(o) {
    return JSON.parse(JSON.stringify(o));
  }

  function newSite() {
    return {
      schema: SCHEMA,
      name: 'سایت من',
      started: false,
      root: { id: uid(), kind: 'container', dir: 'v', children: [] },
      updated: Date.now()
    };
  }

  /* مهاجرت ساختار داده بین نسخه‌های برنامه */
  function migrate(site) {
    if (!site || typeof site !== 'object') return newSite();
    if (!site.schema) site.schema = 1;
    // نمونه برای آینده:
    // if (site.schema < 2) { ...تغییرات...; site.schema = 2; }
    if (!site.root || site.root.kind !== 'container') site.root = { id: uid(), kind: 'container', dir: 'v', children: [] };
    if (typeof site.started !== 'boolean') site.started = site.root.children.length > 0;
    site.schema = Math.max(site.schema, SCHEMA);
    return site;
  }

  /* ---------- بارگذاری و ذخیره ---------- */
  async function load() {
    let site = null;
    try { site = await idb.get('kv', 'site'); } catch (e) { console.warn('IDB load failed', e); }
    if (!site) site = ls.get('jcms.site', null); // پشتیبان localStorage
    state.site = migrate(site || newSite());
    const meta = ls.get('jcms.meta', {});
    state.rev = meta.rev || 0;
    return state.site;
  }

  let saveTimer = null;
  function schedule() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 350);
  }
  async function persist() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!state.site) return;
    state.site.updated = Date.now();
    try {
      await idb.put('kv', state.site, 'site');
    } catch (e) {
      console.error(e);
      J.ui && J.ui.toast('ذخیره در IndexedDB ناموفق بود');
    }
    ls.set('jcms.site', state.site);
    ls.set('jcms.meta', { rev: state.rev, updated: state.site.updated });
    emit('saved');
  }
  function flush() {
    return saveTimer ? persist() : Promise.resolve();
  }

  function commit() {
    state.rev++;
    state.snapCounter++;
    schedule();
    emit('change');
    if (state.snapCounter >= 25) {
      state.snapCounter = 0;
      saveVersion('ذخیره خودکار', true).catch(() => {});
    }
  }

  /* ---------- عملیات درخت ---------- */
  function walk(node, fn, parent = null, index = 0) {
    fn(node, parent, index);
    if (node.kind === 'container') node.children.forEach((c, i) => walk(c, fn, node, i));
  }
  function find(id) {
    let res = null;
    walk(state.site.root, (n, p, i) => { if (n.id === id) res = { node: n, parent: p, index: i }; });
    return res;
  }
  function sideInfo(side) {
    return { axis: side === 'left' || side === 'right' ? 'h' : 'v', start: side === 'left' || side === 'top' };
  }

  /* درج گره جدید در یکی از چهار طرف یک گره (قلب «نقشه گسترش‌پذیر») */
  function insertAt(targetId, side, newNode) {
    const f = find(targetId);
    if (!f) return false;
    const { axis, start } = sideInfo(side);
    const { node, parent, index } = f;
    if (node.kind === 'container' && node.dir === axis) {
      if (start) node.children.unshift(newNode); else node.children.push(newNode);
    } else if (parent && parent.dir === axis) {
      parent.children.splice(start ? index : index + 1, 0, newNode);
    } else {
      const wrap = { id: uid(), kind: 'container', dir: axis, children: start ? [newNode, node] : [node, newNode] };
      if (parent) parent.children[index] = wrap; else state.site.root = wrap;
    }
    state.lastAdded = newNode.id;
    commit();
    return true;
  }

  function addInto(containerId, newNode) {
    const f = find(containerId);
    if (!f || f.node.kind !== 'container') return false;
    f.node.children.push(newNode);
    if (f.node.dir === 'tabs') state.activeTabs[f.node.id] = f.node.children.length - 1;
    state.lastAdded = newNode.id;
    commit();
    return true;
  }

  /* شروع از صفحه اول (دکمه + وسط صفحه) */
  function heroStart(newNode) {
    const root = state.site.root;
    state.site.started = true;
    if (newNode.kind === 'container') {
      root.dir = newNode.dir;
      state.lastAdded = root.id;
    } else {
      root.children.push(newNode);
      state.lastAdded = newNode.id;
    }
    commit();
  }

  function collapse(container) {
    // کانتینر غیرریشه‌ای با یک فرزند (غیر زبانه‌ای) حذف می‌شود تا ساختار تمیز بماند
    if (!container || container === state.site.root || container.dir === 'tabs') return;
    if (container.children.length !== 1) return;
    const f = find(container.id);
    if (!f || !f.parent) return;
    f.parent.children[f.index] = container.children[0];
  }

  function removeNode(id) {
    const f = find(id);
    if (!f || !f.parent) return false;
    f.parent.children.splice(f.index, 1);
    collapse(f.parent);
    commit();
    return true;
  }

  function moveNode(id, delta) {
    const f = find(id);
    if (!f || !f.parent) return false;
    const to = f.index + delta;
    const arr = f.parent.children;
    if (to < 0 || to >= arr.length) return false;
    const [n] = arr.splice(f.index, 1);
    arr.splice(to, 0, n);
    state.lastAdded = null;
    if (f.parent.dir === 'tabs') state.activeTabs[f.parent.id] = to;
    commit();
    return true;
  }

  function updateNode(id, patch) {
    const f = find(id);
    if (!f) return false;
    Object.assign(f.node, patch);
    Object.keys(patch).forEach((k) => patch[k] === undefined && delete f.node[k]);
    state.lastAdded = null;
    commit();
    return true;
  }

  function setDir(containerId, dir) {
    const f = find(containerId);
    if (!f || f.node.kind !== 'container') return false;
    f.node.dir = dir;
    state.lastAdded = null;
    commit();
    return true;
  }

  function setName(name) {
    state.site.name = name || 'سایت من';
    state.lastAdded = null;
    commit();
  }

  /* ---------- فایل‌ها (Blob در IndexedDB) ---------- */
  const urlCache = new Map(); // id -> Promise<string|null>

  async function putBlob(file) {
    const id = uid();
    await idb.put('blobs', { id, blob: file, name: file.name || 'file', type: file.type || '', size: file.size || 0, ts: Date.now() });
    return id;
  }
  function blobUrl(id) {
    if (!id) return Promise.resolve(null);
    if (!urlCache.has(id)) {
      urlCache.set(
        id,
        idb.get('blobs', id).then((rec) => (rec ? URL.createObjectURL(rec.blob) : null)).catch(() => null)
      );
    }
    return urlCache.get(id);
  }
  function getBlobRec(id) {
    return idb.get('blobs', id);
  }

  function collectBlobIds(obj, set = new Set()) {
    if (Array.isArray(obj)) obj.forEach((o) => collectBlobIds(o, set));
    else if (obj && typeof obj === 'object') {
      for (const k in obj) {
        if (k === 'blobId' && typeof obj[k] === 'string') set.add(obj[k]);
        else collectBlobIds(obj[k], set);
      }
    }
    return set;
  }

  /* پاک‌سازی فایل‌هایی که نه در سایت فعلی و نه در هیچ نسخه‌ای استفاده نمی‌شوند */
  async function gc() {
    const used = collectBlobIds(state.site);
    (await idb.all('versions')).forEach((v) => (v.blobIds || []).forEach((id) => used.add(id)));
    const keys = await idb.keys('blobs');
    let n = 0;
    for (const k of keys) {
      if (!used.has(k)) {
        await idb.del('blobs', k);
        const p = urlCache.get(k);
        if (p) p.then((u) => u && URL.revokeObjectURL(u));
        urlCache.delete(k);
        n++;
      }
    }
    return n;
  }

  /* ---------- نسخه‌های محتوا ---------- */
  async function saveVersion(label, auto = false) {
    await flush();
    const v = {
      id: uid(),
      ts: Date.now(),
      label: label || 'نسخه',
      auto: !!auto,
      rev: state.rev,
      tree: clone(state.site),
      blobIds: [...collectBlobIds(state.site)]
    };
    await idb.put('versions', v);
    if (auto) {
      const autos = (await idb.all('versions')).filter((x) => x.auto).sort((a, b) => b.ts - a.ts);
      for (const old of autos.slice(15)) await idb.del('versions', old.id);
    }
    emit('versions');
    return v;
  }
  async function listVersions() {
    return (await idb.all('versions')).sort((a, b) => b.ts - a.ts);
  }
  async function restoreVersion(id) {
    const v = await idb.get('versions', id);
    if (!v) throw new Error('نسخه پیدا نشد');
    await saveVersion('پیش از بازگردانی', true);
    state.site = migrate(clone(v.tree));
    state.lastAdded = null;
    state.activeTabs = {};
    commit();
    await persist();
  }
  async function deleteVersion(id) {
    await idb.del('versions', id);
    await gc();
    emit('versions');
  }

  /* ---------- خروجی / ورودی ---------- */
  function toDataUrl(blob) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.readAsDataURL(blob);
    });
  }
  async function exportAll() {
    await flush();
    const blobs = {};
    for (const id of collectBlobIds(state.site)) {
      const rec = await idb.get('blobs', id);
      if (rec) blobs[id] = { name: rec.name, type: rec.type, data: await toDataUrl(rec.blob) };
    }
    const payload = { format: 'jcms-export', version: 1, app: window.APP_VERSION, exportedAt: Date.now(), site: state.site, blobs };
    return new Blob([JSON.stringify(payload)], { type: 'application/json' });
  }
  async function importAll(file) {
    const payload = JSON.parse(await file.text());
    if (!payload || payload.format !== 'jcms-export' || !payload.site) throw new Error('فایل معتبر jCms نیست');
    await saveVersion('پیش از ورود اطلاعات', true);
    for (const id in payload.blobs || {}) {
      const b = payload.blobs[id];
      const blob = await (await fetch(b.data)).blob();
      await idb.put('blobs', { id, blob, name: b.name, type: b.type, size: blob.size, ts: Date.now() });
    }
    state.site = migrate(payload.site);
    state.lastAdded = null;
    state.activeTabs = {};
    commit();
    await persist();
  }

  J.store = {
    state, on, emit, uid, clone, load, persist, flush, commit,
    find, walk, insertAt, addInto, heroStart, removeNode, moveNode, updateNode, setDir, setName,
    putBlob, blobUrl, getBlobRec, collectBlobIds, gc,
    saveVersion, listVersions, restoreVersion, deleteVersion,
    exportAll, importAll, newSite, migrate
  };
})();
