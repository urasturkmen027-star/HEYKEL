import * as auth from './auth.js';
import * as db from './db.js';
import { esc, el, toast, modal, confirmBox, timeAgo, LOGO } from './ui.js';
import { CLAYS, WIRES } from './materials.js';
import { PRESETS } from './armature.js';
import { openEditor } from './editor.js';
import { openPlayer } from './replay.js';

const app = document.getElementById('app');
let me = null;
let cleanup = null;

export function go(hash) {
  location.hash = hash;
}

async function route() {
  if (cleanup) { try { await cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  me = await auth.currentUser();
  const h = location.hash.replace(/^#\/?/, '');
  const dash = h.indexOf('-');
  const page = dash < 0 ? h : h.slice(0, dash);
  const id = dash < 0 ? '' : h.slice(dash + 1);
  const p = page || (me ? 'panel' : 'giris');
  if (!me && p !== 'giris' && p !== 'kayit') return go('#giris');
  if (me && (p === 'giris' || p === 'kayit')) return go('#panel');
  window.scrollTo(0, 0);
  try {
    if (p === 'giris' || p === 'kayit') return renderAuth(p);
    if (p === 'panel') return renderPanel();
    if (p === 'siniflar') return renderClasses();
    if (p === 'sinif') return renderClass(id);
    if (p === 'galeri') return renderGallery();
    if (p === 'heykel') {
      const s = await db.get('sculptures', id);
      if (!s) return notFound();
      if (s.owner !== me.username) return go('#izle-' + id);
      cleanup = await openEditor(app, s, me);
      return;
    }
    if (p === 'izle') {
      const s = await db.get('sculptures', id);
      if (!s || !(await canView(s))) return notFound();
      app.innerHTML = '';
      app.append(topbar(''));
      cleanup = await openPlayer(app, s, me);
      return;
    }
    notFound();
  } catch (err) {
    console.error(err);
    app.innerHTML = '';
    app.append(topbar(''), el(`<div class="page"><div class="empty">Bir hata oluştu: ${esc(err.message)}</div></div>`));
  }
}

async function canView(s) {
  if (s.owner === me.username || s.public) return true;
  if (s.classId) {
    const c = await db.get('classes', s.classId);
    if (c && (c.teacher === me.username || c.members.includes(me.username))) return true;
  }
  return false;
}

function notFound() {
  app.innerHTML = '';
  app.append(topbar(''), el(`<div class="page"><div class="empty">Sayfa bulunamadı. <a href="#panel">Panele dön</a></div></div>`));
}

export function topbar(active) {
  const bar = el(`<header class="topbar">
    <a class="logo" href="#panel">${LOGO}<span>Heykel Atölyesi</span></a>
    <nav class="nav">
      <a href="#panel" class="${active === 'panel' ? 'active' : ''}">Heykellerim</a>
      <a href="#siniflar" class="${active === 'siniflar' ? 'active' : ''}">Sınıflar</a>
      <a href="#galeri" class="${active === 'galeri' ? 'active' : ''}">Galeri</a>
    </nav>
    <div class="user-chip">
      <span class="name small"><b>${esc(me.displayName)}</b><br><span class="muted">${me.role === 'ogretmen' ? 'Öğretmen' : 'Öğrenci'}</span></span>
      <div class="avatar">${esc(me.displayName[0]?.toUpperCase() || '?')}</div>
      <button class="btn sm ghost" data-logout>Çıkış</button>
    </div>
  </header>`);
  bar.querySelector('[data-logout]').onclick = () => { auth.logout(); go('#giris'); };
  return bar;
}

// ---------- Giriş / Kayıt ----------
function renderAuth(mode) {
  app.innerHTML = '';
  const v = el(`<div class="auth">
    <div class="auth-art">
      <div class="logo" style="color:#fff">${LOGO}<span>Heykel Atölyesi</span></div>
      <div>
        <h1>Heykelini önce burada yap.</h1>
        <p style="font-size:1.1rem;opacity:.9">Gerçek atölyedeki gibi: önce tel iskeleti kur, sonra kilini seç ve şekillendir.</p>
        <ul>
          <li>Demir, alüminyum, bakır tel ile iskelet</li>
          <li>Terrakota, plastilin, polimer kil ve daha fazlası</li>
          <li>Her yapım aşaması kaydedilir, baştan izlenebilir</li>
          <li>3B yazıcı için STL dosyası indir</li>
          <li>Sınıf oluştur, ödev ver, öğrencilerin heykellerini gör</li>
        </ul>
      </div>
      <p class="small" style="opacity:.7">Gerçek heykel için taslak ya da tamamen dijital heykel.</p>
    </div>
    <div class="auth-form"><div class="card">
      <div class="tabs"><button data-m="giris">Giriş yap</button><button data-m="kayit">Kayıt ol</button></div>
      <form novalidate></form>
    </div></div>
  </div>`);
  app.append(v);
  const form = v.querySelector('form');
  v.querySelectorAll('.tabs button').forEach((b) => {
    b.classList.toggle('active', b.dataset.m === mode);
    b.onclick = () => go('#' + b.dataset.m);
  });
  if (mode === 'giris') {
    form.innerHTML = `
      <div class="field"><label>Kullanıcı adı</label><input class="input" name="u" autocomplete="username" required></div>
      <div class="field"><label>Şifre</label><input class="input" name="p" type="password" autocomplete="current-password" required></div>
      <div class="error"></div>
      <button class="btn primary" style="width:100%">Giriş yap</button>
      <p class="small muted" style="text-align:center">Hesabın yok mu? <a href="#kayit">Kayıt ol</a></p>`;
  } else {
    form.innerHTML = `
      <div class="field"><label>Ad soyad</label><input class="input" name="d" autocomplete="name"></div>
      <div class="field"><label>Kullanıcı adı</label><input class="input" name="u" autocomplete="username" placeholder="ör. ayse_kaya" required><span class="small muted">3-20 karakter, boşluksuz. Harf, rakam ve _ . - kullanılabilir.</span></div>
      <div class="field"><label>Şifre (en az 6 karakter)</label><input class="input" name="p" type="password" autocomplete="new-password" required></div>
      <div class="field"><label>Hesap türü</label>
        <div class="roles">
          <label><input type="radio" name="r" value="ogrenci" checked><span>🎨 Öğrenci / Sanatçı</span></label>
          <label><input type="radio" name="r" value="ogretmen"><span>🏫 Öğretmen</span></label>
        </div>
      </div>
      <div class="error"></div>
      <button class="btn primary" style="width:100%">Hesap oluştur</button>`;
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    try {
      if (mode === 'giris') await auth.login(f.get('u'), f.get('p'));
      else await auth.register({ username: f.get('u'), displayName: f.get('d') || '', password: f.get('p'), role: f.get('r') });
      go('#panel');
    } catch (err) {
      form.querySelector('.error').textContent = err.message;
    }
  };
}

// ---------- Panel ----------
async function renderPanel() {
  const list = (await db.byIndex('sculptures', 'owner', me.username)).sort((a, b) => b.updatedAt - a.updatedAt);
  app.innerHTML = '';
  app.append(topbar('panel'));
  const page = el(`<div class="page">
    <div class="row between section" style="margin-bottom:20px">
      <div><h1>Merhaba, ${esc(me.displayName)}</h1><p class="muted" style="margin:0">Yeni bir heykele başla ya da kaldığın yerden devam et.</p></div>
      <button class="btn primary" data-new>＋ Yeni heykel</button>
    </div>
    <div data-welcome></div>
    <div class="grid"></div>
  </div>`);
  app.append(page);
  let tutSeen = false;
  try { tutSeen = localStorage.getItem('heykel-ogretici') === '1'; } catch {}
  if (!list.length || !tutSeen) {
    const w = el(`<div class="welcome">
      <div>
        <h2>İlk heykelini birlikte yapalım</h2>
        <p style="margin:0 0 14px;opacity:.9">Adım adım öğretici sana her şeyi ekranda gösterir. Yaklaşık 3 dakika sürer.</p>
        <button class="btn" data-tutstart>▶ Öğreticiyle başla</button>
      </div>
      <ol>
        <li>Tel iskeleti bük</li>
        <li>İskeleti kille sar</li>
        <li>Kil ekle, şekillendir, yumuşat</li>
        <li>Kaydet, 3B yazıcı için indir</li>
      </ol>
    </div>`);
    w.querySelector('[data-tutstart]').onclick = async () => {
      try { localStorage.removeItem('heykel-ogretici'); } catch {}
      const id = await createSculpture({ name: 'İlk heykelim', preset: 'insan' });
      go('#heykel-' + id);
    };
    page.querySelector('[data-welcome]').append(w);
  }
  const grid = page.querySelector('.grid');
  const nc = el(`<button class="new-card"><div style="text-align:center"><div style="font-size:2.4rem">＋</div>Yeni heykel</div></button>`);
  nc.onclick = () => newSculptureModal();
  grid.append(nc);
  page.querySelector('[data-new]').onclick = () => newSculptureModal();
  for (const s of list) grid.append(sculptureCard(s, true, renderPanel));
}

export function sculptureCard(s, own, refresh) {
  const c = el(`<div class="sc-card">
    <div class="thumb" ${s.thumbnail ? `style="background-image:url(${s.thumbnail})"` : ''}>${s.thumbnail ? '' : '🗿'}</div>
    <div class="body">
      <div class="title">${esc(s.name)}</div>
      <div class="row" style="gap:4px">
        <span class="badge ${s.kind === 'taslak' ? 'accent' : ''}">${s.kind === 'taslak' ? 'Gerçek heykel taslağı' : 'Dijital heykel'}</span>
        ${s.public ? '<span class="badge ok">Galeride</span>' : ''}
        ${s.forSale ? `<span class="badge ok">Satılık ${s.price ? esc(s.price) + ' ₺' : ''}</span>` : ''}
      </div>
      <div class="small muted">${own ? '' : 'Sanatçı: <b>' + esc(s.ownerName || s.owner) + '</b> · '}${(s.ops?.length || 0)} adım · ${timeAgo(s.updatedAt)}</div>
      <div class="actions"></div>
    </div></div>`);
  const actions = c.querySelector('.actions');
  const open = own ? '#heykel-' + s.id : '#izle-' + s.id;
  c.querySelector('.thumb').onclick = () => go(open);
  if (own) {
    actions.append(btn('Düzenle', () => go('#heykel-' + s.id), 'primary'));
    actions.append(btn('▶ Yapımını izle', () => go('#izle-' + s.id)));
    actions.append(btn('Sil', async () => {
      if (await confirmBox(`"${s.name}" silinsin mi? Bu geri alınamaz.`, 'Sil')) { await db.del('sculptures', s.id); refresh?.(); }
    }, 'danger ghost'));
  } else {
    actions.append(btn('▶ Yapımını izle', () => go('#izle-' + s.id), 'primary'));
  }
  return c;
}

function btn(label, onClick, cls = '') {
  const b = el(`<button class="btn sm ${cls}">${esc(label)}</button>`);
  b.onclick = onClick;
  return b;
}

// ---------- Yeni heykel ----------
async function createSculpture({ name = 'Yeni heykel', preset = 'insan', wire = 'aluminyum', clay = 'terrakota', kind = 'taslak', res = 88, height = 30, classId = '', assignmentId = '' } = {}) {
  const id = db.uid();
  const now = Date.now();
  await db.put('sculptures', {
    id, owner: me.username, ownerName: me.displayName, name, kind, resolution: res, realHeightCm: height,
    classId, assignmentId, public: false, forSale: false, price: '', notes: '',
    createdAt: now, updatedAt: now, thumbnail: '',
    ops: [
      { type: 'wireType', wire, t: now },
      { type: 'armature', preset, radius: 0.016, wireType: wire, t: now },
      { type: 'clayType', clay, t: now },
    ],
  });
  return id;
}

export async function newSculptureModal(preset = {}) {
  const classes = (await db.all('classes')).filter((c) => c.members.includes(me.username) || c.teacher === me.username);
  const state = { preset: 'insan', wire: 'aluminyum', clay: 'terrakota', kind: 'taslak', res: 88, classId: preset.classId || '', assignmentId: preset.assignmentId || '' };
  const body = el(`<div>
    <div class="two">
      <div class="field"><label>Heykelin adı</label><input class="input" name="name" value="Yeni heykel"></div>
      <div class="field"><label>Tür</label>
        <select class="input" name="kind">
          <option value="taslak">Gerçek heykel için taslak</option>
          <option value="dijital">Dijital heykel (3B baskı)</option>
        </select></div>
    </div>
    <div class="field"><label>1. Adım: İskelet (armatür) şablonu — her heykel iskeletle başlar</label><div class="choices" data-g="preset"></div></div>
    <div class="field"><label>İskelet teli</label><div class="choices" data-g="wire"></div></div>
    <div class="field"><label>Kil türü</label><div class="choices" data-g="clay"></div></div>
    <div class="two">
      <div class="field"><label>Gerçek yükseklik (cm)</label><input class="input" type="number" name="height" min="2" max="400" value="30"></div>
      <div class="field"><label>Detay seviyesi</label>
        <select class="input" name="res">
          <option value="64">Düşük (hızlı)</option>
          <option value="88" selected>Orta</option>
          <option value="112">Yüksek (daha fazla detay, yavaş)</option>
        </select></div>
    </div>
    ${classes.length ? `<div class="two">
      <div class="field"><label>Sınıf (isteğe bağlı)</label><select class="input" name="classId"><option value="">— Yok —</option>
        ${classes.map((c) => `<option value="${c.id}" ${c.id === state.classId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Ödev</label><select class="input" name="assignmentId"></select></div>
    </div>` : ''}
    <div class="error"></div>
  </div>`);
  const groups = {
    preset: Object.entries(PRESETS).map(([k, p]) => [k, p.name, p.desc, null]),
    wire: Object.entries(WIRES).map(([k, w]) => [k, w.name, w.desc, w.color]),
    clay: Object.entries(CLAYS).map(([k, c]) => [k, c.name, c.desc, c.color]),
  };
  for (const [g, items] of Object.entries(groups)) {
    const box = body.querySelector(`[data-g="${g}"]`);
    items.forEach(([k, name, desc, color]) => {
      const b = el(`<button type="button" class="choice ${state[g] === k ? 'active' : ''}"><b>${color ? `<i class="swatch" style="background:${color}"></i>` : ''}${esc(name)}</b><span>${esc(desc)}</span></button>`);
      b.onclick = () => { state[g] = k; box.querySelectorAll('.choice').forEach((x) => x.classList.remove('active')); b.classList.add('active'); };
      box.append(b);
    });
  }
  const clsSel = body.querySelector('[name=classId]');
  const asgSel = body.querySelector('[name=assignmentId]');
  const fillAsg = () => {
    if (!asgSel) return;
    const c = classes.find((x) => x.id === clsSel.value);
    asgSel.innerHTML = '<option value="">— Serbest çalışma —</option>' + (c?.assignments || []).map((a) => `<option value="${a.id}" ${a.id === state.assignmentId ? 'selected' : ''}>${esc(a.title)}</option>`).join('');
  };
  if (clsSel) { clsSel.onchange = fillAsg; fillAsg(); }

  modal({
    title: 'Yeni heykel',
    body,
    wide: true,
    actions: [
      { label: 'Vazgeç' },
      {
        label: 'Atölyeye geç →', primary: true, onClick: async (content) => {
          const name = content.querySelector('[name=name]').value.trim() || 'Adsız heykel';
          const id = db.uid();
          const now = Date.now();
          const s = {
            id, owner: me.username, ownerName: me.displayName, name,
            kind: content.querySelector('[name=kind]').value,
            resolution: +content.querySelector('[name=res]').value,
            realHeightCm: +content.querySelector('[name=height]').value || 30,
            classId: clsSel?.value || '', assignmentId: asgSel?.value || '',
            public: false, forSale: false, price: '', notes: '',
            createdAt: now, updatedAt: now, thumbnail: '',
            ops: [
              { type: 'wireType', wire: state.wire, t: now },
              { type: 'armature', preset: state.preset, radius: 0.016, wireType: state.wire, t: now },
              { type: 'clayType', clay: state.clay, t: now },
            ],
          };
          await db.put('sculptures', s);
          go('#heykel-' + id);
        },
      },
    ],
  });
}

// ---------- Sınıflar ----------
function classCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

async function renderClasses() {
  const classes = (await db.all('classes')).filter((c) => c.teacher === me.username || c.members.includes(me.username));
  app.innerHTML = '';
  app.append(topbar('siniflar'));
  const page = el(`<div class="page">
    <div class="row between" style="margin-bottom:20px">
      <div><h1>Sınıflar</h1><p class="muted" style="margin:0">${me.role === 'ogretmen' ? 'Sınıf oluştur, kodu öğrencilerinle paylaş, ödev ver.' : 'Öğretmeninin verdiği kodla bir sınıfa katıl.'}</p></div>
      <div class="row">
        <button class="btn" data-join>Koda göre katıl</button>
        ${me.role === 'ogretmen' ? '<button class="btn primary" data-create>＋ Sınıf oluştur</button>' : ''}
      </div>
    </div>
    <div class="list"></div>
  </div>`);
  app.append(page);
  const list = page.querySelector('.list');
  if (!classes.length) list.append(el(`<div class="empty">Henüz bir sınıfın yok.</div>`));
  for (const c of classes) {
    const item = el(`<div class="list-item">
      <div class="grow"><b>${esc(c.name)}</b><div class="small muted">${c.teacher === me.username ? 'Öğretmeni sensin' : 'Öğretmen: ' + esc(c.teacherName)} · ${c.members.length} öğrenci · ${(c.assignments || []).length} ödev</div></div>
      ${c.teacher === me.username ? `<span class="code">${c.code}</span>` : ''}
      <a class="btn sm primary" href="#sinif-${c.id}">Aç</a>
    </div>`);
    list.append(item);
  }
  page.querySelector('[data-join]').onclick = () => modal({
    title: 'Sınıfa katıl',
    body: `<div class="field"><label>Sınıf kodu</label><input class="input" name="code" placeholder="ör. K7M2QX" style="text-transform:uppercase"></div><div class="error"></div>`,
    actions: [{ label: 'Vazgeç' }, {
      label: 'Katıl', primary: true, onClick: async (ct) => {
        const code = ct.querySelector('[name=code]').value.trim().toUpperCase();
        const c = (await db.all('classes')).find((x) => x.code === code);
        if (!c) throw new Error('Bu koda sahip sınıf bulunamadı.');
        if (c.teacher === me.username) throw new Error('Bu sınıfın öğretmeni zaten sensin.');
        if (!c.members.includes(me.username)) c.members.push(me.username);
        await db.put('classes', c);
        toast(`"${c.name}" sınıfına katıldın`);
        go('#sinif-' + c.id);
      },
    }],
  });
  const cr = page.querySelector('[data-create]');
  if (cr) cr.onclick = () => modal({
    title: 'Sınıf oluştur',
    body: `<div class="field"><label>Sınıf adı</label><input class="input" name="n" placeholder="ör. 9-A Görsel Sanatlar"></div>
      <div class="field"><label>Açıklama</label><textarea class="input" name="d" rows="3"></textarea></div><div class="error"></div>`,
    actions: [{ label: 'Vazgeç' }, {
      label: 'Oluştur', primary: true, onClick: async (ct) => {
        const name = ct.querySelector('[name=n]').value.trim();
        if (!name) throw new Error('Sınıf adı gerekli.');
        let code = classCode();
        const existing = new Set((await db.all('classes')).map((x) => x.code));
        while (existing.has(code)) code = classCode();
        const c = { id: db.uid(), name, desc: ct.querySelector('[name=d]').value.trim(), code, teacher: me.username, teacherName: me.displayName, members: [], assignments: [], createdAt: Date.now() };
        await db.put('classes', c);
        go('#sinif-' + c.id);
      },
    }],
  });
}

async function renderClass(id) {
  const c = await db.get('classes', id);
  if (!c || !(c.teacher === me.username || c.members.includes(me.username))) return notFound();
  const isTeacher = c.teacher === me.username;
  const sculptures = await db.byIndex('sculptures', 'classId', id);
  const members = await Promise.all(c.members.map((u) => auth.getUser(u)));
  app.innerHTML = '';
  app.append(topbar('siniflar'));
  const page = el(`<div class="page">
    <a href="#siniflar" class="small">← Sınıflar</a>
    <div class="row between" style="margin:10px 0 20px">
      <div><h1>${esc(c.name)}</h1><p class="muted" style="margin:0">${esc(c.desc || '')}</p></div>
      <div class="row">
        ${isTeacher ? `<span class="small muted">Katılım kodu:</span> <span class="code" style="font-size:1.2rem">${c.code}</span>` : `<span class="muted">Öğretmen: <b>${esc(c.teacherName)}</b></span>`}
      </div>
    </div>
    <div class="section"><div class="row between"><h2>Ödevler</h2>
      <div class="row">${isTeacher ? '<button class="btn sm primary" data-asg>＋ Ödev ver</button>' : ''}<button class="btn sm" data-newsc>＋ Bu sınıfta heykel başlat</button></div></div>
      <div class="list" data-asgs></div></div>
    <div class="section"><h2>Sınıfın heykelleri</h2><div class="grid" data-scs></div></div>
    <div class="section"><h2>Öğrenciler (${members.length})</h2><div class="list" data-mem></div></div>
    ${isTeacher ? '<button class="btn danger" data-delclass>Sınıfı sil</button>' : '<button class="btn danger" data-leave>Sınıftan ayrıl</button>'}
  </div>`);
  app.append(page);
  const asgs = page.querySelector('[data-asgs]');
  if (!(c.assignments || []).length) asgs.append(el(`<div class="empty">Henüz ödev yok.</div>`));
  (c.assignments || []).slice().reverse().forEach((a) => {
    const subs = sculptures.filter((s) => s.assignmentId === a.id);
    const mine = subs.find((s) => s.owner === me.username);
    const it = el(`<div class="list-item"><div class="grow"><b>${esc(a.title)}</b>
      <div class="small muted">${esc(a.desc || '')}${a.due ? ' · Son tarih: ' + esc(new Date(a.due).toLocaleDateString('tr-TR')) : ''}</div>
      <div class="small">${isTeacher ? `${subs.length} / ${members.length} öğrenci başladı` : mine ? '✅ Bu ödev için heykelin var' : '⏳ Henüz başlamadın'}</div></div></div>`);
    if (!isTeacher) {
      it.append(mine ? btn('Heykelimi aç', () => go('#heykel-' + mine.id), 'primary') : btn('Ödeve başla', () => newSculptureModal({ classId: c.id, assignmentId: a.id }), 'primary'));
    } else {
      it.append(btn('Sil', async () => {
        if (!(await confirmBox('Ödev silinsin mi?', 'Sil'))) return;
        c.assignments = c.assignments.filter((x) => x.id !== a.id);
        await db.put('classes', c); renderClass(id);
      }, 'ghost danger'));
    }
    asgs.append(it);
  });
  const scs = page.querySelector('[data-scs]');
  if (!sculptures.length) scs.append(el(`<div class="empty">Bu sınıfa ait heykel yok.</div>`));
  sculptures.sort((a, b) => b.updatedAt - a.updatedAt).forEach((s) => {
    const card = sculptureCard(s, s.owner === me.username, () => renderClass(id));
    const a = (c.assignments || []).find((x) => x.id === s.assignmentId);
    if (a) card.querySelector('.body .row').append(el(`<span class="badge">${esc(a.title)}</span>`));
    scs.append(card);
  });
  const mem = page.querySelector('[data-mem]');
  if (!members.length) mem.append(el(`<div class="empty">Henüz öğrenci katılmadı. ${isTeacher ? 'Kodu paylaş: <span class="code">' + c.code + '</span>' : ''}</div>`));
  members.filter(Boolean).forEach((u) => {
    const n = sculptures.filter((s) => s.owner === u.username).length;
    const it = el(`<div class="list-item"><div class="avatar">${esc(u.displayName[0]?.toUpperCase())}</div><div class="grow"><b>${esc(u.displayName)}</b> <span class="small muted">@${esc(u.username)} · ${n} heykel</span></div></div>`);
    if (isTeacher) it.append(btn('Çıkar', async () => {
      if (!(await confirmBox(`${u.displayName} sınıftan çıkarılsın mı?`, 'Çıkar'))) return;
      c.members = c.members.filter((x) => x !== u.username); await db.put('classes', c); renderClass(id);
    }, 'ghost danger'));
    mem.append(it);
  });
  page.querySelector('[data-newsc]').onclick = () => newSculptureModal({ classId: c.id });
  const asgBtn = page.querySelector('[data-asg]');
  if (asgBtn) asgBtn.onclick = () => modal({
    title: 'Ödev ver',
    body: `<div class="field"><label>Başlık</label><input class="input" name="t" placeholder="ör. Tel iskeletle ayakta figür"></div>
      <div class="field"><label>Açıklama</label><textarea class="input" name="d" rows="3" placeholder="Önce iskeleti kur, sonra kaba formu çalış..."></textarea></div>
      <div class="field"><label>Son tarih</label><input class="input" type="date" name="due"></div><div class="error"></div>`,
    actions: [{ label: 'Vazgeç' }, {
      label: 'Ödevi yayınla', primary: true, onClick: async (ct) => {
        const title = ct.querySelector('[name=t]').value.trim();
        if (!title) throw new Error('Başlık gerekli.');
        c.assignments = c.assignments || [];
        c.assignments.push({ id: db.uid(), title, desc: ct.querySelector('[name=d]').value.trim(), due: ct.querySelector('[name=due]').value || '', createdAt: Date.now() });
        await db.put('classes', c); renderClass(id);
      },
    }],
  });
  const del = page.querySelector('[data-delclass]');
  if (del) del.onclick = async () => {
    if (!(await confirmBox('Sınıf silinsin mi? Heykeller silinmez.', 'Sil'))) return;
    await db.del('classes', c.id); go('#siniflar');
  };
  const leave = page.querySelector('[data-leave]');
  if (leave) leave.onclick = async () => {
    if (!(await confirmBox('Sınıftan ayrılmak istiyor musun?', 'Ayrıl'))) return;
    c.members = c.members.filter((x) => x !== me.username); await db.put('classes', c); go('#siniflar');
  };
}

// ---------- Galeri ----------
async function renderGallery() {
  const list = (await db.all('sculptures')).filter((s) => s.public).sort((a, b) => b.updatedAt - a.updatedAt);
  app.innerHTML = '';
  app.append(topbar('galeri'));
  const page = el(`<div class="page">
    <h1>Galeri</h1>
    <p class="muted">Sanatçıların paylaştığı heykeller. Satılık olanlar işaretlidir; yapım aşamalarını baştan izleyebilirsin.</p>
    <div class="row" style="margin-bottom:16px">
      <button class="btn sm primary" data-f="all">Tümü</button>
      <button class="btn sm" data-f="sale">Satılık</button>
      <button class="btn sm" data-f="taslak">Taslaklar</button>
      <button class="btn sm" data-f="dijital">Dijital</button>
    </div>
    <div class="grid"></div></div>`);
  app.append(page);
  const grid = page.querySelector('.grid');
  const show = (f) => {
    grid.innerHTML = '';
    page.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('primary', b.dataset.f === f));
    const items = list.filter((s) => f === 'all' || (f === 'sale' ? s.forSale : s.kind === f));
    if (!items.length) grid.append(el(`<div class="empty">Burada henüz heykel yok. Bir heykelini düzenleyicideki <b>Ayarlar</b> bölümünden galeride paylaşabilirsin.</div>`));
    items.forEach((s) => grid.append(sculptureCard(s, s.owner === me.username, renderGallery)));
  };
  page.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => show(b.dataset.f)));
  show('all');
}

window.addEventListener('hashchange', route);
route();
