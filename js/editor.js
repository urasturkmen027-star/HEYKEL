// Heykel atölyesi (sade sürüm)
import * as THREE from 'three';
import { STLExporter } from 'three/addons/STLExporter.js';
import * as db from './db.js';
import { Sculpture } from './sculpt.js';
import { Viewer } from './viewer.js';
import { CLAYS, TOOLS, SHAPES } from './materials.js';
import { PRESETS } from './armature.js';
import { describeOp } from './ops.js';
import { esc, el, toast, modal, confirmBox, timeAgo, LOGO, saveFile, slug } from './ui.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const MIN_OPS = 2; // başlangıç iskeleti geri alınamaz

// Arayüzde gösterilen aletler ve şekiller (motor diğerlerini de tanır; eski heykeller bozulmaz)
const MAIN_TOOLS = ['ekle', 'oy', 'yumusat', 'duzle'];
const TOOL_LABEL = { ekle: 'Kil ekle', oy: 'Kazı', yumusat: 'Yumuşat', duzle: 'Düzle' };
const TOOL_DESC = { ekle: 'Yüzeye kil sürer', oy: 'Kil çıkarır', yumusat: 'Pürüzleri giderir', duzle: 'Düz yüzey yapar' };
const MAIN_SHAPES = ['top', 'rulo', 'kup'];
const MAIN_PRESETS = ['insan', 'bust', 'hayvan', 'el', 'bos'];

const TABS = [
  { id: 'iskelet', ic: '🦴', label: 'İskelet' },
  { id: 'sekil', ic: '✋', label: 'Şekillendir' },
  { id: 'kil', ic: '🎨', label: 'Kil' },
  { id: 'gecmis', ic: '🎞', label: 'Geçmiş' },
];

export async function openEditor(app, s) {
  const ops = s.ops.slice();
  const redo = [];
  let changed = false;
  let mode = { kind: 'orbit' };
  let selectedWire = -1;
  const hasClay = ops.some((o) => o.type === 'wrap' || o.type === 'stroke' || o.type === 'shape');
  let tab = hasClay ? 'sekil' : 'iskelet';
  const set = { r: 0.08, s: 0.5, sym: false, shapeSize: 0.12, wrap: 0.045, wireR: 0.016 };
  let afterRender = () => {};

  app.innerHTML = '';
  const root = el(`<div class="editor simple">
    <header class="topbar">
      <a class="logo" href="#panel" title="Heykellerime dön">${LOGO}</a>
      <input class="ed-name" value="${esc(s.name)}" aria-label="Heykel adı">
      <button class="btn sm ghost" data-undo title="Geri al (Ctrl+Z)">↶ Geri</button>
      <button class="btn sm ghost" data-redo title="İleri al (Ctrl+Y)">↷ İleri</button>
      <span class="small muted ed-top-extra" data-status></span>
      <div class="row" style="margin-left:auto">
        <button class="btn sm" data-tut title="Nasıl yapılır?">？ Yardım</button>
        <button class="btn sm ed-top-extra" data-settings>⚙ Ayarlar</button>
        <button class="btn sm" data-export>🖨 3B Yazıcı</button>
        <button class="btn sm primary" data-save>Kaydet</button>
      </div>
    </header>
    <div class="ed-main">
      <nav class="rail"></nav>
      <aside class="side"></aside>
      <div class="viewport">
        <div class="views">
          <button class="btn sm" data-v="on">Ön</button><button class="btn sm" data-v="sag">Yan</button>
          <button class="btn sm" data-v="arka">Arka</button><button class="btn sm" data-v="perspektif">3B</button>
        </div>
      </div>
    </div>
  </div>`);
  app.append(root);
  const $ = (q) => root.querySelector(q);
  const side = $('.side'), rail = $('.rail'), vp = $('.viewport');

  // ---------- Hızlı alet çubuğu ----------
  const quick = el(`<div class="quickbar" role="toolbar" aria-label="Aletler"></div>`);
  vp.append(quick);
  function renderQuick() {
    quick.innerHTML = '';
    quick.hidden = tab === 'iskelet'; // iskelet ayarlanırken gerek yok
    MAIN_TOOLS.forEach((k) => {
      const b = el(`<button class="qb ${mode.kind === 'brush' && mode.tool === k ? 'on' : ''}" title="${esc(TOOL_DESC[k])}"><span>${TOOLS[k].icon}</span><small>${esc(TOOL_LABEL[k])}</small></button>`);
      b.onclick = () => { tab = 'sekil'; setMode({ kind: 'brush', tool: k }); renderAll(); };
      quick.append(b);
    });
    const sz = el(`<label class="qs" title="Fırça boyutu"><small>Boyut</small><input type="range" min="0.02" max="0.3" step="0.005" value="${set.r}"></label>`);
    sz.querySelector('input').oninput = (e) => { set.r = +e.target.value; cursor.scale.setScalar(set.r); };
    const pw = el(`<label class="qs" title="Güç"><small>Güç</small><input type="range" min="0.05" max="1" step="0.05" value="${set.s}"></label>`);
    pw.querySelector('input').oninput = (e) => { set.s = +e.target.value; };
    const sym = el(`<button class="qb ${set.sym ? 'on' : ''}" title="Sağ ve sol aynı anda"><span>⇋</span><small>Simetri</small></button>`);
    sym.onclick = () => { set.sym = !set.sym; renderQuick(); };
    quick.append(sz, pw, sym);
  }

  // ---------- Sahne ----------
  const sculpt = new Sculpture(s.resolution || 88);
  const viewer = new Viewer(vp);
  viewer.scene.add(sculpt.group);
  sculpt.applyAll(ops);
  viewer.onFrame = () => sculpt.mesher.update(14);

  const cursor = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.035, 8, 48),
    new THREE.MeshBasicMaterial({ color: '#ff7a3d', transparent: true, opacity: 0.85, depthTest: false })
  );
  cursor.renderOrder = 10;
  cursor.visible = false;
  viewer.scene.add(cursor);

  const draftMat = new THREE.LineBasicMaterial({ color: '#1f6feb', depthTest: false });
  const draft = new THREE.Group();
  viewer.scene.add(draft);
  let wireDraft = [];

  // Eklem tutamaçları: İskelet bölümünde her zaman görünür ve sürüklenebilir
  const handles = new THREE.Group();
  viewer.scene.add(handles);
  const hGeo = new THREE.SphereGeometry(1, 14, 10);
  const hMat = new THREE.MeshBasicMaterial({ color: '#1f6feb', depthTest: false, transparent: true, opacity: 0.9 });
  const hMatSel = new THREE.MeshBasicMaterial({ color: '#f2a516', depthTest: false });
  const handlesActive = () => tab === 'iskelet' && mode.kind === 'orbit';
  function renderHandles() {
    handles.clear();
    if (!handlesActive()) return;
    sculpt.wires.forEach((w, wi) => {
      w.points.forEach((p, pi) => {
        const m = new THREE.Mesh(hGeo, wi === selectedWire ? hMatSel : hMat);
        m.position.set(p[0], p[1], p[2]);
        m.scale.setScalar(wi === selectedWire ? 0.032 : 0.026);
        m.renderOrder = 20;
        m.userData = { w: wi, i: pi };
        handles.add(m);
      });
    });
  }

  // ---------- Adımlar ----------
  function pushOp(op, alreadyApplied = false) {
    op.t = Date.now();
    if (!alreadyApplied) sculpt.applyOp(op);
    ops.push(op);
    redo.length = 0;
    afterChange();
    tutDone('op', op);
  }
  function afterChange() {
    changed = true;
    if (selectedWire >= sculpt.wires.length) selectedWire = -1;
    renderHandles();
    updateStatus();
    if (tab === 'gecmis' || tab === 'iskelet') renderSide();
  }
  function undo() {
    if (ops.length <= MIN_OPS) return toast('Geri alınacak bir şey yok.');
    redo.push(ops.pop());
    sculpt.applyAll(ops);
    afterChange();
    renderSide();
  }
  function redoOp() {
    if (!redo.length) return;
    const op = redo.pop();
    sculpt.applyOp(op);
    ops.push(op);
    sculpt.update();
    afterChange();
    renderSide();
  }
  function cleanThumb(size) {
    const hidden = [handles.visible, cursor.visible, draft.visible];
    handles.visible = cursor.visible = draft.visible = false;
    const t = viewer.thumbnail(size);
    [handles.visible, cursor.visible, draft.visible] = hidden;
    return t;
  }
  async function save(silent = false) {
    s.name = $('.ed-name').value.trim() || 'Adsız heykel';
    s.ops = ops;
    s.updatedAt = Date.now();
    s.thumbnail = cleanThumb(320);
    await db.put('sculptures', s);
    changed = false;
    updateStatus();
    if (!silent) toast('Kaydedildi');
  }
  function updateStatus() {
    $('[data-status]').textContent = changed ? 'Kaydedilmedi' : 'Kaydedildi · ' + timeAgo(s.updatedAt);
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
      wire: () => `🖊 Tel çiz: <b data-n>${wireDraft.length}</b> nokta · tıkla = nokta, sürükle = döndür`,
      shape: () => `${SHAPES[mode.shape].icon} Heykelin üzerine tıkla`,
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
    renderHandles();
    renderQuick();
  }
  function finishWire() {
    if (wireDraft.length < 2) return toast('Bir tel için en az 2 nokta gerekli');
    pushOp({ type: 'wire', points: wireDraft.map((p) => [r3(p.x), r3(p.y), r3(p.z)]), radius: set.wireR });
    wireDraft = [];
    renderDraft();
    toast('Tel eklendi');
    setMode({ kind: 'orbit' });
    renderSide();
  }
  function renderDraft() {
    draft.children.forEach((c) => c.geometry?.dispose());
    draft.clear();
    if (wireDraft.length) {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(wireDraft), draftMat);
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
    let best = null;
    if (clay) {
      const h = sculpt.raycastClay(raycaster.ray.origin, raycaster.ray.direction);
      if (h) best = { ...h, kind: 'clay' };
    }
    const objs = [];
    if (armature) objs.push(sculpt.armatureGroup);
    if (base) objs.push(sculpt.base);
    const hits = raycaster.intersectObjects(objs, true);
    if (hits.length && (!best || hits[0].distance < best.distance)) {
      const h = hits[0];
      const isBase = h.object === sculpt.base;
      const n = isBase || !h.face ? new THREE.Vector3(0, 1, 0) : h.face.normal.clone().transformDirection(h.object.matrixWorld);
      const point = h.point.clone();
      if (isBase) point.y = Math.max(point.y, -0.97);
      const ud = h.object.userData || {};
      best = { point, normal: n, distance: h.distance, kind: isBase ? 'base' : ud.kind || 'wire', wireIndex: ud.wireIndex };
    }
    return best;
  }
  function planeAt(point, e) {
    setRay(e);
    const n = new THREE.Vector3();
    viewer.camera.getWorldDirection(n);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, point);
    const p = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, p) ? p : null;
  }
  const clampBox = (p) => p.set(Math.max(-0.95, Math.min(0.95, p.x)), Math.max(-0.98, Math.min(0.95, p.y)), Math.max(-0.95, Math.min(0.95, p.z)));

  let stroke = null, last = null, consumed = false, drag = null, pending = null;
  function strokePoint(p) {
    const q = new THREE.Vector3(r3(p.x), r3(p.y), r3(p.z));
    stroke.pts.push([q.x, q.y, q.z]);
    sculpt.brush(stroke.tool, q, stroke.r, stroke.s);
    if (stroke.sym) sculpt.brush(stroke.tool, new THREE.Vector3(-q.x, q.y, q.z), stroke.r, stroke.s);
  }
  function handleHit(e) {
    setRay(e);
    const h = raycaster.intersectObjects(handles.children, false);
    return h.length ? h[0].object.userData : null;
  }
  // Kısa tıklama ile yapılan işlemler (sürükleme = döndürme)
  function doClick(e, k) {
    if (k === 'shape') {
      const h = hitTest(e);
      const p = h ? h.point : planeAt(viewer.controls.target, e);
      if (!p) return;
      clampBox(p);
      const n = h ? h.normal : viewer.camera.position.clone().sub(p).normalize();
      pushOp({ type: 'shape', shape: mode.shape, c: [r3(p.x), r3(p.y), r3(p.z)], n: [r3(n.x), r3(n.y), r3(n.z)], size: set.shapeSize, sym: set.sym });
    } else if (k === 'wire') {
      const h = hitTest(e, { clay: false });
      const p = h ? h.point : planeAt(viewer.controls.target, e);
      if (!p) return;
      wireDraft.push(clampBox(p.clone()));
      renderDraft();
    }
  }
  const onDown = (e) => {
    if (e.button !== 0 || e.target !== viewer.canvas) return; // düğmeler sahneyi etkilemez
    consumed = false;
    pending = null;
    const k = mode.kind;
    if (k === 'shape' || k === 'wire') {
      pending = { x: e.clientX, y: e.clientY, t: performance.now(), kind: k };
      return;
    }
    if (k === 'brush') {
      const h = hitTest(e, { base: mode.tool === 'ekle' });
      if (!h) return;
      stroke = { type: 'stroke', tool: mode.tool, r: set.r, s: set.s, sym: set.sym, pts: [] };
      strokePoint(h.point);
      last = h.point.clone();
      consumed = true;
    } else if (handlesActive()) {
      const hh = handleHit(e);
      if (hh) {
        if (selectedWire !== hh.w) { selectedWire = hh.w; renderSide(); }
        drag = { w: hh.w, i: hh.i, start: new THREE.Vector3(...sculpt.wires[hh.w].points[hh.i]), moved: false };
        renderHandles();
        consumed = true;
      } else {
        const h = hitTest(e, { clay: false, base: false });
        if (h?.kind === 'wire' && h.wireIndex !== selectedWire) { selectedWire = h.wireIndex; renderHandles(); renderSide(); }
      }
    }
    if (consumed) {
      viewer.controls.enabled = false;
      viewer.canvas.setPointerCapture?.(e.pointerId);
    }
  };
  const onMove = (e) => {
    if (drag) {
      const p = planeAt(drag.start, e);
      if (!p) return;
      clampBox(p);
      sculpt.wires[drag.w].points[drag.i] = [r3(p.x), r3(p.y), r3(p.z)];
      drag.moved = true;
      sculpt.rebuildArmature();
      renderHandles();
      return;
    }
    if (stroke) {
      const evs = e.getCoalescedEvents?.() || [];
      const list = evs.length > 1 ? evs.filter((_, i) => i % Math.ceil(evs.length / 4) === 0 || i === evs.length - 1) : [e];
      for (const ev of list) strokeTo(ev);
      return;
    }
    if (mode.kind === 'brush' || mode.kind === 'shape') {
      const h = e.buttons ? null : hitTest(e, { base: mode.kind === 'shape' || mode.tool === 'ekle' });
      if (h) showCursor(h, mode.kind === 'brush' ? set.r : set.shapeSize);
      else cursor.visible = false;
    }
  };
  function strokeTo(e) {
    const h = hitTest(e, { base: stroke.tool === 'ekle' });
    if (!h) return;
    const step = Math.max(0.004, stroke.r * 0.22);
    const d = h.point.distanceTo(last);
    if (d > stroke.r * 4) { last.copy(h.point); strokePoint(h.point); }
    else if (d >= step) {
      const n = Math.floor(d / step);
      for (let i = 1; i <= n; i++) strokePoint(last.clone().lerp(h.point, (i * step) / d));
      last.lerp(h.point, (n * step) / d);
    }
    showCursor(h, stroke.r);
  }
  const onUp = (e) => {
    if (pending) {
      const p = pending;
      pending = null;
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6 && performance.now() - p.t < 600 && mode.kind === p.kind) doClick(e, p.kind);
    }
    if (drag) {
      if (drag.moved) pushOp({ type: 'moveJoint', w: drag.w, i: drag.i, p: sculpt.wires[drag.w].points[drag.i].slice() }, true);
      drag = null;
    }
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
  vp.addEventListener('dblclick', (e) => {
    if (e.target !== viewer.canvas || mode.kind !== 'wire') return;
    const n = wireDraft.length;
    if (n >= 2 && wireDraft[n - 1].distanceTo(wireDraft[n - 2]) < 0.03) { wireDraft.pop(); renderDraft(); }
    if (wireDraft.length >= 2) finishWire();
  });
  vp.addEventListener('contextmenu', (e) => {
    if (e.target === viewer.canvas && mode.kind === 'wire' && wireDraft.length) { e.preventDefault(); wireDraft.pop(); renderDraft(); }
  });

  const onKey = (e) => {
    if (e.target.matches('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((e.ctrlKey || e.metaKey) && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redoOp(); }
    else if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); save(); }
    else if (k === 'escape') { setMode({ kind: 'orbit' }); renderSide(); }
    else if (k === 'enter' && mode.kind === 'wire') finishWire();
  };
  document.addEventListener('keydown', onKey);

  // ---------- Sol menü ----------
  function renderRail() {
    rail.innerHTML = '';
    TABS.forEach((t) => {
      const b = el(`<button class="${tab === t.id ? 'active' : ''}"><span class="ic">${t.ic}</span>${t.label}</button>`);
      b.onclick = () => {
        tab = t.id;
        if (t.id === 'sekil') { if (mode.kind !== 'brush' && mode.kind !== 'shape') setMode({ kind: 'brush', tool: 'ekle' }); }
        else setMode({ kind: 'orbit' });
        renderAll();
      };
      rail.append(b);
    });
  }
  function slider(label, key, min, max, stepv, fmt = (v) => v, onChange) {
    const w = el(`<div class="slider"><div class="row"><span>${label}</span><span data-v>${fmt(set[key])}</span></div>
      <input type="range" min="${min}" max="${max}" step="${stepv}" value="${set[key]}"></div>`);
    const inp = w.querySelector('input');
    inp.oninput = () => { set[key] = +inp.value; w.querySelector('[data-v]').textContent = fmt(set[key]); onChange?.(); };
    return w;
  }
  const size = (v) => (v < 0.06 ? 'Küçük' : v < 0.14 ? 'Orta' : 'Büyük');

  function renderSide() {
    side.innerHTML = '';
    if (tab === 'iskelet') {
      side.append(el(`<div><h3>İskelet</h3><div class="hint">Heykel tel iskeletle başlar. <b>Mavi noktaları sürükleyerek</b> teli bük. Bitince “Kille sar”a bas.</div></div>`));
      const big = el(`<div class="big-actions"></div>`);
      const wrapB = el(`<button class="btn primary" data-wrap>🟤 Kille sar</button>`);
      wrapB.onclick = () => {
        pushOp({ type: 'wrap', thick: set.wrap });
        toast('İskelet kille sarıldı. Şimdi şekillendir!');
        tab = 'sekil';
        setMode({ kind: 'brush', tool: 'ekle' });
        renderAll();
      };
      const drawB = el(`<button class="btn ${mode.kind === 'wire' ? 'primary' : ''}" data-draw>🖊 Yeni tel çiz</button>`);
      drawB.onclick = () => { setMode(mode.kind === 'wire' ? { kind: 'orbit' } : { kind: 'wire' }); renderSide(); };
      big.append(wrapB, drawB);
      side.append(big);
      const w = sculpt.wires[selectedWire];
      if (w) {
        const box = el(`<div class="card" style="padding:12px;margin-bottom:12px;box-shadow:none"><b>Seçili tel</b></div>`);
        const sl = el(`<div class="slider" style="margin:8px 0 6px"><div class="row"><span>Kalınlık</span></div>
          <input type="range" min="0.006" max="0.045" step="0.002" value="${w.radius}" aria-label="Tel kalınlığı"></div>`);
        sl.querySelector('input').onchange = (e) => pushOp({ type: 'wireProp', w: selectedWire, radius: +e.target.value });
        const del = el(`<button class="btn sm danger">Bu teli sil</button>`);
        del.onclick = () => { const i = selectedWire; selectedWire = -1; pushOp({ type: 'removeWire', index: i }); toast('Tel silindi'); };
        box.append(sl, del);
        side.append(box);
      }
      side.append(el(`<div class="small muted" style="font-weight:700;margin:6px 0">BAŞTAN BAŞLA</div>`));
      const tiles = el(`<div class="tiles"></div>`);
      MAIN_PRESETS.forEach((k) => {
        const p = PRESETS[k];
        const t = el(`<button class="tile"><span class="ic">${{ bos: '│', insan: '🧍', bust: '👤', hayvan: '🐕', el: '✋' }[k]}</span>${esc(k === 'bos' ? 'Boş' : p.name.split(' (')[0])}</button>`);
        t.onclick = async () => {
          if (!(await confirmBox(`İskelet “${p.name}” ile değiştirilsin mi? (Geri ile geri alınabilir.)`, 'Değiştir'))) return;
          selectedWire = -1;
          pushOp({ type: 'armature', preset: k, radius: set.wireR, wireType: sculpt.wireType });
        };
        tiles.append(t);
      });
      side.append(tiles);
    } else if (tab === 'sekil') {
      side.append(el(`<div><h3>Şekillendir</h3><div class="hint">Aleti seç, <b>heykelin üzerinde sürükle</b>. Boşlukta sürüklersen heykel döner.</div></div>`));
      const tiles = el(`<div class="tiles"></div>`);
      MAIN_TOOLS.forEach((k) => {
        const b = el(`<button class="tile ${mode.kind === 'brush' && mode.tool === k ? 'active' : ''}"><span class="ic">${TOOLS[k].icon}</span>${TOOL_LABEL[k]}<small>${TOOL_DESC[k]}</small></button>`);
        b.onclick = () => { setMode({ kind: 'brush', tool: k }); renderSide(); };
        tiles.append(b);
      });
      side.append(tiles);
      side.append(slider('Fırça boyutu', 'r', 0.02, 0.3, 0.005, size, renderQuick));
      side.append(slider('Güç', 's', 0.05, 1, 0.05, (v) => Math.round(v * 100) + '%', renderQuick));
      side.append(el(`<div class="small muted" style="font-weight:700;margin:10px 0 6px">KİL PARÇASI YAPIŞTIR</div>`));
      const st = el(`<div class="tiles" style="grid-template-columns:repeat(3,1fr)"></div>`);
      MAIN_SHAPES.forEach((k) => {
        const t = el(`<button class="tile ${mode.kind === 'shape' && mode.shape === k ? 'active' : ''}" data-shape="${k}"><span class="ic">${SHAPES[k].icon}</span>${{ top: 'Top', rulo: 'Rulo', kup: 'Blok' }[k]}</button>`);
        t.onclick = () => { setMode({ kind: 'shape', shape: k }); renderSide(); };
        st.append(t);
      });
      side.append(st);
      if (mode.kind === 'shape') side.append(slider('Parça boyutu', 'shapeSize', 0.03, 0.4, 0.01, size));
    } else if (tab === 'kil') {
      side.append(el(`<div><h3>Kil</h3><div class="hint">Kilin rengini ve türünü seç.</div></div>`));
      const ml = el(`<div class="mat-list"></div>`);
      Object.entries(CLAYS).forEach(([k, c]) => {
        const b = el(`<button class="mat ${sculpt.clayType === k ? 'active' : ''}"><span class="ball" style="background:${c.color}"></span><div><b>${c.name}</b><span>${c.desc}</span></div></button>`);
        b.onclick = () => { if (sculpt.clayType !== k) { pushOp({ type: 'clayType', clay: k }); renderSide(); } };
        ml.append(b);
      });
      side.append(ml);
    } else if (tab === 'gecmis') {
      side.append(el(`<div><h3>Geçmiş</h3><div class="hint">Yaptığın her şey kaydedilir. Heykelinin nasıl yapıldığını baştan izleyebilirsin.</div></div>`));
      const play = el(`<button class="btn primary" style="width:100%;margin-bottom:12px">▶ Baştan izle</button>`);
      play.onclick = async () => { await save(true); location.hash = '#izle-' + s.id; };
      side.append(play);
      const snap = el(`<button class="btn" style="width:100%;margin-bottom:14px">📸 Bu anı kaydet</button>`);
      snap.onclick = () => {
        const n = ops.filter((o) => o.type === 'stage').length + 1;
        pushOp({ type: 'stage', name: `${n}. an`, thumb: cleanThumb(200) });
        toast('Bu an kaydedildi');
      };
      side.append(snap);
      const marks = ops.filter((o) => o.type === 'stage');
      if (marks.length) {
        const list = el(`<div class="stage-list" style="margin-bottom:14px"></div>`);
        marks.forEach((o) => list.append(el(`<div class="stage-item"><img src="${o.thumb || ''}" alt=""><div><div class="t">${esc(o.name)}</div><div class="small muted">${o.t ? new Date(o.t).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</div></div></div>`)));
        side.append(list);
      }
      side.append(el(`<div class="small muted" style="font-weight:700;margin-bottom:6px">SON ADIMLAR</div>`));
      const hist = el(`<div class="history"></div>`);
      ops.slice(-30).forEach((o) => hist.append(el(`<div>${esc(describeOp(o))}</div>`)));
      side.append(hist);
      setTimeout(() => (hist.scrollTop = hist.scrollHeight));
    }
    afterRender();
  }

  function renderAll() {
    renderQuick();
    renderRail();
    renderSide();
    renderHandles();
    updateStatus();
  }

  // ---------- Üst çubuk ----------
  $('[data-undo]').onclick = undo;
  $('[data-redo]').onclick = redoOp;
  $('[data-save]').onclick = () => save();
  $('.ed-name').onchange = () => { changed = true; updateStatus(); };
  root.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => viewer.setView(b.dataset.v)));
  $('[data-settings]').onclick = () => modal({
    title: 'Ayarlar',
    body: `<div class="field"><label>Heykelin adı</label><input class="input" name="name" value="${esc($('.ed-name').value)}"></div>
      <label class="check"><input type="checkbox" name="pub" ${s.public ? 'checked' : ''}> Galeride göster</label>
      <label class="check"><input type="checkbox" name="sale" ${s.forSale ? 'checked' : ''}> Satılık</label>
      <div class="field"><label>Fiyat (₺, isteğe bağlı)</label><input class="input" name="price" value="${esc(s.price || '')}" inputmode="numeric"></div>`,
    actions: [{ label: 'Vazgeç' }, {
      label: 'Kaydet', primary: true, onClick: async (ct) => {
        const v = (n) => ct.querySelector(`[name=${n}]`);
        $('.ed-name').value = v('name').value;
        s.public = v('pub').checked;
        s.forSale = v('sale').checked;
        s.price = v('price').value.trim();
        await save(true);
        toast('Kaydedildi');
      },
    }],
  });
  $('[data-export]').onclick = () => {
    sculpt.update();
    if (!sculpt.mesher.meshes.some(Boolean)) return toast('Önce biraz kil ekle.');
    modal({
      title: '3B yazıcı dosyası',
      body: `<p class="small muted" style="margin-top:0">Heykelin STL dosyası olarak iner. Cura, PrusaSlicer, Bambu Studio gibi programlarda açabilirsin.</p>
        <div class="field"><label>Baskı yüksekliği (mm)</label><input class="input" type="number" name="h" min="10" max="1000" value="100"></div>
        <label class="check"><input type="checkbox" name="base"> Kaideyi de ekle</label>`,
      actions: [{ label: 'Vazgeç' }, {
        label: 'İndir', primary: true, onClick: async (ct) => {
          const g = sculpt.exportGeometry({ heightMm: Math.max(10, +ct.querySelector('[name=h]').value || 100), includeBase: ct.querySelector('[name=base]').checked });
          const data = new STLExporter().parse(new THREE.Mesh(g), { binary: true });
          g.dispose();
          const saved = await saveFile(new Blob([data], { type: 'model/stl' }), slug($('.ed-name').value) + '.stl');
          if (saved) toast(saved.endsWith('.zip') ? 'İndirildi: ' + saved + ' (içindeki STL dosyasını kullan)' : 'STL dosyası indirildi', 4000);
        },
      }],
    });
  };

  // ---------- Öğretici ----------
  let tutorial = null;
  const TUT = [
    { t: 'Hoş geldin! 👋', p: 'İlk heykelini birlikte yapalım. Sen yaptıkça kendiliğinden ilerler.', next: 'Başla' },
    { t: 'Heykeli döndür', p: 'Heykelin <b>etrafındaki boşlukta</b> basılı tutup sürükle. Tekerlek ile yakınlaş.', target: '.viewport canvas', wait: 'camera' },
    { t: 'Teli bük', p: '<b>Mavi noktalardan birini</b> tutup sürükle. Ör. bir kolu kaldır.', target: '.viewport canvas', before: () => { tab = 'iskelet'; setMode({ kind: 'orbit' }); renderAll(); }, wait: (o) => o.type === 'moveJoint' },
    { t: 'Kille sar', p: 'Soldaki <b>“Kille sar”</b> düğmesine bas.', target: '[data-wrap]', before: () => { tab = 'iskelet'; setMode({ kind: 'orbit' }); renderAll(); }, wait: (o) => o.type === 'wrap' },
    { t: 'Kil ekle', p: '<b>Kil ekle</b> seçili. Heykelin <b>üzerinde sürükle</b>.', target: '.quickbar', before: () => { tab = 'sekil'; setMode({ kind: 'brush', tool: 'ekle' }); renderAll(); }, wait: (o) => o.type === 'stroke' && o.tool === 'ekle' },
    { t: 'Yumuşat', p: 'Alttan <b>Yumuşat</b>ı seç ve pürüzlü yerlerin üzerinden geç.', target: '.quickbar', wait: (o) => o.type === 'stroke' && o.tool === 'yumusat' },
    { t: 'Bitti! 🎉', p: '<b>Kaydet</b> ile sakla. <b>🖨 3B Yazıcı</b> ile dosya indir. Yanlış olursa <b>↶ Geri</b>.', target: '[data-save]', next: 'Bitir' },
  ];
  function tutHighlight(sel) {
    root.querySelectorAll('.tut-hl').forEach((x) => x.classList.remove('tut-hl'));
    if (!sel || sel === '.viewport canvas') return;
    root.querySelector(sel)?.classList.add('tut-hl');
  }
  function tutShow() {
    vp.querySelector('.tut-card')?.remove();
    if (!tutorial) return tutHighlight(null);
    const i = tutorial.i, st = TUT[i];
    const card = el(`<div class="tut-card" role="dialog" aria-label="Yardım">
      <div class="bar"><i style="width:${((i + 1) / TUT.length) * 100}%"></i></div>
      <div class="tt">${st.t}</div><p>${st.p}</p>
      <div class="row between"><button class="btn ghost" data-x>Kapat</button>
      ${st.next ? `<button class="btn primary" data-n>${st.next}</button>` : '<span class="wait">Seni bekliyorum… <button class="btn ghost" data-n>Atla</button></span>'}</div></div>`);
    card.querySelector('[data-x]').onclick = () => tutEnd();
    card.querySelector('[data-n]').onclick = () => tutGo(i + 1);
    vp.append(card);
    tutHighlight(st.target);
  }
  function tutGo(i) {
    if (!tutorial) return;
    if (i >= TUT.length) return tutEnd(true);
    tutorial.i = i;
    TUT[i].before?.();
    tutShow();
  }
  function tutDone(kind, op) {
    if (!tutorial) return;
    const w = TUT[tutorial.i].wait;
    if (!w) return;
    if ((w === 'camera' && kind === 'camera') || (typeof w === 'function' && kind === 'op' && w(op))) {
      const at = tutorial.i;
      toast('Harika! 👍', 1200);
      setTimeout(() => { if (tutorial && tutorial.i === at) tutGo(at + 1); }, 700);
    }
  }
  function tutEnd(finished) {
    tutorial = null;
    tutShow();
    try { localStorage.setItem('heykel-ogretici', '1'); } catch {}
    if (finished) toast('Şimdi sıra sende! 🎨', 3000);
  }
  function tutStart() { tutorial = { i: 0 }; tutGo(0); }
  viewer.controls.addEventListener('end', () => tutDone('camera'));
  afterRender = () => { if (tutorial) tutHighlight(TUT[tutorial.i].target); };
  $('[data-tut]').onclick = () => (tutorial ? tutEnd() : tutStart());

  // ---------- Başlangıç ----------
  if (tab === 'sekil') setMode({ kind: 'brush', tool: 'ekle' });
  else setMode({ kind: 'orbit' });
  renderAll();
  let seenTut = false;
  try { seenTut = localStorage.getItem('heykel-ogretici') === '1'; } catch {}
  if (!seenTut) tutStart();

  const autosave = setInterval(() => { if (changed && !stroke && !drag) save(true); }, 30000);
  const beforeUnload = (e) => { if (changed) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);

  return async () => {
    clearInterval(autosave);
    if (changed) await save(true);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('beforeunload', beforeUnload);
    viewer.dispose();
  };
}
