/* ابزارهای رابط: ساخت DOM، توست، مودال، منوی شعاعی متحرک */
(function () {
  'use strict';
  const J = (window.JCMS = window.JCMS || {});

  function append(el, kids) {
    for (const k of kids.flat(Infinity)) {
      if (k == null || k === false) continue;
      el.append(k.nodeType ? k : document.createTextNode(String(k)));
    }
  }
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
      }
    }
    append(el, kids);
    return el;
  }

  function plusIcon() {
    return h('i', { class: 'pl' });
  }

  function toast(msg) {
    const box = document.getElementById('toasts');
    const t = h('div', { class: 'toast' }, msg);
    box.append(t);
    setTimeout(() => t.remove(), 3300);
  }

  /* ---------- مودال ---------- */
  const modalStack = [];
  function modal({ title, body, actions = [], wide = false, dismissOnBackdrop = false, onClose }) {
    const back = h('div', { class: 'modal-back' });
    const box = h('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
    const api = {
      el: box,
      closed: false,
      close(reason) {
        if (api.closed) return;
        api.closed = true;
        const i = modalStack.indexOf(api);
        if (i >= 0) modalStack.splice(i, 1);
        try { onClose && onClose(reason); } catch (e) { console.error(e); }
        back.classList.add('out');
        setTimeout(() => back.remove(), 200);
      }
    };
    const head = h('div', { class: 'modal-head' }, h('h2', null, title), h('button', { class: 'icon-btn', 'aria-label': 'بستن', onclick: () => api.close('cancel') }, '✕'));
    const bodyEl = h('div', { class: 'modal-body' }, body);
    box.append(head, bodyEl);
    if (actions.length) {
      const foot = h('div', { class: 'modal-foot' });
      actions.forEach((a) => {
        const b = h('button', { class: 'btn ' + (a.primary ? 'primary' : a.danger ? 'danger' : ''), type: 'button' }, a.label);
        b.addEventListener('click', async () => {
          if (b.disabled) return;
          b.disabled = true;
          try {
            const r = a.onClick ? await a.onClick(api) : undefined;
            if (r !== false) api.close(a.primary ? 'save' : 'action');
          } catch (e) {
            console.error(e);
            toast(e.message || 'خطا');
          }
          b.disabled = false;
        });
        foot.append(b);
      });
      box.append(foot);
    }
    back.append(box);
    if (dismissOnBackdrop) {
      let down = false;
      back.addEventListener('mousedown', (e) => (down = e.target === back));
      back.addEventListener('click', (e) => { if (down && e.target === back) api.close('cancel'); });
    }
    document.body.append(back);
    modalStack.push(api);
    return api;
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalStack.length && !document.querySelector('.radial') && !document.querySelector('.tox-dialog')) {
      modalStack[modalStack.length - 1].close('cancel');
    }
  });

  function confirmDialog(message, { ok = 'تأیید', danger = false } = {}) {
    return new Promise((resolve) => {
      let result = false;
      modal({
        title: 'تأیید',
        body: h('p', null, message),
        actions: [{ label: ok, primary: !danger, danger, onClick: () => { result = true; } }, { label: 'انصراف' }],
        onClose: () => resolve(result)
      });
    });
  }
  function promptDialog(label, value = '') {
    return new Promise((resolve) => {
      let result = null;
      const input = h('input', { type: 'text', value });
      const m = modal({
        title: label,
        body: h('div', { class: 'fld' }, input),
        actions: [{ label: 'ذخیره', primary: true, onClick: () => { result = input.value.trim(); } }, { label: 'انصراف' }],
        onClose: () => resolve(result)
      });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { result = input.value.trim(); m.close('save'); } });
      setTimeout(() => { input.focus(); input.select(); }, 60);
    });
  }

  /* ---------- منوی شعاعی ----------
     items: [{id,label,icon(html),group:'layout'|'content'}]
     حلقه داخلی = چیدمان‌ها، حلقه بیرونی = محتواها. آیتم‌ها از محل دکمه + پرواز می‌کنند. */
  function radial(origin, items) {
    return new Promise((resolve) => {
      const ov = h('div', { class: 'radial', role: 'dialog', 'aria-label': 'افزودن' });
      const W = window.innerWidth, H = window.innerHeight, cx = W / 2, cy = H / 2;
      let ox = cx, oy = cy;
      if (origin) {
        const r = origin.getBoundingClientRect();
        ox = r.left + r.width / 2;
        oy = r.top + r.height / 2;
      }
      const lay = items.filter((i) => i.group === 'layout');
      const con = items.filter((i) => i.group !== 'layout');
      const maxR = Math.max(90, Math.min(W, H) / 2 - 58);
      const r2 = Math.min(maxR, Math.max(176, con.length * 29));
      const r1 = Math.max(60, Math.min(r2 - 84, 96));
      const sc = r2 < 150 ? 0.8 : 1; // روی صفحه‌های کوچک آیتم‌ها کوچک‌تر می‌شوند
      const placed = [];
      lay.forEach((it, i) => {
        const a = ((-90 + i * (360 / lay.length)) * Math.PI) / 180;
        placed.push({ it, x: Math.cos(a) * r1, y: Math.sin(a) * r1 });
      });
      const step = 360 / Math.max(con.length, 1);
      con.forEach((it, i) => {
        const a = ((-90 + step / 2 + i * step) * Math.PI) / 180;
        placed.push({ it, x: Math.cos(a) * r2, y: Math.sin(a) * r2 });
      });

      const start = `translate(${ox - cx}px, ${oy - cy}px) scale(.2)`;
      const els = placed.map(({ it }) => {
        const b = h('button', { class: 'ri ' + (it.group === 'layout' ? 'layout' : 'content'), type: 'button', 'aria-label': it.label },
          h('span', { html: it.icon }), h('span', { class: 'lbl' }, it.label));
        b.style.left = cx + 'px';
        b.style.top = cy + 'px';
        b.style.transform = start;
        return b;
      });
      const rc = h('button', { class: 'rc', type: 'button', 'aria-label': 'بستن' }, h('i', { class: 'pl' }));
      rc.style.left = cx + 'px';
      rc.style.top = cy + 'px';
      rc.style.transform = `translate(${ox - cx}px, ${oy - cy}px) scale(.6) rotate(0deg)`;
      const legend = h('div', { class: 'legend' },
        lay.length ? h('span', null, h('i', { style: { background: '#f97316' } }), 'چیدمان') : null,
        h('span', null, h('i', { style: { background: '#fff' } }), 'محتوا'));
      ov.append(...els, rc, legend);
      document.body.append(ov);

      let closed = false;
      function close(picked) {
        if (closed) return;
        closed = true;
        document.removeEventListener('keydown', onKey, true);
        ov.classList.remove('show');
        els.forEach((el, i) => {
          el.style.transitionDelay = (picked ? 0 : (els.length - i) * 12) + 'ms';
          if (picked && placed[i].it === picked) {
            el.style.transform = `translate(${placed[i].x}px, ${placed[i].y}px) scale(${sc * 1.5})`;
          } else {
            el.style.transform = start;
          }
          el.style.opacity = 0;
        });
        rc.style.transform = `translate(${ox - cx}px, ${oy - cy}px) scale(.6) rotate(0deg)`;
        setTimeout(() => { ov.remove(); }, 380);
        setTimeout(() => resolve(picked || null), picked ? 180 : 300);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); }
      }
      document.addEventListener('keydown', onKey, true);
      els.forEach((el, i) => el.addEventListener('click', () => close(placed[i].it)));
      rc.addEventListener('click', () => close(null));
      ov.addEventListener('click', (e) => { if (e.target === ov || e.target === legend) close(null); });

      requestAnimationFrame(() => requestAnimationFrame(() => {
        ov.classList.add('show');
        els.forEach((el, i) => {
          el.style.transitionDelay = i * 45 + 'ms';
          el.style.transform = `translate(${placed[i].x}px, ${placed[i].y}px) scale(${sc})`;
          el.style.opacity = 1;
        });
        rc.style.transform = 'translate(0px, 0px) scale(1) rotate(45deg)';
        if (els[0]) setTimeout(() => els[0].focus({ preventScroll: true }), 400);
      }));
    });
  }

  function fmtSize(n) {
    if (!n && n !== 0) return '';
    const u = ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت'];
    let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i ? n.toFixed(1) : n) + ' ' + u[i];
  }
  function fmtDate(ts) {
    try { return new Date(ts).toLocaleString('fa-IR'); } catch (e) { return String(ts); }
  }

  J.ui = { h, plusIcon, toast, modal, confirmDialog, promptDialog, radial, fmtSize, fmtDate };
})();
