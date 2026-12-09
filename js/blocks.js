/* انواع محتوا (Content Types)
   برای افزودن نوع جدید فقط کافی است register({...}) صدا زده شود:
   { id, label, icon, create() -> data, render(data,node) -> Element,
     edit(data) -> { el, collect() -> data|false, mount?(modal), destroy?() } } */
(function () {
  'use strict';
  const J = window.JCMS;
  const { h, toast, fmtSize } = J.ui;
  const types = {};

  function register(def) { types[def.id] = def; }

  /* ---------- کمک‌ها ---------- */
  function fld(label, input, hint) {
    return h('div', { class: 'fld' }, label ? h('label', null, label) : null, input, hint ? h('p', { class: 'hint' }, hint) : null);
  }
  function safeUrl(u) {
    u = String(u || '').trim();
    if (!u) return '#';
    if (/^(https?:|mailto:|tel:|\/|#|\.)/i.test(u)) return u;
    if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return '#'; // طرح‌های ناامن مثل javascript:
    return 'https://' + u;
  }
  function sanitize(html) {
    const doc = new DOMParser().parseFromString(html || '', 'text/html');
    doc.querySelectorAll('script,style,iframe,object,embed,link,meta,base,form,noscript').forEach((n) => n.remove());
    doc.body.querySelectorAll('*').forEach((el) => {
      [...el.attributes].forEach((a) => {
        const n = a.name.toLowerCase();
        const v = a.value.replace(/[\s\u0000-\u001f]/g, '').toLowerCase();
        if (n.startsWith('on')) el.removeAttribute(a.name);
        else if (['href', 'src', 'xlink:href', 'action', 'formaction'].includes(n) && /^(javascript|vbscript|data:text\/html)/.test(v)) el.removeAttribute(a.name);
        else if (n === 'style' && /expression|javascript:/i.test(a.value)) el.removeAttribute(a.name);
      });
      if (el.tagName === 'A' && el.target === '_blank') el.rel = 'noopener noreferrer';
    });
    return doc.body.innerHTML;
  }

  /* انتخاب‌گر تصویر (برای اسلایدر و خبر) — ذخیره در IndexedDB هنگام «ذخیره» */
  function imagePicker(blobId, presetFile) {
    let file = presetFile || null;
    let removed = false;
    let tmp = null;
    const img = h('img', { class: 'thumb', alt: '' });
    const ph = h('div', { class: 'thumb-ph' }, '🖼');
    const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
    function show(url) {
      if (url) { img.src = url; img.hidden = false; ph.hidden = true; } else { img.hidden = true; ph.hidden = false; }
    }
    function setFile(f) {
      file = f; removed = false;
      if (tmp) URL.revokeObjectURL(tmp);
      tmp = f ? URL.createObjectURL(f) : null;
      show(tmp);
    }
    input.addEventListener('change', () => input.files[0] && setFile(input.files[0]));
    const pick = h('button', { class: 'btn sm', type: 'button', onclick: () => input.click() }, 'انتخاب تصویر');
    const del = h('button', { class: 'btn sm', type: 'button', onclick: () => { file = null; removed = true; show(null); } }, 'حذف');
    show(null);
    if (file) setFile(file);
    else if (blobId) J.store.blobUrl(blobId).then(show);
    return {
      el: h('div', { class: 'imgpick' }, img, ph, pick, del, input),
      async get() {
        if (file) return await J.store.putBlob(file);
        return removed ? null : blobId || null;
      },
      pickNow() { input.click(); },
      dispose() { if (tmp) URL.revokeObjectURL(tmp); }
    };
  }

  /* ---------- متن ساده ---------- */
  register({
    id: 'text', label: 'متن ساده', icon: '📝',
    create: () => ({ text: '' }),
    render: (d) => h('div', { class: 'txt', dir: 'auto' }, d.text || ''),
    edit(d) {
      const ta = h('textarea', { rows: 7, placeholder: 'متن را بنویسید…' });
      ta.value = d.text || '';
      return {
        el: fld('متن', ta),
        collect() {
          if (!ta.value.trim()) { toast('متن خالی است'); return false; }
          return { text: ta.value };
        }
      };
    }
  });

  /* ---------- متن پیشرفته (TinyMCE) ---------- */
  const TINY_URL = 'https://cdnjs.cloudflare.com/ajax/libs/tinymce/7.3.0/tinymce.min.js';
  let tinyP = null;
  function loadTiny() {
    if (window.tinymce) return Promise.resolve(window.tinymce);
    if (tinyP) return tinyP;
    tinyP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = TINY_URL;
      s.referrerPolicy = 'origin';
      s.onload = () => (window.tinymce ? res(window.tinymce) : rej(new Error('tinymce')));
      s.onerror = () => { tinyP = null; rej(new Error('load')); };
      document.head.append(s);
    });
    return tinyP;
  }
  let tinySeq = 0;
  register({
    id: 'rich', label: 'متن پیشرفته', icon: '✍️',
    create: () => ({ html: '' }),
    render: (d) => h('div', { class: 'rich', dir: 'auto', html: sanitize(d.html) }),
    edit(d) {
      const id = 'jcms-tiny-' + ++tinySeq;
      const ta = h('textarea', { id, rows: 10 });
      ta.value = d.html || '';
      const note = h('div', { class: 'warn', hidden: true }, 'ویرایشگر TinyMCE بارگذاری نشد (اتصال اینترنت لازم است). تا آن زمان می‌توانید HTML را مستقیم بنویسید.');
      const wrap = h('div', null, note, ta);
      return {
        el: wrap,
        mount() {
          loadTiny().then((tm) => {
            if (!document.getElementById(id)) return;
            tm.init({
              target: ta,
              license_key: 'gpl',
              height: 340,
              menubar: false,
              branding: false,
              promotion: false,
              plugins: 'lists link image table code directionality autolink charmap hr',
              toolbar: 'undo redo | blocks | bold italic underline strikethrough | forecolor backcolor | alignleft aligncenter alignright alignjustify | bullist numlist outdent indent | link image table | ltr rtl | removeformat | code',
              content_style: 'body{font-family:Tahoma,sans-serif;direction:rtl;font-size:15px;line-height:1.7}',
              image_advtab: false,
              paste_data_images: true,
              automatic_uploads: false,
              file_picker_types: 'image',
              file_picker_callback(cb) {
                const inp = document.createElement('input');
                inp.type = 'file'; inp.accept = 'image/*';
                inp.onchange = () => {
                  const f = inp.files[0]; if (!f) return;
                  const r = new FileReader();
                  r.onload = () => cb(r.result, { title: f.name });
                  r.readAsDataURL(f);
                };
                inp.click();
              }
            });
          }).catch(() => { note.hidden = false; });
        },
        collect() {
          const ed = window.tinymce && window.tinymce.get(id);
          const html = ed ? ed.getContent() : ta.value;
          if (!html.replace(/<[^>]*>/g, '').trim() && !/<img/i.test(html)) { toast('متن خالی است'); return false; }
          return { html };
        },
        destroy() {
          const ed = window.tinymce && window.tinymce.get(id);
          if (ed) ed.remove();
        }
      };
    }
  });

  /* ---------- لیست پیوندها ---------- */
  register({
    id: 'links', label: 'فهرست پیوندها', icon: '🔗',
    create: () => ({ items: [{ title: '', url: '' }] }),
    render(d) {
      const ul = h('ul', { class: 'links' });
      (d.items || []).forEach((it) => {
        ul.append(h('li', null, h('a', { href: safeUrl(it.url), target: '_blank', rel: 'noopener noreferrer', dir: 'auto' }, it.title || it.url)));
      });
      return ul;
    },
    edit(d) {
      const rows = (d.items || []).map((x) => ({ ...x }));
      const list = h('div');
      function draw() {
        list.replaceChildren();
        rows.forEach((r, i) => {
          const t = h('input', { type: 'text', placeholder: 'عنوان', value: r.title || '' });
          const u = h('input', { type: 'url', placeholder: 'https://…', value: r.url || '', dir: 'ltr' });
          t.addEventListener('input', () => (r.title = t.value));
          u.addEventListener('input', () => (r.url = u.value));
          list.append(h('div', { class: 'row' }, t, u,
            h('button', { class: 'btn sm', type: 'button', title: 'بالا', onclick: () => { if (i) { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); } } }, '↑'),
            h('button', { class: 'btn sm', type: 'button', title: 'پایین', onclick: () => { if (i < rows.length - 1) { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); } } }, '↓'),
            h('button', { class: 'btn sm danger', type: 'button', title: 'حذف', onclick: () => { rows.splice(i, 1); draw(); } }, '✕')));
        });
      }
      draw();
      return {
        el: h('div', null, list, h('button', { class: 'btn sm', type: 'button', onclick: () => { rows.push({ title: '', url: '' }); draw(); } }, '+ پیوند جدید')),
        collect() {
          const items = rows.filter((r) => (r.url || '').trim()).map((r) => ({ title: (r.title || '').trim(), url: r.url.trim() }));
          if (!items.length) { toast('حداقل یک پیوند وارد کنید'); return false; }
          return { items };
        }
      };
    }
  });

  /* ---------- فایل برای دانلود ---------- */
  function fileIcon(name, type) {
    const e = (name.split('.').pop() || '').toLowerCase();
    if (/^image\//.test(type)) return '🖼';
    if (/^video\//.test(type)) return '🎞';
    if (/^audio\//.test(type)) return '🎵';
    if (e === 'pdf') return '📕';
    if (['zip', 'rar', '7z', 'gz', 'tar'].includes(e)) return '🗜';
    if (['doc', 'docx', 'odt'].includes(e)) return '📘';
    if (['xls', 'xlsx', 'csv', 'ods'].includes(e)) return '📗';
    if (['ppt', 'pptx', 'odp'].includes(e)) return '📙';
    return '📄';
  }
  register({
    id: 'file', label: 'فایل دانلود', icon: '📎',
    create: () => ({ label: '', desc: '', blobId: null, name: '', size: 0, type: '' }),
    render(d) {
      const a = h('a', { class: 'btn primary', href: '#', download: d.name || 'file', 'aria-disabled': 'true' }, '⬇ دانلود');
      if (d.blobId) J.store.blobUrl(d.blobId).then((u) => { if (u) { a.href = u; a.removeAttribute('aria-disabled'); } });
      return h('div', null,
        h('div', { class: 'filecard' },
          h('div', { class: 'fileico' }, fileIcon(d.name || '', d.type || '')),
          h('div', { class: 'fileinfo' }, h('b', { dir: 'auto' }, d.label || d.name), h('small', { dir: 'ltr' }, `${d.name || ''} · ${fmtSize(d.size)}`)),
          a),
        d.desc ? h('p', { class: 'muted', dir: 'auto', style: { margin: '10px 0 0' } }, d.desc) : null);
    },
    edit(d) {
      let file = null;
      const label = h('input', { type: 'text', value: d.label || '', placeholder: 'مثلاً: فرم ثبت‌نام' });
      const desc = h('textarea', { rows: 2, placeholder: 'توضیح کوتاه (اختیاری)' });
      desc.value = d.desc || '';
      const info = h('p', { class: 'hint' }, d.name ? `فایل فعلی: ${d.name} (${fmtSize(d.size)})` : 'هنوز فایلی انتخاب نشده');
      const input = h('input', { type: 'file', onchange: () => { file = input.files[0] || null; if (file) info.textContent = `انتخاب‌شده: ${file.name} (${fmtSize(file.size)})`; } });
      return {
        el: h('div', null, fld('عنوان نمایشی', label), fld('فایل', input, null), info, fld('توضیح', desc)),
        async collect() {
          if (!file && !d.blobId) { toast('یک فایل انتخاب کنید'); return false; }
          if (file) {
            const blobId = await J.store.putBlob(file);
            return { label: label.value.trim(), desc: desc.value.trim(), blobId, name: file.name, size: file.size, type: file.type };
          }
          return { ...d, label: label.value.trim(), desc: desc.value.trim() };
        }
      };
    }
  });

  /* ---------- اسلایدر ---------- */
  register({
    id: 'slider', label: 'اسلایدر', icon: '🖼️',
    create: () => ({ slides: [], autoplay: true, interval: 4 }),
    render(d) {
      const slides = d.slides || [];
      if (!slides.length) return h('p', { class: 'muted' }, 'اسلایدی وجود ندارد');
      const root = h('div', { class: 'slider' });
      const track = h('div', { class: 'track' });
      slides.forEach((s) => {
        const img = h('img', { alt: s.caption || '', draggable: 'false' });
        J.store.blobUrl(s.blobId).then((u) => { if (u) img.src = u; });
        track.append(h('figure', { class: 'slide' }, img, s.caption ? h('figcaption', null, s.caption) : null));
      });
      root.append(track);
      let i = 0;
      const dots = [];
      function go(n) {
        i = (n + slides.length) % slides.length;
        track.style.transform = `translateX(${-i * 100}%)`;
        dots.forEach((b, k) => b.classList.toggle('on', k === i));
      }
      if (slides.length > 1) {
        const dw = h('div', { class: 'dots' });
        slides.forEach((_, k) => { const b = h('button', { type: 'button', 'aria-label': 'اسلاید ' + (k + 1), onclick: () => go(k) }); dots.push(b); dw.append(b); });
        root.append(
          h('button', { class: 'nav prev', type: 'button', 'aria-label': 'قبلی', onclick: () => go(i - 1) }, '‹'),
          h('button', { class: 'nav next', type: 'button', 'aria-label': 'بعدی', onclick: () => go(i + 1) }, '›'), dw);
        let x0 = null;
        root.addEventListener('pointerdown', (e) => (x0 = e.clientX));
        root.addEventListener('pointerup', (e) => {
          if (x0 == null) return;
          const dx = e.clientX - x0; x0 = null;
          if (Math.abs(dx) > 40) go(dx < 0 ? i + 1 : i - 1);
        });
        if (d.autoplay !== false) {
          const iv = setInterval(() => {
            if (!root.isConnected) return clearInterval(iv);
            if (!root.matches(':hover')) go(i + 1);
          }, Math.max(1.5, d.interval || 4) * 1000);
        }
      }
      go(0);
      return root;
    },
    edit(d) {
      const rows = (d.slides || []).map((s) => ({ blobId: s.blobId, caption: s.caption || '', picker: imagePicker(s.blobId) }));
      const list = h('div');
      function draw() {
        list.replaceChildren();
        rows.forEach((r, i) => {
          const cap = h('input', { type: 'text', placeholder: 'توضیح تصویر (اختیاری)', value: r.caption });
          cap.addEventListener('input', () => (r.caption = cap.value));
          list.append(h('div', { class: 'card-row' },
            h('div', { class: 'row' }, r.picker.el),
            h('div', { class: 'row' }, cap,
              h('button', { class: 'btn sm', type: 'button', onclick: () => { if (i) { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); } } }, '↑'),
              h('button', { class: 'btn sm', type: 'button', onclick: () => { if (i < rows.length - 1) { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); } } }, '↓'),
              h('button', { class: 'btn sm danger', type: 'button', onclick: () => { r.picker.dispose(); rows.splice(i, 1); draw(); } }, '✕'))));
        });
      }
      draw();
      const multi = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
      multi.addEventListener('change', () => {
        [...multi.files].forEach((f) => rows.push({ blobId: null, caption: '', picker: imagePicker(null, f) }));
        multi.value = '';
        draw();
      });
      const auto = h('input', { type: 'checkbox' });
      auto.checked = d.autoplay !== false;
      const sec = h('input', { type: 'number', min: 2, max: 30, value: d.interval || 4, style: { width: '80px' } });
      return {
        el: h('div', null, list,
          h('div', { class: 'btn-row', style: { marginBottom: '14px' } }, h('button', { class: 'btn sm', type: 'button', onclick: () => multi.click() }, '+ افزودن تصویر'), multi),
          h('div', { class: 'fld' }, h('label', { class: 'check' }, auto, ' پخش خودکار')),
          h('div', { class: 'fld' }, h('label', null, 'فاصله تغییر اسلاید (ثانیه)'), sec)),
        async collect() {
          const slides = [];
          for (const r of rows) {
            const blobId = await r.picker.get();
            if (blobId) slides.push({ blobId, caption: r.caption.trim() });
          }
          if (!slides.length) { toast('حداقل یک تصویر اضافه کنید'); return false; }
          return { slides, autoplay: auto.checked, interval: Math.min(30, Math.max(2, +sec.value || 4)) };
        },
        destroy() { rows.forEach((r) => r.picker.dispose()); }
      };
    }
  });

  /* ---------- خبر ---------- */
  function today() { return new Date().toISOString().slice(0, 10); }
  register({
    id: 'news', label: 'خبر', icon: '📰',
    create: () => ({ items: [{ title: '', date: today(), summary: '', body: '', blobId: null }] }),
    render(d) {
      const items = [...(d.items || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const wrap = h('div', { class: 'news' });
      items.forEach((it) => {
        const card = h('article', { class: 'news-item' });
        if (it.blobId) {
          const img = h('img', { class: 'news-img', alt: it.title || '', loading: 'lazy' });
          J.store.blobUrl(it.blobId).then((u) => { if (u) img.src = u; else img.remove(); });
          card.append(img);
        }
        const body = h('div', { class: 'news-body' });
        if (it.date) body.append(h('div', { class: 'news-date' }, (() => { try { return new Date(it.date).toLocaleDateString('fa-IR'); } catch (e) { return it.date; } })()));
        body.append(h('h4', { dir: 'auto' }, it.title || ''));
        if (it.summary) body.append(h('p', { dir: 'auto' }, it.summary));
        if (it.body) body.append(h('details', null, h('summary', null, 'ادامه خبر'), h('div', { class: 'txt', dir: 'auto' }, it.body)));
        card.append(body);
        wrap.append(card);
      });
      return wrap;
    },
    edit(d) {
      const rows = (d.items || []).map((x) => ({ ...x, picker: imagePicker(x.blobId) }));
      const list = h('div');
      function draw() {
        list.replaceChildren();
        rows.forEach((r, i) => {
          const t = h('input', { type: 'text', placeholder: 'تیتر خبر', value: r.title || '' });
          const dt = h('input', { type: 'date', value: r.date || today(), style: { maxWidth: '170px' } });
          const sm = h('textarea', { rows: 2, placeholder: 'خلاصه' });
          const bd = h('textarea', { rows: 4, placeholder: 'متن کامل (اختیاری)' });
          sm.value = r.summary || ''; bd.value = r.body || '';
          t.addEventListener('input', () => (r.title = t.value));
          dt.addEventListener('input', () => (r.date = dt.value));
          sm.addEventListener('input', () => (r.summary = sm.value));
          bd.addEventListener('input', () => (r.body = bd.value));
          list.append(h('div', { class: 'card-row' },
            h('div', { class: 'row' }, t, dt, h('button', { class: 'btn sm danger', type: 'button', title: 'حذف خبر', onclick: () => { r.picker.dispose(); rows.splice(i, 1); draw(); } }, '✕')),
            h('div', { class: 'row' }, sm),
            h('div', { class: 'row' }, bd),
            h('div', { class: 'row' }, r.picker.el)));
        });
      }
      draw();
      return {
        el: h('div', null, list, h('button', { class: 'btn sm', type: 'button', onclick: () => { rows.unshift({ title: '', date: today(), summary: '', body: '', blobId: null, picker: imagePicker(null) }); draw(); } }, '+ خبر جدید')),
        async collect() {
          const items = [];
          for (const r of rows) {
            if (!(r.title || '').trim()) continue;
            items.push({ title: r.title.trim(), date: r.date || '', summary: (r.summary || '').trim(), body: (r.body || '').trim(), blobId: await r.picker.get() });
          }
          if (!items.length) { toast('حداقل یک خبر با تیتر وارد کنید'); return false; }
          return { items };
        },
        destroy() { rows.forEach((r) => r.picker.dispose()); }
      };
    }
  });

  /* ---------- ویرایشگر مشترک بلوک‌ها ---------- */
  function openEditor(def, node, onSave) {
    const data = node ? J.store.clone(node.data) : def.create();
    const ed = def.edit(data);
    const titleInput = h('input', { type: 'text', value: (node && node.title) || '', placeholder: 'عنوان (اختیاری — در زبانه‌ها به‌عنوان نام زبانه استفاده می‌شود)' });
    const body = h('div', null, fld('عنوان بلوک', titleInput), ed.el);
    const m = J.ui.modal({
      title: (node ? 'ویرایش: ' : 'افزودن: ') + def.label,
      body, wide: true,
      actions: [
        { label: 'ذخیره', primary: true, async onClick() {
          const nd = await ed.collect();
          if (nd === false) return false;
          onSave({ title: titleInput.value.trim() || undefined, data: nd });
        } },
        { label: 'انصراف' }
      ],
      onClose: () => ed.destroy && ed.destroy()
    });
    if (ed.mount) ed.mount(m);
  }

  /* ساخت بلوک جدید: ویرایشگر باز می‌شود و پس از «ذخیره» گره ساخته و به cb داده می‌شود */
  function create(def, cb) {
    openEditor(def, null, ({ title, data }) => {
      cb({ id: J.store.uid(), kind: 'content', type: def.id, title, data });
    });
  }
  function edit(node) {
    const def = types[node.type];
    if (!def) return;
    openEditor(def, node, ({ title, data }) => J.store.updateNode(node.id, { title, data }));
  }

  J.types = types;
  J.blocks = { register, create, edit, sanitize, safeUrl };
})();
