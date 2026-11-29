// Küçük arayüz yardımcıları
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

let toastTimer;
export function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

// Basit modal. render(content, close) içeriği doldurur.
export function modal({ title, body, actions = [], wide = false, onOpen }) {
  const back = el(`<div class="modal-back"><div class="modal" ${wide ? 'style="max-width:820px"' : ''}>
    <header><h2>${esc(title)}</h2><button class="btn ghost" data-x aria-label="Kapat">✕</button></header>
    <div class="content"></div><footer></footer></div></div>`);
  const content = back.querySelector('.content');
  if (typeof body === 'string') content.innerHTML = body; else content.append(body);
  const footer = back.querySelector('footer');
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  back.querySelector('[data-x]').onclick = close;
  actions.forEach((a) => {
    const b = el(`<button class="btn ${a.primary ? 'primary' : ''} ${a.danger ? 'danger' : ''}">${esc(a.label)}</button>`);
    b.onclick = async () => {
      try {
        const r = await a.onClick?.(content, close);
        if (r !== false) close();
      } catch (err) {
        const e = content.querySelector('.error');
        if (e) e.textContent = err.message; else toast(err.message);
      }
    };
    footer.append(b);
  });
  if (!actions.length) footer.remove();
  document.body.append(back);
  onOpen?.(content, close);
  return { close, content };
}

export function confirmBox(text, okLabel = 'Evet') {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title: 'Emin misin?',
      body: `<p>${esc(text)}</p>`,
      actions: [
        { label: 'Vazgeç', onClick: () => { done = true; resolve(false); } },
        { label: okLabel, primary: true, onClick: () => { done = true; resolve(true); } },
      ],
    });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.content)) { obs.disconnect(); if (!done) resolve(false); } });
    obs.observe(document.body, { childList: true });
  });
}

export function timeAgo(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'az önce';
  if (s < 3600) return Math.floor(s / 60) + ' dk önce';
  if (s < 86400) return Math.floor(s / 3600) + ' saat önce';
  if (s < 86400 * 30) return Math.floor(s / 86400) + ' gün önce';
  return new Date(t).toLocaleDateString('tr-TR');
}

export const LOGO = `<svg viewBox="0 0 64 64"><path d="M32 6c-7 0-11 6-11 12s4 10 6 12c-7 2-13 8-13 18v10h36V48c0-10-6-16-13-18 2-2 6-6 6-12S39 6 32 6z" fill="#b4603a"/><rect x="10" y="56" width="44" height="4" rx="2" fill="#6b4a2f"/></svg>`;

// CRC32 ve sıkıştırmasız ZIP (Claude sayfalarında .stl doğrudan indirilemediği için)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export async function zipOne(name, blob) {
  const data = new Uint8Array(await blob.arrayBuffer());
  const fname = new TextEncoder().encode(name);
  const crc = crc32(data);
  const local = new DataView(new ArrayBuffer(30));
  local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
  local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
  local.setUint16(26, fname.length, true);
  const central = new DataView(new ArrayBuffer(46));
  central.setUint32(0, 0x02014b50, true); central.setUint16(4, 20, true); central.setUint16(6, 20, true); central.setUint16(8, 0x0800, true);
  central.setUint32(16, crc, true); central.setUint32(20, data.length, true); central.setUint32(24, data.length, true);
  central.setUint16(28, fname.length, true);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, 1, true); end.setUint16(10, 1, true);
  end.setUint32(12, 46 + fname.length, true); end.setUint32(16, 30 + fname.length + data.length, true);
  return new Blob([local, fname, data, central, fname, end], { type: 'application/zip' });
}

// Dosya kaydetme: Claude sayfasında "downloads" yeteneği, normal sitede bağlantı ile.
// Dönüş: kaydedilen dosyanın adı ya da null (vazgeçildi).
export async function saveFile(blob, name) {
  let dl = null;
  if (window.claude?.use) {
    try { dl = await window.claude.use('downloads'); } catch { dl = null; }
  }
  if (!dl) { download(blob, name); return name; }
  let fileName = name, data = blob;
  if (!/\.(txt|json|md|zip|csv|png|jpg|svg|html|pdf)$/i.test(name)) {
    data = await zipOne(name, blob);
    fileName = name.replace(/\.[^.]+$/, '') + '.zip';
  }
  try {
    await dl.save({ filename: fileName, data });
    return fileName;
  } catch (err) {
    if (err?.code === 'declined') return null;
    throw new Error('Dosya kaydedilemedi: ' + (err?.message || err?.code || 'bilinmeyen hata'));
  }
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function slug(s) {
  const map = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', İ: 'i', Ö: 'o', Ş: 's', Ü: 'u' };
  return (s || 'heykel').replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => map[c]).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'heykel';
}
