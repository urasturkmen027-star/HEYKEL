import * as auth from './auth.js';
import * as db from './db.js';
import { esc, el, toast, modal, confirmBox, timeAgo, LOGO } from './ui.js';
import { CLAYS } from './materials.js';
import { openEditor } from './editor.js';
import { aiAvailable } from './ai.js';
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
      <a href="#galeri" class="${active === 'galeri' ? 'active' : ''}">Galeri</a>
    </nav>
    <div class="user-chip">
      <span class="name small"><b>${esc(me.displayName)}</b></span>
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
      <div class="error"></div>
      <button class="btn primary" style="width:100%">Hesap oluştur</button>`;
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    try {
      if (mode === 'giris') await auth.login(f.get('u'), f.get('p'));
      else await auth.register({ username: f.get('u'), displayName: f.get('d') || '', password: f.get('p') });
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
async function createSculpture({ name = 'Yeni heykel', preset = 'insan', wire = 'aluminyum', clay = 'terrakota', kind = 'taslak', res = 88, height = 30 } = {}) {
  const id = db.uid();
  const now = Date.now();
  await db.put('sculptures', {
    id, owner: me.username, ownerName: me.displayName, name, kind, resolution: res, realHeightCm: height,
    public: false, forSale: false, price: '', notes: '',
    createdAt: now, updatedAt: now, thumbnail: '',
    ops: [
      { type: 'wireType', wire, t: now },
      { type: 'armature', preset, radius: 0.016, wireType: wire, t: now },
      { type: 'clayType', clay, t: now },
    ],
  });
  return id;
}

export async function newSculptureModal() {
  const state = { preset: 'insan', clay: 'terrakota' };
  const PRE = [['insan', '🧍', 'İnsan'], ['bust', '👤', 'Büst'], ['hayvan', '🐕', 'Hayvan'], ['el', '✋', 'El'], ['bos', '│', 'Boş']];
  const body = el(`<div>
    ${aiAvailable() ? `<div class="ai-box">
      <label for="wish-input">✨ Yapay zekaya yaptır</label>
      <div class="row" style="flex-wrap:nowrap"><input class="input" id="wish-input" name="wish" maxlength="300" placeholder="ör. Oturan bir kedi"><button type="button" class="btn primary" data-aigo>Yap</button></div>
      <div class="small muted" style="margin-top:6px">Yapay zeka iskeleti ve kil kütlelerini kurar, sonra sen şekillendirirsin.</div>
    </div>
    <div class="or"><span>ya da kendin başla</span></div>` : ''}
    <div class="field"><label>Heykelin adı</label><input class="input" name="name" value="Yeni heykel"></div>
    <div class="field"><label>Neyle başlayalım?</label><div class="choices" data-g="preset"></div></div>
    <div class="field"><label>Kil rengi</label><div class="choices" data-g="clay"></div></div>
  </div>`);
  const pbox = body.querySelector('[data-g="preset"]');
  PRE.forEach(([k, ic, name]) => {
    const b = el(`<button type="button" class="choice ${state.preset === k ? 'active' : ''}" style="text-align:center"><b style="font-size:1.6rem">${ic}</b><span>${name}</span></button>`);
    b.onclick = () => { state.preset = k; pbox.querySelectorAll('.choice').forEach((x) => x.classList.remove('active')); b.classList.add('active'); };
    pbox.append(b);
  });
  const cbox = body.querySelector('[data-g="clay"]');
  Object.entries(CLAYS).forEach(([k, c]) => {
    const b = el(`<button type="button" class="choice ${state.clay === k ? 'active' : ''}"><b><i class="swatch" style="background:${c.color}"></i>${esc(c.name)}</b></button>`);
    b.onclick = () => { state.clay = k; cbox.querySelectorAll('.choice').forEach((x) => x.classList.remove('active')); b.classList.add('active'); };
    cbox.append(b);
  });
  const aiGo = body.querySelector('[data-aigo]');
  if (aiGo) {
    const wishIn = body.querySelector('[name=wish]');
    const startAi = async () => {
      const wish = wishIn.value.trim();
      if (!wish) { wishIn.focus(); return; }
      const id = await createSculpture({ name: wish.slice(0, 40), preset: 'bos', clay: state.clay });
      try { sessionStorage.setItem('heykel-ai-' + id, wish); } catch {}
      m.close();
      go('#heykel-' + id);
    };
    aiGo.onclick = startAi;
    wishIn.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); startAi(); } };
  }
  const m = modal({
    title: 'Yeni heykel',
    body,
    actions: [
      { label: 'Vazgeç' },
      {
        label: 'Başla →', primary: true, onClick: async (content) => {
          const name = content.querySelector('[name=name]').value.trim() || 'Adsız heykel';
          const id = await createSculpture({ name, preset: state.preset, clay: state.clay });
          go('#heykel-' + id);
        },
      },
    ],
  });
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
