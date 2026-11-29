// Heykel düzenleyici (atölye)
import * as THREE from 'three';
import { STLExporter } from 'three/addons/STLExporter.js';
import * as db from './db.js';
import { Sculpture } from './sculpt.js';
import { Viewer } from './viewer.js';
import { CLAYS, WIRES, TOOLS, SHAPES } from './materials.js';
import { PRESETS } from './armature.js';
import { describeOp, CLAY_OPS } from './ops.js';
import { esc, el, toast, modal, confirmBox, timeAgo, LOGO, saveFile, slug } from './ui.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const MIN_OPS = 2; // İlk iki adım (tel malzemesi + iskelet) geri alınamaz: her heykel iskeletle başlar.

const TABS = [
  { id: 'iskelet', ic: '🦴', label: 'İskelet', step: '1. İskeleti kur' },
  { id: 'kil', ic: '🟤', label: 'Kil', step: '2. Kili seç' },
  { id: 'sekil', ic: '⬤', label: 'Ekle', step: '3. Kaba form' },
  { id: 'aletler', ic: '✋', label: 'Aletler', step: '4. Detaylandır' },
  { id: 'asamalar', ic: '🎞', label: 'Aşamalar', step: '5. Aşamalar ve baskı' },
];

export async function openEditor(app, s, me) {
  const ops = s.ops.slice();
  const redo = [];
  let changed = false;
  let tab = ops.some((o) => CLAY_OPS.has(o.type)) ? 'aletler' : 'iskelet';
  let mode = { kind: 'orbit' };
  const set = { r: 0.08, s: 0.5, sym: false, shapeSize: 0.12, wrap: 0.05, wireR: 0.016, xray: false };

  app.innerHTML = '';
  const root = el(`<div class="editor">
    <header class="topbar">
      <a class="logo" href="#panel" title="Panele dön">${LOGO}</a>
      <input class="ed-name" value="${esc(s.name)}" aria-label="Heykel adı">
      <button class="btn sm ghost" data-undo title="Geri al (Ctrl+Z)">↶ Geri</button>
      <button class="btn sm ghost" data-redo title="İleri al (Ctrl+Y)">↷ İleri</button>
      <span class="small muted ed-top-extra" data-status></span>
      <div class="row" style="margin-left:auto">
        <button class="btn sm ed-top-extra" data-play>▶ Yapımını izle</button>
        <button class="btn sm ed-top-extra" data-settings>⚙ Ayarlar</button>
        <button class="btn sm" data-export>🖨 3B Yazıcı</button>
        <button class="btn sm primary" data-save>Kaydet</button>
      </div>
    </header>
    <div class="steps"></div>
    <div class="ed-main">
      <nav class="rail"></nav>
      <aside class="side"></aside>
      <div class="viewport">
        <div class="views">
          <button class="btn sm" data-v="on">Ön</button><button class="btn sm" data-v="sag">Sağ</button>
          <button class="btn sm" data-v="arka">Arka</button><button class="btn sm" data-v="sol">Sol</button>
          <button class="btn sm" data-v="ust">Üst</button><button class="btn sm" data-v="perspektif">3B</button>
        </div>
      </div>
      <aside class="props"></aside>
    </div>
  </div>`);
  app.append(root);
  const $ = (q) => root.querySelector(q);
  const side = $('.side'), rail = $('.rail'), props = $('.props'), vp = $('.viewport'), steps = $('.steps');

  // ---------- Sahne ----------
  const sculpt = new Sculpture(s.resolution || 88);
  const viewer = new Viewer(vp);
  viewer.scene.add(sculpt.group);
  sculpt.applyAll(ops);
  viewer.onFrame = () => sculpt.update();

  const cursor = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.035, 8, 48),
    new THREE.MeshBasicMaterial({ color: '#ff7a3d', transparent: true, opacity: 0.85, depthTest: false })
  );
  cursor.renderOrder = 10;
  cursor.visible = false;
  viewer.scene.add(cursor);

  const draftMat = new THREE.LineBasicMaterial({ color: '#1f6feb', depthTest: false });
  const draft = new THREE.Group();
  draft.renderOrder = 11;
  viewer.scene.add(draft);
  let wireDraft = [];

  // ---------- Adım yönetimi ----------
  function needsAutoStage() {
    return !ops.some((o) => CLAY_OPS.has(o.type)) && !ops.some((o) => o.type === 'stage');
  }
  function autoStage() {
    if (needsAutoStage()) ops.push({ type: 'stage', name: 'İskelet tamamlandı', thumb: viewer.thumbnail(200), t: Date.now() });
  }
  function pushOp(op, alreadyApplied = false) {
    op.t = Date.now();
    if (CLAY_OPS.has(op.type) && !alreadyApplied) autoStage();
    if (!alreadyApplied) sculpt.applyOp(op);
    ops.push(op);
    redo.length = 0;
    markChanged();
  }
  function markChanged() {
    changed = true;
    statsDirty = true;
    updateStatus();
    if (tab === 'asamalar') renderSide();
    renderSteps();
  }
  function undo() {
    if (ops.length <= MIN_OPS) return toast('İskelet adımı geri alınamaz; şablonu İskelet sekmesinden değiştirebilirsin.');
    redo.push(ops.pop());
    sculpt.applyAll(ops);
    markChanged();
    renderSide();
  }
  function redoOp() {
    if (!redo.length) return;
    const op = redo.pop();
    sculpt.applyOp(op);
    ops.push(op);
    sculpt.update();
    changed = true; statsDirty = true; updateStatus(); renderSide(); renderSteps();
  }

  async function save(silent = false) {
    s.name = $('.ed-name').value.trim() || 'Adsız heykel';
    s.ops = ops;
    s.updatedAt = Date.now();
    s.thumbnail = viewer.thumbnail(320);
    await db.put('sculptures', s);
    changed = false;
    updateStatus();
    if (!silent) toast('Kaydedildi');
  }
  function updateStatus() {
    $('[data-status]').textContent = changed ? 'Kaydedilmemiş değişiklikler' : 'Kaydedildi · ' + timeAgo(s.updatedAt);
    $('[data-undo]').disabled = ops.length <= MIN_OPS;
    $('[data-redo]').disabled = !redo.length;
  }

  // ---------- Mod ----------
  function setMode(m) {
    if (mode.kind === 'wire' && m.kind !== 'wire') { wireDraft = []; renderDraft(); }
    mode = m;
    cursor.visible = false;
    vp.querySelector('.mode-banner')?.remove();
    const banners = {
      wire: () => `🖊 Tel çiziliyor: <b data-n>${wireDraft.length}</b> nokta · modele ya da boşluğa tıkla`,
      removeWire: () => '✂ Silmek istediğin tele tıkla',
      shape: () => `${SHAPES[mode.shape].icon} ${SHAPES[mode.shape].name}: modele tıklayarak yerleştir`,
      brush: () => `${TOOLS[mode.tool].icon} ${TOOLS[mode.tool].name} · sürükleyerek çalış, boşlukta sürükle = döndür`,
    };
    if (banners[m.kind]) {
      const b = el(`<div class="mode-banner"><span>${banners[m.kind]()}</span></div>`);
      if (m.kind === 'wire') {
        const fin = el(`<button class="btn sm primary">Teli bitir</button>`);
        fin.onclick = finishWire;
        b.append(fin);
      }
      const x = el(`<button class="btn sm">${m.kind === 'wire' ? 'İptal' : 'Bitti'}</button>`);
      x.onclick = () => { setMode({ kind: 'orbit' }); renderSide(); };
      b.append(x);
      vp.append(b);
    }
    viewer.canvas.style.cursor = m.kind === 'orbit' ? 'grab' : 'crosshair';
  }

  function finishWire() {
    if (wireDraft.length < 2) return toast('Bir tel için en az 2 nokta gerekli');
    pushOp({ type: 'wire', points: wireDraft.map((p) => [r3(p.x), r3(p.y), r3(p.z)]), radius: set.wireR });
    wireDraft = [];
    renderDraft();
    toast('Tel eklendi');
    setMode({ kind: 'wire' });
  }

  function renderDraft() {
    draft.children.forEach((c) => c.geometry?.dispose());
    draft.clear();
    if (wireDraft.length) {
      const g = new THREE.BufferGeometry().setFromPoints(wireDraft);
      const line = new THREE.Line(g, draftMat);
      line.renderOrder = 11;
      draft.add(line);
      const dot = new THREE.SphereGeometry(0.022, 10, 8);
      const dm = new THREE.MeshBasicMaterial({ color: '#1f6feb', depthTest: false });
      wireDraft.forEach((p) => { const m = new THREE.Mesh(dot, dm); m.position.copy(p); m.renderOrder = 12; draft.add(m); });
    }
    const n = vp.querySelector('[data-n]');
    if (n) n.textContent = wireDraft.length;
  }

  // ---------- İşaretçi ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function setRay(e) {
    const rect = viewer.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, viewer.camera);
  }
  function hitTest(e, { clay = true, armature = true, base = true } = {}) {
    setRay(e);
    const o = raycaster.ray.origin, d = raycaster.ray.direction;
    let best = null;
    if (clay) {
      const h = sculpt.raycastClay(o, d);
      if (h) best = { ...h, kind: 'clay' };
    }
    const objs = [];
    if (armature) objs.push(...sculpt.armatureGroup.children);
    if (base) objs.push(sculpt.base);
    const hits = raycaster.intersectObjects(objs, false);
    if (hits.length && (!best || hits[0].distance < best.distance)) {
      const h = hits[0];
      const isBase = h.object === sculpt.base;
      const n = isBase ? new THREE.Vector3(0, 1, 0) : h.face.normal.clone().transformDirection(h.object.matrixWorld);
      const point = h.point.clone();
      if (isBase) point.y = Math.max(point.y, -0.97);
      best = { point, normal: n, distance: h.distance, kind: isBase ? 'base' : 'wire', wireIndex: h.object.userData.wireIndex };
    }
    return best;
  }
  function planePoint(e) {
    setRay(e);
    const n = new THREE.Vector3();
    viewer.camera.getWorldDirection(n);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, viewer.controls.target);
    const p = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, p) ? p : null;
  }
  const clampBox = (p) => p.set(Math.max(-0.95, Math.min(0.95, p.x)), Math.max(-0.98, Math.min(0.95, p.y)), Math.max(-0.95, Math.min(0.95, p.z)));

  let stroke = null, last = null, consumed = false;
  function strokePoint(p) {
    const q = new THREE.Vector3(r3(p.x), r3(p.y), r3(p.z));
    stroke.pts.push([q.x, q.y, q.z]);
    sculpt.brush(stroke.tool, q, stroke.r, stroke.s);
    if (stroke.sym) sculpt.brush(stroke.tool, new THREE.Vector3(-q.x, q.y, q.z), stroke.r, stroke.s);
  }

  const onDown = (e) => {
    if (e.button !== 0) return;
    consumed = false;
    if (mode.kind === 'brush') {
      const h = hitTest(e, { base: mode.tool === 'ekle' });
      if (!h) return;
      autoStage();
      stroke = { type: 'stroke', tool: mode.tool, r: set.r, s: set.s, sym: set.sym, pts: [] };
      strokePoint(h.point);
      last = h.point.clone();
      consumed = true;
    } else if (mode.kind === 'shape') {
      const h = hitTest(e);
      const p = h ? h.point : planePoint(e);
      if (!p) return;
      clampBox(p);
      const n = h ? h.normal : viewer.camera.position.clone().sub(p).normalize();
      pushOp({ type: 'shape', shape: mode.shape, c: [r3(p.x), r3(p.y), r3(p.z)], n: [r3(n.x), r3(n.y), r3(n.z)], size: set.shapeSize, sym: set.sym });
      consumed = true;
    } else if (mode.kind === 'wire') {
      const h = hitTest(e, { clay: false });
      const p = h ? h.point : planePoint(e);
      if (!p) return;
      wireDraft.push(clampBox(p.clone()));
      renderDraft();
      consumed = true;
    } else if (mode.kind === 'removeWire') {
      const h = hitTest(e, { clay: false, base: false });
      if (h?.kind === 'wire') {
        pushOp({ type: 'removeWire', index: h.wireIndex });
        toast('Tel çıkarıldı');
      }
      consumed = true;
    }
    if (consumed) {
      viewer.controls.enabled = false;
      viewer.canvas.setPointerCapture?.(e.pointerId);
    }
  };
  const onMove = (e) => {
    if (stroke) {
      const h = hitTest(e, { base: stroke.tool === 'ekle' });
      if (h) {
        const step = Math.max(0.004, stroke.r * 0.3);
        const d = h.point.distanceTo(last);
        if (d > stroke.r * 4) { last.copy(h.point); strokePoint(h.point); }
        else if (d >= step) {
          const n = Math.floor(d / step);
          for (let i = 1; i <= n; i++) strokePoint(last.clone().lerp(h.point, (i * step) / d));
          last.lerp(h.point, (n * step) / d);
        }
        showCursor(h, stroke.r);
      }
      return;
    }
    if (mode.kind === 'brush' || mode.kind === 'shape') {
      const h = e.buttons ? null : hitTest(e, { base: mode.kind === 'shape' || mode.tool === 'ekle' });
      if (h) showCursor(h, mode.kind === 'brush' ? set.r : set.shapeSize);
      else cursor.visible = false;
    }
  };
  const onUp = () => {
    if (stroke) {
      if (stroke.pts.length) pushOp(stroke, true);
      stroke = null;
    }
    if (consumed) { viewer.controls.enabled = true; consumed = false; }
  };
  function showCursor(h, r) {
    cursor.visible = true;
    cursor.position.copy(h.point);
    cursor.scale.setScalar(r);
    cursor.lookAt(h.point.clone().add(h.normal));
  }
  vp.addEventListener('pointerdown', onDown, true);
  vp.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  vp.addEventListener('pointerleave', () => { if (!stroke) cursor.visible = false; });
  vp.addEventListener('dblclick', () => { if (mode.kind === 'wire' && wireDraft.length >= 2) finishWire(); });

  const onKey = (e) => {
    if (e.target.matches('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((e.ctrlKey || e.metaKey) && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redoOp(); }
    else if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); save(); }
    else if (k === 'escape') { setMode({ kind: 'orbit' }); renderSide(); }
    else if (k === 'enter' && mode.kind === 'wire') finishWire();
    else if (k === '[') { set.r = Math.max(0.02, set.r - 0.01); renderSide(); }
    else if (k === ']') { set.r = Math.min(0.3, set.r + 0.01); renderSide(); }
    else if (k === 'x') { set.sym = !set.sym; renderSide(); toast('Simetri ' + (set.sym ? 'açık' : 'kapalı')); }
  };
  document.addEventListener('keydown', onKey);

  // ---------- Kenar çubukları ----------
  function renderRail() {
    rail.innerHTML = '';
    TABS.forEach((t) => {
      const b = el(`<button class="${tab === t.id ? 'active' : ''}"><span class="ic">${t.ic}</span>${t.label}</button>`);
      b.onclick = () => { tab = t.id; if (!(t.id === 'aletler' && mode.kind === 'brush') && !(t.id === 'sekil' && mode.kind === 'shape')) setMode({ kind: 'orbit' }); renderAll(); };
      rail.append(b);
    });
  }
  function renderSteps() {
    steps.innerHTML = '';
    const has = (f) => ops.some(f);
    const done = {
      iskelet: sculpt.wires.length > 0,
      kil: has((o) => o.type === 'clayType'),
      sekil: has((o) => o.type === 'shape' || o.type === 'wrap'),
      aletler: has((o) => o.type === 'stroke'),
      asamalar: has((o) => o.type === 'stage' && o.name !== 'İskelet tamamlandı'),
    };
    TABS.forEach((t, i) => {
      const b = el(`<button class="step ${tab === t.id ? 'active' : done[t.id] ? 'done' : ''}"><span class="num">${done[t.id] && tab !== t.id ? '✓' : i + 1}</span>${t.step.replace(/^\d\. /, '')}</button>`);
      b.onclick = () => { tab = t.id; setMode({ kind: 'orbit' }); renderAll(); };
      steps.append(b);
    });
  }

  function slider(label, key, min, max, stepv, fmt = (v) => v, onChange) {
    const w = el(`<div class="slider"><div class="row"><span>${label}</span><span data-v>${fmt(set[key])}</span></div>
      <input type="range" min="${min}" max="${max}" step="${stepv}" value="${set[key]}"></div>`);
    const inp = w.querySelector('input');
    inp.oninput = () => { set[key] = +inp.value; w.querySelector('[data-v]').textContent = fmt(set[key]); onChange?.(); };
    return w;
  }
  function check(label, key, onChange) {
    const w = el(`<label class="check"><input type="checkbox" ${set[key] ? 'checked' : ''}> ${label}</label>`);
    w.querySelector('input').onchange = (e) => { set[key] = e.target.checked; onChange?.(); };
    return w;
  }
  const cm = (v) => (v * (s.realHeightCm / 2)).toFixed(1) + ' cm';

  function renderSide() {
    side.innerHTML = '';
    if (tab === 'iskelet') {
      side.append(el(`<div><h3>1. İskelet (armatür)</h3><div class="hint">Gerçek heykelde olduğu gibi önce tel iskeleti kur. Kil bu iskeletin üzerine eklenir ve onu taşır. Bir şablon seç, sonra istersen kendi tellerini çiz.</div></div>`));
      side.append(el(`<div class="small muted" style="margin-bottom:6px;font-weight:600">Şablonlar</div>`));
      const tiles = el(`<div class="tiles"></div>`);
      Object.entries(PRESETS).forEach(([k, p]) => {
        const t = el(`<button class="tile"><span class="ic">${{ bos: '│', insan: '🧍', bust: '👤', hayvan: '🐕', spiral: '🌀', el: '✋' }[k] || '◇'}</span>${esc(p.name)}</button>`);
        t.title = p.desc;
        t.onclick = async () => {
          if (ops.some((o) => CLAY_OPS.has(o.type)) && !(await confirmBox('İskeleti değiştirmek mevcut telleri kaldırır (kil yerinde kalır). Devam edilsin mi?', 'Değiştir'))) return;
          pushOp({ type: 'armature', preset: k, radius: set.wireR, wireType: sculpt.wireType });
        };
        tiles.append(t);
      });
      side.append(tiles);
      side.append(el(`<div class="small muted" style="margin-bottom:6px;font-weight:600">Tel malzemesi</div>`));
      const ml = el(`<div class="mat-list"></div>`);
      Object.entries(WIRES).forEach(([k, w]) => {
        const b = el(`<button class="mat ${sculpt.wireType === k ? 'active' : ''}"><span class="ball" style="background:${w.color}"></span><div><b>${w.name}</b><span>${w.desc}</span></div></button>`);
        b.onclick = () => { if (sculpt.wireType !== k) { pushOp({ type: 'wireType', wire: k }); renderSide(); } };
        ml.append(b);
      });
      side.append(ml);
      side.append(slider('Yeni tel kalınlığı', 'wireR', 0.006, 0.04, 0.002, (v) => '⌀ ' + (v * 2 * (s.realHeightCm / 2) * 10).toFixed(1) + ' mm'));
      const row = el(`<div class="row" style="margin-bottom:12px"></div>`);
      const draw = el(`<button class="btn sm ${mode.kind === 'wire' ? 'primary' : ''}">🖊 Tel çiz</button>`);
      draw.onclick = () => { setMode({ kind: 'wire' }); renderSide(); };
      const rem = el(`<button class="btn sm ${mode.kind === 'removeWire' ? 'primary' : ''}">✂ Tel sil</button>`);
      rem.onclick = () => { setMode({ kind: 'removeWire' }); renderSide(); };
      row.append(draw, rem);
      side.append(row);
      side.append(el(`<div class="hint">Tel çizerken: mevcut tele ya da boşluğa tıklayarak bükülme noktaları ekle. Bitirmek için çift tıkla ya da <b>Enter</b>. Boşluktaki noktalar ekrana paralel düzleme yerleşir; farklı açılardan çizmek için görünümü döndür.</div>`));
      side.append(el(`<div class="divider"></div>`));
      side.append(el(`<div class="small muted" style="margin-bottom:6px;font-weight:600">İlk kil katmanı</div>`));
      side.append(slider('Sarma kalınlığı', 'wrap', 0.02, 0.15, 0.005, cm));
      const wrapB = el(`<button class="btn sm primary" style="width:100%;margin-bottom:12px">🟤 İskeleti kille sar</button>`);
      wrapB.onclick = () => { pushOp({ type: 'wrap', thick: set.wrap }); toast('İskelet kille sarıldı'); };
      side.append(wrapB);
      side.append(check('Röntgen görünümü (kilin içini gör)', 'xray', () => sculpt.setXray(set.xray)));
    } else if (tab === 'kil') {
      side.append(el(`<div><h3>2. Kil türü</h3><div class="hint">Kil türü heykelin rengini, yüzeyini ve tahmini ağırlığını belirler. Gerçek heykel taslağı yapıyorsan atölyede kullanacağın kili seç.</div></div>`));
      const ml = el(`<div class="mat-list"></div>`);
      Object.entries(CLAYS).forEach(([k, c]) => {
        const b = el(`<button class="mat ${sculpt.clayType === k ? 'active' : ''}"><span class="ball" style="background:${c.color}"></span><div><b>${c.name}</b><span>${c.desc} · ${c.density} g/cm³</span></div></button>`);
        b.onclick = () => { if (sculpt.clayType !== k) { pushOp({ type: 'clayType', clay: k }); renderSide(); } };
        ml.append(b);
      });
      side.append(ml);
      const next = el(`<button class="btn primary" style="width:100%">Kaba forma geç →</button>`);
      next.onclick = () => { tab = 'sekil'; renderAll(); };
      side.append(next);
    } else if (tab === 'sekil') {
      side.append(el(`<div><h3>3. Kil ekle</h3><div class="hint">Bir kil parçası seç ve modelin (ya da kaidenin) üzerine tıkla. Parçalar yüzeye yapışır; kaba formu böyle oluştur.</div></div>`));
      const tiles = el(`<div class="tiles"></div>`);
      Object.entries(SHAPES).forEach(([k, sh]) => {
        const t = el(`<button class="tile ${mode.kind === 'shape' && mode.shape === k ? 'active' : ''}"><span class="ic">${sh.icon}</span>${sh.name}</button>`);
        t.onclick = () => { setMode({ kind: 'shape', shape: k }); renderSide(); };
        tiles.append(t);
      });
      side.append(tiles);
      side.append(slider('Parça boyutu', 'shapeSize', 0.03, 0.4, 0.01, cm));
      side.append(check('X ekseninde simetrik (X)', 'sym'));
    } else if (tab === 'aletler') {
      side.append(el(`<div><h3>4. Modelleme aletleri</h3><div class="hint">Model üzerinde sürükle. Boşlukta sürüklersen görünüm döner; sağ tık ile kaydır, tekerlek ile yakınlaş. <b>[</b> <b>]</b> fırça boyutu, <b>X</b> simetri.</div></div>`));
      const tiles = el(`<div class="tiles"></div>`);
      Object.entries(TOOLS).forEach(([k, t]) => {
        const b = el(`<button class="tile ${mode.kind === 'brush' && mode.tool === k ? 'active' : ''}"><span class="ic">${t.icon}</span>${t.name}<small>${t.desc}</small></button>`);
        b.onclick = () => { setMode({ kind: 'brush', tool: k }); renderSide(); };
        tiles.append(b);
      });
      side.append(tiles);
      side.append(slider('Fırça boyutu', 'r', 0.02, 0.3, 0.005, cm, () => cursor.visible && cursor.scale.setScalar(set.r)));
      side.append(slider('Güç', 's', 0.05, 1, 0.05, (v) => Math.round(v * 100) + '%'));
      side.append(check('X ekseninde simetrik (X)', 'sym'));
      side.append(check('Röntgen görünümü', 'xray', () => sculpt.setXray(set.xray)));
      side.append(el(`<div class="divider"></div>`));
      const clr = el(`<button class="btn sm danger" style="width:100%">Tüm kili temizle</button>`);
      clr.onclick = async () => { if (await confirmBox('Tüm kil kaldırılsın mı? (İskelet kalır, Geri ile geri alınabilir.)', 'Temizle')) pushOp({ type: 'clearClay' }); };
      side.append(clr);
    } else if (tab === 'asamalar') {
      side.append(el(`<div><h3>5. Yapım aşamaları</h3><div class="hint">Yaptığın her adım otomatik kaydedilir. Önemli anları isimlendirerek aşama olarak işaretle; sonra heykelin nasıl yapıldığını baştan izleyebilirsin.</div></div>`));
      const form = el(`<div class="row" style="margin-bottom:12px"><input class="input grow" placeholder="ör. Kaba form bitti" style="width:auto"><button class="btn sm primary">📍 İşaretle</button></div>`);
      form.querySelector('button').onclick = () => {
        const name = form.querySelector('input').value.trim() || `Aşama ${ops.filter((o) => o.type === 'stage').length + 1}`;
        pushOp({ type: 'stage', name, thumb: viewer.thumbnail(200) });
        toast('Aşama kaydedildi');
      };
      side.append(form);
      const play = el(`<button class="btn" style="width:100%;margin-bottom:14px">▶ Yapımını baştan izle</button>`);
      play.onclick = async () => { await save(true); location.hash = '#izle-' + s.id; };
      side.append(play);
      const list = el(`<div class="stage-list"></div>`);
      const stages = ops.map((o, i) => [o, i]).filter(([o]) => o.type === 'stage');
      if (!stages.length) list.append(el(`<div class="empty small">Henüz aşama yok.</div>`));
      stages.forEach(([o, i]) => list.append(el(`<div class="stage-item"><img src="${o.thumb || ''}" alt=""><div><div class="t">${esc(o.name)}</div><div class="small muted">${i + 1}. adım · ${new Date(o.t).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</div></div></div>`)));
      side.append(list);
      side.append(el(`<div class="divider"></div>`));
      side.append(el(`<div class="small muted" style="margin-bottom:6px;font-weight:600">Son adımlar (${ops.length} toplam)</div>`));
      const hist = el(`<div class="history"></div>`);
      ops.slice(-40).forEach((o) => hist.append(el(`<div>${esc(describeOp(o))}</div>`)));
      side.append(hist);
      setTimeout(() => (hist.scrollTop = hist.scrollHeight));
    }
  }

  let statsDirty = true;
  function renderProps() {
    props.innerHTML = '';
    props.append(el(`<div>
      <h3>Malzeme tahmini</h3>
      <p class="small muted" style="margin-top:0">${s.realHeightCm} cm yüksekliğinde gerçek heykel için</p>
      <div data-stats></div>
      <div class="divider"></div>
      <h3>Bilgi</h3>
      <div class="stat"><span>Tür</span><b>${s.kind === 'taslak' ? 'Gerçek heykel taslağı' : 'Dijital heykel'}</b></div>
      <div class="stat"><span>Toplam adım</span><b data-opcount>${ops.length}</b></div>
      <div class="divider"></div>
      <div class="small muted" style="line-height:1.6"><b>Kısayollar</b><br>Ctrl+Z geri · Ctrl+Y ileri · Ctrl+S kaydet<br>[ ] fırça boyutu · X simetri · Esc çık</div>
    </div>`));
  }
  function refreshStats() {
    if (!statsDirty) return;
    const box = props.querySelector('[data-stats]');
    if (!box || props.offsetParent === null) return;
    statsDirty = false;
    const st = sculpt.stats(s.realHeightCm);
    box.innerHTML = `
      <div class="stat"><span>Kil (${esc(CLAYS[sculpt.clayType].name)})</span><b>${st.clayKg.toFixed(2)} kg</b></div>
      <div class="stat"><span>Kil hacmi</span><b>${Math.round(st.volumeCm3)} cm³</b></div>
      <div class="stat"><span>${esc(WIRES[sculpt.wireType].name)}</span><b>${st.wireLenM.toFixed(2)} m</b></div>
      <div class="stat"><span>Tel kalınlığı</span><b>⌀ ${st.wireDiamMm.toFixed(1)} mm</b></div>
      <div class="stat"><span>Tel ağırlığı</span><b>${Math.round(st.wireMassG)} g</b></div>
      ${st.size ? `<div class="stat"><span>Boyut (G×Y×D)</span><b>${st.size.x.toFixed(0)}×${st.size.y.toFixed(0)}×${st.size.z.toFixed(0)} cm</b></div>` : ''}
      <div class="stat"><span>Üçgen sayısı</span><b>${st.triangles.toLocaleString('tr-TR')}</b></div>`;
    const oc = props.querySelector('[data-opcount]');
    if (oc) oc.textContent = ops.length;
  }
  const statsTimer = setInterval(refreshStats, 1200);

  function renderAll() {
    renderRail();
    renderSteps();
    renderSide();
    renderProps();
    statsDirty = true;
    refreshStats();
    updateStatus();
  }

  // ---------- Üst çubuk ----------
  $('[data-undo]').onclick = undo;
  $('[data-redo]').onclick = redoOp;
  $('[data-save]').onclick = () => save();
  $('[data-play]').onclick = async () => { await save(true); location.hash = '#izle-' + s.id; };
  $('.ed-name').onchange = () => { changed = true; updateStatus(); };
  root.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => viewer.setView(b.dataset.v)));
  $('[data-settings]').onclick = () => settingsModal();
  $('[data-export]').onclick = () => exportModal();

  function settingsModal() {
    modal({
      title: 'Heykel ayarları',
      body: `<div class="two">
          <div class="field"><label>Ad</label><input class="input" name="name" value="${esc($('.ed-name').value)}"></div>
          <div class="field"><label>Tür</label><select class="input" name="kind">
            <option value="taslak" ${s.kind === 'taslak' ? 'selected' : ''}>Gerçek heykel için taslak</option>
            <option value="dijital" ${s.kind === 'dijital' ? 'selected' : ''}>Dijital heykel</option></select></div>
        </div>
        <div class="field"><label>Gerçek yükseklik (cm)</label><input class="input" type="number" min="2" max="400" name="h" value="${s.realHeightCm}"></div>
        <div class="field"><label>Notlar (atölye notları, ölçüler, renk fikirleri…)</label><textarea class="input" name="notes" rows="3">${esc(s.notes || '')}</textarea></div>
        <label class="check"><input type="checkbox" name="pub" ${s.public ? 'checked' : ''}> Galeride herkesle paylaş</label>
        <label class="check"><input type="checkbox" name="sale" ${s.forSale ? 'checked' : ''}> Satılık olarak işaretle</label>
        <div class="field"><label>Fiyat (₺, isteğe bağlı)</label><input class="input" name="price" value="${esc(s.price || '')}" inputmode="numeric"></div>
        <div class="error"></div>`,
      actions: [{ label: 'Vazgeç' }, {
        label: 'Kaydet', primary: true, onClick: async (ct) => {
          const v = (n) => ct.querySelector(`[name=${n}]`);
          $('.ed-name').value = v('name').value;
          s.kind = v('kind').value;
          s.realHeightCm = Math.max(2, +v('h').value || 30);
          s.notes = v('notes').value;
          s.public = v('pub').checked;
          s.forSale = v('sale').checked;
          s.price = v('price').value.trim();
          await save(true);
          renderAll();
          toast('Ayarlar kaydedildi');
        },
      }],
    });
  }

  function exportModal() {
    sculpt.update();
    const st = sculpt.stats(s.realHeightCm);
    if (!st.triangles) return toast('Önce biraz kil ekle: dışa aktarılacak yüzey yok.');
    const defH = Math.min(150, Math.round(s.realHeightCm * 10));
    modal({
      title: '3B yazıcı için dışa aktar',
      body: `<p class="small muted" style="margin-top:0">Heykelin kil yüzeyi <b>STL</b> dosyası olarak indirilir. Cura, PrusaSlicer, Bambu Studio gibi dilimleme programlarında açabilirsin. Z ekseni yukarı, taban z=0'dadır.</p>
        <div class="field"><label>Baskı yüksekliği (mm)</label><input class="input" type="number" name="h" min="10" max="1000" value="${defH}"></div>
        <label class="check"><input type="checkbox" name="base"> Kaideyi de ekle</label>
        <label class="check"><input type="checkbox" name="arm"> İskeleti (telleri) de ekle <span class="small muted">— kilin dışına taşan tel varsa</span></label>
        <div class="hint small muted" style="margin-top:8px">Üçgen sayısı: ${st.triangles.toLocaleString('tr-TR')}. Daha pürüzsüz bir baskı için önce <b>Yumuşat</b> aletini kullan.</div>`,
      actions: [{ label: 'Vazgeç' }, {
        label: 'STL indir', primary: true, onClick: async (ct) => {
          const g = sculpt.exportGeometry({
            heightMm: Math.max(10, +ct.querySelector('[name=h]').value || defH),
            includeBase: ct.querySelector('[name=base]').checked,
            includeArmature: ct.querySelector('[name=arm]').checked,
          });
          const data = new STLExporter().parse(new THREE.Mesh(g), { binary: true });
          g.dispose();
          const saved = await saveFile(new Blob([data], { type: 'model/stl' }), slug($('.ed-name').value) + '.stl');
          if (saved) toast(saved.endsWith('.zip') ? 'İndirildi: ' + saved + ' (içinden STL dosyasını çıkar)' : 'STL dosyası indirildi', 4000);
        },
      }],
    });
  }

  renderAll();
  setMode({ kind: tab === 'aletler' ? 'brush' : 'orbit', tool: 'ekle' });
  if (tab === 'aletler') renderSide();
  updateStatus();

  const autosave = setInterval(() => { if (changed && !stroke) save(true); }, 30000);
  const beforeUnload = (e) => { if (changed) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);

  return async () => {
    clearInterval(autosave);
    clearInterval(statsTimer);
    if (changed) await save(true);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('beforeunload', beforeUnload);
    viewer.dispose();
  };
}
