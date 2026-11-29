// Yapım aşamalarını baştan oynatma
import * as db from './db.js';
import { Sculpture } from './sculpt.js';
import { Viewer } from './viewer.js';
import { CLAYS, WIRES } from './materials.js';
import { describeOp } from './ops.js';
import { PRO_STAGES, STAGE_BY_ID } from './stages.js';
import { esc, el, toast } from './ui.js';

export async function openPlayer(app, s, me) {
  const ops = s.ops || [];
  const own = s.owner === me.username;
  const view = el(`<div class="player">
    <div class="viewport">
      <div class="timeline">
        <div class="row between" style="margin-bottom:6px">
          <div class="row">
            <button class="btn sm" data-start title="Başa dön">⏮</button>
            <button class="btn sm primary" data-play style="min-width:84px">▶ Oynat</button>
            <button class="btn sm" data-end title="Sona git">⏭</button>
            <select class="input" data-speed style="width:auto;padding:.3em .5em">
              <option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="5">5×</option>
            </select>
          </div>
          <span class="small muted"><b data-i>0</b> / ${ops.length} adım</span>
        </div>
        <div class="track"><input type="range" min="0" max="${ops.length}" value="0"><div class="ticks"></div></div>
        <div class="op-now" data-now>Başlangıç</div>
      </div>
    </div>
    <aside>
      <a href="${own ? '#heykel-' + s.id : '#galeri'}" class="small">← ${own ? 'Atölyeye dön' : 'Geri'}</a>
      <h2 style="margin-top:10px">${esc(s.name)}</h2>
      <p class="small muted">Sanatçı: <b>${esc(s.ownerName || s.owner)}</b><br>${s.kind === 'taslak' ? 'Gerçek heykel taslağı' : 'Dijital heykel'} · ${s.realHeightCm} cm</p>
      ${s.forSale ? `<p><span class="badge ok">Satılık${s.price ? ' · ' + esc(s.price) + ' ₺' : ''}</span></p>` : ''}
      ${s.notes ? `<div class="hint small" style="background:var(--panel-2);padding:8px 10px;border-radius:8px;white-space:pre-wrap">${esc(s.notes)}</div>` : ''}
      <div class="row small" style="margin:10px 0" data-mats></div>
      <h3>Yapım aşamaları</h3>
      <p class="small muted" style="margin-top:0" data-stagenow></p>
      <div class="stage-list" data-stages></div>
      ${!own ? '<div class="divider"></div><button class="btn sm" data-copy>Kopyasını al ve üzerinde çalış</button>' : ''}
    </aside>
  </div>`);
  app.append(view);
  const vp = view.querySelector('.viewport');
  const range = view.querySelector('input[type=range]');
  const sculpt = new Sculpture(s.resolution || 88);
  const viewer = new Viewer(vp);
  viewer.scene.add(sculpt.group);

  let index = 0, playing = false, acc = 0;

  function mats() {
    view.querySelector('[data-mats]').innerHTML = `<span><i class="swatch" style="background:${CLAYS[sculpt.clayType].color}"></i>${CLAYS[sculpt.clayType].name}</span>
      <span><i class="swatch" style="background:${WIRES[sculpt.wireType].color}"></i>${WIRES[sculpt.wireType].name}</span>`;
  }

  function seek(i) {
    i = Math.max(0, Math.min(ops.length, i));
    if (i < index) { sculpt.applyAll(ops, i); }
    else { for (let k = index; k < i; k++) sculpt.applyOp(ops[k]); sculpt.update(); }
    index = i;
    range.value = i;
    view.querySelector('[data-i]').textContent = i;
    view.querySelector('[data-now]').textContent = i === 0 ? 'Başlangıç' : `${i}. ${describeOp(ops[i - 1])}`;
    let done = 0;
    for (let k = 0; k < i; k++) if (ops[k].stageId && STAGE_BY_ID[ops[k].stageId]) done = Math.max(done, STAGE_BY_ID[ops[k].stageId].index + 1);
    const cur = PRO_STAGES[Math.min(done, PRO_STAGES.length - 1)];
    view.querySelector('[data-stagenow]').textContent = done >= PRO_STAGES.length ? 'Tüm aşamalar tamamlandı' : `Şu an: ${done + 1}. aşama · ${cur.name}`;
    view.querySelectorAll('.chapter').forEach((it) => it.classList.toggle('on', +it.dataset.i < i));
    mats();
    if (i >= ops.length) setPlaying(false);
  }

  function setPlaying(p) {
    playing = p;
    view.querySelector('[data-play]').textContent = p ? '⏸ Duraklat' : '▶ Oynat';
  }

  // Adımlar: tel/iskelet adımları yavaş, fırça adımları hızlı oynatılır
  const durations = (op) => (op.type === 'stroke' ? 0.12 : op.type === 'stage' ? (op.stageId ? 2 : 1.2) : op.type === 'moveJoint' ? 0.25 : 0.6);
  let lastT = performance.now();
  viewer.onFrame = () => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    if (!playing) return;
    acc += dt * +view.querySelector('[data-speed]').value;
    let i = index;
    while (i < ops.length && acc >= durations(ops[i])) { acc -= durations(ops[i]); i++; }
    if (i !== index) seek(i);
    viewer.controls.autoRotate = true;
    viewer.controls.autoRotateSpeed = 1.2;
  };

  // Aşama listesi ve zaman çizelgesi işaretleri
  const stagesBox = view.querySelector('[data-stages]');
  const ticks = view.querySelector('.ticks');
  const stages = ops.map((o, i) => [o, i]).filter(([o]) => o.type === 'stage');
  if (!stages.length) stagesBox.append(el(`<div class="empty small">Bu heykelde işaretli aşama yok. Zaman çizelgesiyle adım adım izleyebilirsin.</div>`));
  stages.forEach(([o, i]) => {
    const num = o.stageId && STAGE_BY_ID[o.stageId] ? STAGE_BY_ID[o.stageId].index + 1 + '. ' : '📍 ';
    const it = el(`<button class="chapter" data-i="${i}"><img src="${o.thumb || ''}" alt=""><div style="min-width:0"><div class="t">${num}${esc(o.name)}</div>
      <div class="small muted">${i + 1}. adım${o.checks ? ' · ' + o.checks.filter(Boolean).length + '/' + o.checks.length + ' kontrol' : ''}</div>${o.note ? `<div class="n">${esc(o.note)}</div>` : ''}</div></button>`);
    it.onclick = () => { setPlaying(false); seek(i + 1); };
    stagesBox.append(it);
    const tk = el(`<div class="tick" title="${esc(o.name)}"></div>`);
    tk.style.left = (ops.length ? ((i + 1) / ops.length) * 100 : 0) + '%';
    ticks.append(tk);
  });

  range.oninput = () => { setPlaying(false); seek(+range.value); };
  view.querySelector('[data-play]').onclick = () => {
    if (index >= ops.length) seek(0);
    setPlaying(!playing);
    if (!playing) viewer.controls.autoRotate = false;
  };
  view.querySelector('[data-start]').onclick = () => { setPlaying(false); seek(0); };
  view.querySelector('[data-end]').onclick = () => { setPlaying(false); seek(ops.length); };
  const copy = view.querySelector('[data-copy]');
  if (copy) copy.onclick = async () => {
    const id = db.uid();
    const now = Date.now();
    await db.put('sculptures', {
      ...s, id, owner: me.username, ownerName: me.displayName, name: s.name + ' (kopya)', public: false, forSale: false, price: '',
      classId: '', assignmentId: '', createdAt: now, updatedAt: now, ops: ops.slice(),
    });
    toast('Kopya oluşturuldu');
    location.hash = '#heykel-' + id;
  };

  seek(0);
  // Kısa bir gecikmeyle oynatmaya başla
  const t = setTimeout(() => setPlaying(true), 600);
  return () => { clearTimeout(t); viewer.dispose(); };
}
