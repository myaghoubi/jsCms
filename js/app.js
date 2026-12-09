/* برنامه اصلی: رندر نقشه، منوها، نسخه‌ها، تنظیمات، PWA */
(function () {
  'use strict';
  const J = window.JCMS;
  const { h, toast, plusIcon } = J.ui;
  const S = J.store;
  const { ls } = J.db;
  const stage = document.getElementById('stage');

  /* ---------- آیکون‌های چیدمان ---------- */
  const svg = (inner) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${inner}</svg>`;
  const ICON = {
    v: svg('<rect x="4" y="3" width="16" height="7" rx="2"/><rect x="4" y="14" width="16" height="7" rx="2"/>'),
    h: svg('<rect x="3" y="4" width="7" height="16" rx="2"/><rect x="14" y="4" width="7" height="16" rx="2"/>'),
    tabs: svg('<path d="M3 9h18v11H3z"/><path d="M3 9V5h6v4"/><path d="M13 9V5h6v4" opacity=".5"/>')
  };
  const LAYOUTS = [
    { id: 'layout:v', dir: 'v', group: 'layout', label: 'عمودی', icon: ICON.v },
    { id: 'layout:h', dir: 'h', group: 'layout', label: 'افقی', icon: ICON.h },
    { id: 'layout:tabs', dir: 'tabs', group: 'layout', label: 'زبانه‌ای', icon: ICON.tabs }
  ];
  const DIR_LABEL = { v: 'عمودی', h: 'افقی', tabs: 'زبانه‌ای' };

  /* ---------- افزودن (منوی شعاعی) ---------- */
  function applyInsert(target, node) {
    if (target.mode === 'hero') S.heroStart(node);
    else if (target.mode === 'into') S.addInto(target.id, node);
    else if (target.mode === 'side') S.insertAt(target.id, target.side, node);
  }
  async function openMenu(origin, target) {
    const items = [
      ...LAYOUTS,
      ...Object.values(J.types).map((t) => ({ id: 'type:' + t.id, group: 'content', label: t.label, icon: `<span>${t.icon}</span>` }))
    ];
    const pick = await J.ui.radial(origin, items);
    if (!pick) return;
    if (pick.id.startsWith('layout:')) {
      applyInsert(target, { id: S.uid(), kind: 'container', dir: pick.dir, children: [] });
    } else {
      J.blocks.create(J.types[pick.id.slice(5)], (node) => applyInsert(target, node));
    }
  }

  /* ---------- رندر ---------- */
  function ibtn(label, content, onclick, extra = '') {
    return h('button', { class: 'ib ' + extra, type: 'button', title: label, 'aria-label': label, onclick: (e) => { e.stopPropagation(); onclick(e); } }, content);
  }
  function tabLabel(c) {
    return c.title || (c.kind === 'content' ? (J.types[c.type] || {}).label : 'چیدمان ' + DIR_LABEL[c.dir]) || 'زبانه';
  }
  function sidesFor(parent, index) {
    if (!parent) return [];
    if (parent.dir === 'v') return [...(index === 0 ? ['top'] : []), 'bottom', 'left', 'right'];
    if (parent.dir === 'h') return [...(index === 0 ? ['left'] : []), 'right', 'top', 'bottom'];
    return ['top', 'right', 'bottom', 'left']; // داخل زبانه: همه‌ی جهت‌ها فقط بسته‌بندی می‌کنند
  }
  const SIDE_TITLE = { top: 'افزودن بالا', bottom: 'افزودن پایین', left: 'افزودن چپ', right: 'افزودن راست' };

  function moveButtons(node, parent) {
    if (!parent || parent.children.length < 2) return [];
    const vertical = parent.dir === 'v';
    return [
      ibtn(vertical ? 'بالاتر' : 'قبلی', vertical ? '▲' : '◀', () => S.moveNode(node.id, -1)),
      ibtn(vertical ? 'پایین‌تر' : 'بعدی', vertical ? '▼' : '▶', () => S.moveNode(node.id, +1))
    ];
  }

  function renderLeaf(node, parent, index) {
    const def = J.types[node.type];
    const el = h('section', { class: 'node leaf', 'data-id': node.id, 'data-type': node.type });
    const body = h('div', { class: 'body' });
    if (node.title && parent && parent.dir !== 'tabs') body.append(h('h3', { class: 'blk-title', dir: 'auto' }, node.title));
    try {
      body.append(def ? def.render(node.data, node) : h('p', { class: 'muted' }, 'نوع محتوای ناشناخته: ' + node.type));
    } catch (e) {
      console.error(e);
      body.append(h('p', { class: 'muted' }, 'خطا در نمایش این بلوک'));
    }
    el.append(body);
    if (!S.state.preview) {
      el.append(h('div', { class: 'tools' },
        ibtn('ویرایش', '✏️', () => J.blocks.edit(node)),
        ...moveButtons(node, parent),
        ibtn('حذف', '🗑', async () => { if (await J.ui.confirmDialog('این بلوک حذف شود؟', { ok: 'حذف', danger: true })) { S.removeNode(node.id); S.gc().catch(() => {}); } }, 'danger')));
      sidesFor(parent, index).forEach((side) => {
        el.append(h('button', {
          class: 'sp sp-' + side, type: 'button', title: SIDE_TITLE[side], 'aria-label': SIDE_TITLE[side],
          onclick: (e) => { e.stopPropagation(); openMenu(e.currentTarget, { mode: 'side', id: node.id, side }); }
        }, plusIcon()));
      });
    }
    return el;
  }

  function slotPlus(node) {
    const b = h('button', { class: 'slot-plus', type: 'button', 'aria-label': 'افزودن' }, plusIcon(), h('small', null, 'افزودن چیدمان یا محتوا'));
    b.addEventListener('click', () => openMenu(b, { mode: 'into', id: node.id }));
    return b;
  }

  function renderTabs(node, el) {
    const kids = node.children;
    let idx = Math.max(0, Math.min(S.state.activeTabs[node.id] || 0, kids.length - 1));
    const bar = h('div', { class: 'tabbar', role: 'tablist' });
    kids.forEach((c, i) => {
      bar.append(h('button', {
        class: 'tab' + (i === idx ? ' active' : ''), role: 'tab', type: 'button', 'aria-selected': i === idx ? 'true' : 'false', dir: 'auto',
        onclick: () => { S.state.activeTabs[node.id] = i; S.state.lastAdded = null; renderSite(); }
      }, tabLabel(c)));
    });
    if (!S.state.preview && kids.length) {
      const add = h('button', { class: 'tab-add', type: 'button', title: 'زبانه جدید', 'aria-label': 'زبانه جدید' }, plusIcon());
      add.addEventListener('click', () => openMenu(add, { mode: 'into', id: node.id }));
      bar.append(add);
    }
    if (kids.length) {
      el.append(bar, h('div', { class: 'tabpane' }, renderNode(kids[idx], node, idx)));
    }
  }

  function renderContainer(node, parent, index) {
    const el = h('div', { class: `node cont cont-${node.dir}`, 'data-id': node.id });
    if (node.dir === 'tabs') renderTabs(node, el);
    else node.children.forEach((c, i) => el.append(renderNode(c, node, i)));
    if (!node.children.length && !S.state.preview) el.append(slotPlus(node));
    if (!S.state.preview) {
      const next = { v: 'h', h: 'tabs', tabs: 'v' }[node.dir];
      const tools = [
        ibtn(`چیدمان: ${DIR_LABEL[node.dir]} (تغییر به ${DIR_LABEL[next]})`, h('span', { html: ICON[node.dir] }), () => S.setDir(node.id, next), 'on')
      ];
      if (parent) {
        tools.push(ibtn('نام (برای زبانه)', '✎', async () => {
          const t = await J.ui.promptDialog('نام این چیدمان (نام زبانه)', node.title || '');
          if (t !== null) S.updateNode(node.id, { title: t || undefined });
        }));
        tools.push(...moveButtons(node, parent));
        tools.push(ibtn('حذف چیدمان', '🗑', async () => {
          if (await J.ui.confirmDialog('این چیدمان و همه‌ی محتوای داخل آن حذف شود؟', { ok: 'حذف', danger: true })) { S.removeNode(node.id); S.gc().catch(() => {}); }
        }, 'danger'));
      }
      el.append(h('div', { class: 'ctools' }, ...tools));
    }
    return el;
  }

  function renderNode(node, parent, index) {
    return node.kind === 'container' ? renderContainer(node, parent, index) : renderLeaf(node, parent, index);
  }

  function heroView() {
    const b = h('button', { class: 'plus-btn hero-btn', type: 'button', 'aria-label': 'شروع' }, plusIcon());
    b.addEventListener('click', () => openMenu(b, { mode: 'hero' }));
    return h('div', { class: 'hero' }, b,
      h('p', { class: 'hero-hint' }, 'برای ساختن سایت روی + بزنید'),
      h('p', { class: 'hero-sub' }, 'چیدمان یا محتوا را انتخاب کنید؛ سایت به‌صورت نقشه در همه‌ی جهت‌ها گسترش می‌یابد'));
  }

  /* FLIP: حرکت نرم گره‌های موجود هنگام گسترش نقشه */
  function captureRects() {
    const m = new Map();
    stage.querySelectorAll('[data-id]').forEach((el) => m.set(el.dataset.id, el.getBoundingClientRect()));
    return m;
  }
  function renderSite() {
    const before = captureRects();
    const sx = stage.scrollLeft, sy = stage.scrollTop;
    const site = S.state.site;
    stage.className = S.state.preview ? 'preview' : 'edit';
    stage.replaceChildren();
    if (!site.started) {
      stage.append(heroView());
    } else {
      stage.append(h('div', { id: 'canvas' }, h('div', { class: 'root-wrap' }, renderNode(site.root, null, 0))));
    }
    stage.scrollLeft = sx;
    stage.scrollTop = sy;

    const added = S.state.lastAdded;
    stage.querySelectorAll('[data-id]').forEach((el) => {
      if (el.dataset.id === added) {
        el.classList.add('enter');
        return;
      }
      const old = before.get(el.dataset.id);
      if (!old || !el.animate) return;
      const now = el.getBoundingClientRect();
      const dx = old.left - now.left, dy = old.top - now.top;
      if (Math.abs(dx) + Math.abs(dy) > 1) {
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    });
    if (added) {
      const el = stage.querySelector(`[data-id="${added}"]`);
      if (el && el.scrollIntoView) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }), 60);
      S.state.lastAdded = null;
    }
    document.getElementById('siteName').value = site.name || '';
  }

  /* ---------- نوار بالا ---------- */
  const btnPreview = document.getElementById('btnPreview');
  btnPreview.addEventListener('click', () => {
    S.state.preview = !S.state.preview;
    S.state.lastAdded = null;
    btnPreview.setAttribute('aria-pressed', S.state.preview);
    btnPreview.querySelector('b').textContent = S.state.preview ? 'ویرایش' : 'پیش‌نمایش';
    renderSite();
  });
  const nameInput = document.getElementById('siteName');
  nameInput.addEventListener('change', () => S.setName(nameInput.value.trim()));
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameInput.blur(); });
  document.getElementById('btnVersions').addEventListener('click', openVersions);
  document.getElementById('btnSettings').addEventListener('click', openSettings);

  /* ---------- نسخه‌های محتوا ---------- */
  async function openVersions() {
    const list = h('div');
    const label = h('input', { type: 'text', placeholder: 'برچسب نسخه (اختیاری)' });
    const addBtn = h('button', { class: 'btn primary', type: 'button' }, 'ذخیره نسخه جدید');
    addBtn.addEventListener('click', async () => {
      await S.saveVersion(label.value.trim() || 'نسخه ' + J.ui.fmtDate(Date.now()), false);
      label.value = '';
      toast('نسخه ذخیره شد');
      refresh();
    });
    async function refresh() {
      const vs = await S.listVersions();
      list.replaceChildren();
      if (!vs.length) list.append(h('p', { class: 'muted' }, 'هنوز نسخه‌ای ذخیره نشده است. با «ذخیره نسخه جدید» از وضعیت فعلی سایت نسخه بگیرید.'));
      vs.forEach((v) => {
        const restore = h('button', { class: 'btn sm', type: 'button' }, 'بازگردانی');
        restore.addEventListener('click', async () => {
          if (!(await J.ui.confirmDialog('سایت به این نسخه برمی‌گردد (وضعیت فعلی هم به‌صورت نسخه خودکار ذخیره می‌شود). ادامه می‌دهید؟', { ok: 'بازگردانی' }))) return;
          await S.restoreVersion(v.id);
          toast('نسخه بازگردانی شد');
          m.close('x');
        });
        const del = h('button', { class: 'btn sm danger', type: 'button' }, '✕');
        del.addEventListener('click', async () => {
          if (!(await J.ui.confirmDialog('این نسخه حذف شود؟', { ok: 'حذف', danger: true }))) return;
          await S.deleteVersion(v.id);
          refresh();
        });
        list.append(h('div', { class: 'ver' },
          h('div', { class: 'meta' }, h('b', null, v.label, h('span', { class: 'badge' + (v.auto ? ' auto' : '') }, v.auto ? 'خودکار' : 'دستی')), h('small', null, J.ui.fmtDate(v.ts))),
          restore, del));
      });
    }
    const m = J.ui.modal({
      title: 'نسخه‌های سایت', wide: true, dismissOnBackdrop: true,
      body: h('div', null, h('div', { class: 'ver-add' }, label, addBtn), list),
      actions: [{ label: 'بستن' }]
    });
    refresh();
  }

  /* ---------- تنظیمات ---------- */
  function applyTheme() {
    const t = ls.get('jcms.settings', { theme: 'auto' }).theme;
    if (t === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', t);
  }
  let deferredInstall = null;
  let swReg = null;

  async function openSettings() {
    const settings = ls.get('jcms.settings', { theme: 'auto' });
    const themeSel = h('select', null,
      h('option', { value: 'auto' }, 'خودکار (سیستم)'), h('option', { value: 'light' }, 'روشن'), h('option', { value: 'dark' }, 'تیره'));
    themeSel.value = settings.theme || 'auto';
    themeSel.addEventListener('change', () => { ls.set('jcms.settings', { ...settings, theme: themeSel.value }); applyTheme(); });

    const usage = h('p', { class: 'hint' }, '…');
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then((e) => { usage.textContent = `فضای استفاده‌شده: ${J.ui.fmtSize(e.usage || 0)} از ${J.ui.fmtSize(e.quota || 0)}`; });
    } else usage.textContent = '';

    const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
    fileIn.addEventListener('change', async () => {
      if (!fileIn.files[0]) return;
      try { await S.importAll(fileIn.files[0]); toast('اطلاعات وارد شد'); m.close('x'); } catch (e) { toast(e.message || 'ورود اطلاعات ناموفق بود'); }
    });

    const verInfo = h('p', null, `نسخه برنامه: `, h('b', { dir: 'ltr' }, 'v' + window.APP_VERSION), ' · ساختار داده: ', h('b', null, String(window.APP_SCHEMA)));
    const upBtn = h('button', { class: 'btn', type: 'button' }, '🔄 بررسی به‌روزرسانی');
    upBtn.addEventListener('click', async () => {
      if (!swReg) return toast('Service Worker فعال نیست');
      await swReg.update().catch(() => {});
      setTimeout(() => { if (!(swReg.waiting || swReg.installing)) toast('برنامه به‌روز است'); }, 1200);
    });
    const changelog = h('ul', { class: 'changelog' });
    (window.APP_CHANGELOG || []).forEach((c) => changelog.append(h('li', null, h('b', { dir: 'ltr' }, 'v' + c.v), ' — ' + c.date, h('ul', null, c.notes.map((n) => h('li', null, n))))));

    const m = J.ui.modal({
      title: 'تنظیمات', wide: true, dismissOnBackdrop: true,
      body: h('div', null,
        h('div', { class: 'sec' }, h('h3', null, 'ظاهر'), h('div', { class: 'fld' }, themeSel)),
        h('div', { class: 'sec' }, h('h3', null, 'داده‌ها'),
          h('div', { class: 'btn-row' },
            h('button', { class: 'btn', type: 'button', onclick: async () => {
              const blob = await S.exportAll();
              const a = h('a', { href: URL.createObjectURL(blob), download: `jcms-${(S.state.site.name || 'site').replace(/[^\w؀-ۿ-]+/g, '_')}-${new Date().toISOString().slice(0, 10)}.json` });
              document.body.append(a); a.click(); a.remove();
            } }, '⬆ خروجی (پشتیبان)'),
            h('button', { class: 'btn', type: 'button', onclick: () => fileIn.click() }, '⬇ ورود از پشتیبان'), fileIn,
            h('button', { class: 'btn', type: 'button', onclick: async () => { const n = await S.gc(); toast(n ? `${n} فایل بلااستفاده پاک شد` : 'فایل بلااستفاده‌ای نبود'); } }, '🧹 پاک‌سازی فایل‌ها'),
            h('button', { class: 'btn', type: 'button', onclick: async () => { if (navigator.storage && navigator.storage.persist) toast((await navigator.storage.persist()) ? 'ذخیره‌سازی دائمی فعال است' : 'مرورگر درخواست را نپذیرفت'); } }, '🔒 ذخیره‌سازی دائمی')),
          usage),
        h('div', { class: 'sec' }, h('h3', null, 'برنامه'), verInfo, upBtn, h('div', { style: { marginTop: '10px' } }, changelog)),
        h('div', { class: 'sec' }, h('h3', null, 'منطقه خطر'),
          h('button', { class: 'btn danger', type: 'button', onclick: async () => {
            if (!(await J.ui.confirmDialog('همه‌ی سایت‌ها، فایل‌ها و نسخه‌ها برای همیشه پاک می‌شود. مطمئنید؟', { ok: 'پاک کردن همه', danger: true }))) return;
            await J.db.wipe();
            location.reload();
          } }, '🗑 پاک کردن همه‌ی داده‌ها'))),
      actions: [{ label: 'بستن' }]
    });
  }

  /* ---------- PWA: ثبت SW، به‌روزرسانی، نصب ---------- */
  function showUpdate(worker) {
    const b = document.getElementById('banner');
    b.hidden = false;
    b.replaceChildren(h('span', null, '🎉 نسخه جدید jCms آماده است'),
      h('button', { class: 'btn primary sm', type: 'button', onclick: async () => { await S.flush(); worker.postMessage('SKIP_WAITING'); b.textContent = 'در حال به‌روزرسانی…'; } }, 'به‌روزرسانی'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => (b.hidden = true) }, 'بعداً'));
  }
  function registerSW() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    navigator.serviceWorker.register('sw.js').then((reg) => {
      swReg = reg;
      if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdate(nw); });
      });
      setInterval(() => reg.update().catch(() => {}), 3600 * 1000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch((e) => console.warn('SW', e));
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) return; reloading = true; location.reload(); });
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    document.getElementById('btnInstall').hidden = false;
  });
  document.getElementById('btnInstall').addEventListener('click', async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice.catch(() => {});
    deferredInstall = null;
    document.getElementById('btnInstall').hidden = true;
  });
  window.addEventListener('appinstalled', () => (document.getElementById('btnInstall').hidden = true));

  /* ---------- راه‌اندازی ---------- */
  async function init() {
    applyTheme();
    await S.load();
    renderSite();
    S.on('change', renderSite);
    // ذخیره فوری هنگام خروج/پنهان شدن صفحه
    document.addEventListener('visibilitychange', () => { if (document.hidden) S.flush(); });
    window.addEventListener('pagehide', () => S.flush());

    // مدیریت نسخه برنامه: اطلاع از به‌روزرسانی‌ها
    const last = ls.get('jcms.appVersion', null);
    if (last && last !== window.APP_VERSION) toast(`jCms به نسخه ${window.APP_VERSION} به‌روز شد`);
    ls.set('jcms.appVersion', window.APP_VERSION);

    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    registerSW();
  }
  init().catch((e) => { console.error(e); toast('خطا در راه‌اندازی: ' + e.message); });

  window.JCMS.debug = { renderSite };
})();
