// Heykel düzenleyici (atölye)
import * as THREE from 'three';
import { STLExporter } from 'three/addons/STLExporter.js';
import * as db from './db.js';
import { Sculpture } from './sculpt.js';
import { Viewer } from './viewer.js';
import { CLAYS, WIRES, TOOLS, SHAPES } from './materials.js';
import { PRESETS, CANON } from './armature.js';
import { PRO_STAGES, currentStageIndex } from './stages.js';
import { describeOp } from './ops.js';
import { esc, el, toast, modal, confirmBox, timeAgo, LOGO, saveFile, slug } from './ui.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const MIN_OPS = 2; // İlk iki adım (tel malzemesi + başlangıç iskeleti) geri alınamaz.

const TABS = [
  { id: 'iskelet', ic: '🦴', label: 'İskelet' },
  { id: 'kil', ic: '🟤', label: 'Kil' },
  { id: 'sekil', ic: '⬤', label: 'Ekle' },
  { id: 'aletler', ic: '✋', label: 'Aletler' },
  { id: 'kayit', ic: '🎞', label: 'Kayıt' },
];

const JOINT_MODES = new Set(['joint', 'insertJoint', 'deleteJoint']);

export async function openEditor(app, s, me) {
  const ops = s.ops.slice();
  const redo = [];
  s.checks = s.checks || {};
  s.stageNotes = s.stageNotes || {};
  let changed = false;
  let stageIdx = currentStageIndex(ops);
  let viewStage = Math.min(stageIdx, PRO_STAGES.length - 1);
  let tab = PRO_STAGES[viewStage].tab;
  let mode = { kind: 'orbit' };
  let selectedWire = -1;
  let afterRender = () => {}; // öğretici vurgusunu yeniden uygulamak için
  const set = { r: 0.08, s: 0.5, sym: false, shapeSize: 0.12, wrap: 0.04, wireR: 0.016, twisted: false, xray: false, guide: false, sil: false };

  app.innerHTML = '';
  const root = el(`<div class="editor">
    <header class="topbar">
      <a class="logo" href="#panel" title="Panele dön">${LOGO}</a>
      <input class="ed-name" value="${esc(s.name)}" aria-label="Heykel adı">
      <button class="btn sm ghost" data-undo title="Geri al (Ctrl+Z)">↶ Geri</button>
      <button class="btn sm ghost" data-redo title="İleri al (Ctrl+Y)">↷ İleri</button>
      <span class="small muted ed-top-extra" data-status></span>
      <div class="row" style="margin-left:auto">
        <button class="btn sm" data-tut title="Adım adım nasıl yapıldığını göster">？ Öğretici</button>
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

  // ---------- Hızlı alet çubuğu ----------
  const quick = el(`<div class="quickbar" role="toolbar" aria-label="Hızlı aletler"></div>`);
  vp.append(quick);
  function renderQuick() {
    quick.innerHTML = '';
    ['ekle', 'oy', 'yumusat', 'duzle', 'bastir'].forEach((k) => {
      const t = TOOLS[k];
      const b = el(`<button class="qb ${mode.kind === 'brush' && mode.tool === k ? 'on' : ''}" title="${esc(t.name)}: ${esc(t.desc)}"><span>${t.icon}</span><small>${esc(t.name.split(' ')[0])}</small></button>`);
      b.onclick = () => { if (tab !== 'aletler') { tab = 'aletler'; } setMode({ kind: 'brush', tool: k }); renderAll(); };
      quick.append(b);
    });
    const sz = el(`<label class="qs" title="Fırça boyutu ([ ])"><small>Boyut</small><input type="range" min="0.02" max="0.3" step="0.005" value="${set.r}"></label>`);
    sz.querySelector('input').oninput = (e) => { set.r = +e.target.value; cursor.scale.setScalar(set.r); };
    const pw = el(`<label class="qs" title="Güç"><small>Güç</small><input type="range" min="0.05" max="1" step="0.05" value="${set.s}"></label>`);
    pw.querySelector('input').oninput = (e) => { set.s = +e.target.value; };
    const sym = el(`<button class="qb ${set.sym ? 'on' : ''}" title="Simetri (X)"><span>⇋</span><small>Simetri</small></button>`);
    sym.onclick = () => { set.sym = !set.sym; renderQuick(); };
    const un = el(`<button class="qb" title="Geri al (Ctrl+Z)"><span>↶</span><small>Geri</small></button>`);
    un.onclick = () => undo();
    quick.append(sz, pw, sym, un);
  }

  // ---------- Sahne ----------
  const sculpt = new Sculpture(s.resolution || 88);
  const viewer = new Viewer(vp);
  viewer.scene.add(sculpt.group);
  sculpt.applyAll(ops);
  viewer.onFrame = () => sculpt.mesher.update(14); // karede en fazla ~14 ms: arayüz takılmaz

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

  // Eklem tutamaçları
  const handles = new THREE.Group();
  viewer.scene.add(handles);
  const hGeo = new THREE.SphereGeometry(1, 14, 10);
  const hMat = new THREE.MeshBasicMaterial({ color: '#1f6feb', depthTest: false, transparent: true, opacity: 0.9 });
  const hMatSel = new THREE.MeshBasicMaterial({ color: '#f2a516', depthTest: false });
  const hMatSup = new THREE.MeshBasicMaterial({ color: '#c0392b', depthTest: false, transparent: true, opacity: 0.9 });

  const handlesActive = () => JOINT_MODES.has(mode.kind) || (tab === 'iskelet' && mode.kind === 'orbit');
  function renderHandles() {
    handles.clear();
    if (!handlesActive()) return;
    sculpt.wires.forEach((w, wi) => {
      w.points.forEach((p, pi) => {
        const m = new THREE.Mesh(hGeo, wi === selectedWire ? hMatSel : w.kind === 'support' ? hMatSup : hMat);
        m.position.set(p[0], p[1], p[2]);
        m.scale.setScalar(wi === selectedWire ? 0.03 : 0.024);
        m.renderOrder = 20;
        m.userData = { w: wi, i: pi };
        handles.add(m);
      });
    });
  }

  // Oran kılavuzu (7,5 baş)
  const guide = new THREE.Group();
  viewer.scene.add(guide);
  function label(text) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    x.font = '600 28px system-ui, sans-serif';
    x.fillStyle = '#7a2f12';
    x.textAlign = 'right';
    x.textBaseline = 'middle';
    x.fillText(text, 248, 32);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
    sp.scale.set(0.4, 0.1, 1);
    sp.renderOrder = 15;
    return sp;
  }
  function renderGuide() {
    guide.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); });
    guide.clear();
    if (!set.guide) return;
    let top = -1;
    sculpt.wires.forEach((w) => { if (w.kind !== 'support') w.points.forEach((p) => (top = Math.max(top, p[1]))); });
    if (top <= -0.9) top = 0.85;
    const head = (top + 1) / 7.5;
    const mat = new THREE.LineDashedMaterial({ color: '#b4603a', dashSize: 0.03, gapSize: 0.02, depthTest: false, transparent: true, opacity: 0.8 });
    CANON.forEach(([h, name]) => {
      const y = top - h * head;
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.7, y, 0), new THREE.Vector3(0.7, y, 0)]);
      const l = new THREE.Line(g, mat);
      l.computeLineDistances();
      guide.add(l);
      const sp = label(`${String(h).replace('.', ',')} · ${name}`);
      sp.position.set(-0.92, y, 0);
      guide.add(sp);
    });
    const rg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.72, top, 0), new THREE.Vector3(-0.72, -1, 0)]);
    guide.add(new THREE.Line(rg, new THREE.LineBasicMaterial({ color: '#b4603a', depthTest: false })));
    guide.children.forEach((c) => (c.renderOrder = 14));
  }

  // ---------- Adım yönetimi ----------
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
    stageIdx = currentStageIndex(ops);
    if (selectedWire >= sculpt.wires.length) selectedWire = -1;
    renderHandles();
    renderGuide();
    updateStatus();
    renderSteps();
    renderProps();
    if (tab === 'kayit' || tab === 'iskelet') renderSide();
  }
  function undo() {
    if (ops.length <= MIN_OPS) return toast('Başlangıç iskeleti geri alınamaz. İskelet bölümünden telleri düzenleyebilir ya da yeni şablon seçebilirsin.');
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
    const hidden = [handles.visible, guide.visible, cursor.visible, draft.visible];
    handles.visible = guide.visible = cursor.visible = draft.visible = false;
    const t = viewer.thumbnail(size);
    [handles.visible, guide.visible, cursor.visible, draft.visible] = hidden;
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
    $('[data-status]').textContent = changed ? 'Kaydedilmemiş değişiklikler' : 'Kaydedildi · ' + timeAgo(s.updatedAt);
    $('[data-undo]').disabled = ops.length <= MIN_OPS;
    $('[data-redo]').disabled = !redo.length;
  }

  // ---------- Aşamalar ----------
  function stageDefaults(st) {
    if (st.tool && TOOLS[st.tool]) { if (st.r) set.r = st.r; setMode({ kind: 'brush', tool: st.tool }); }
    else if (st.tool && SHAPES[st.tool]) setMode({ kind: 'shape', shape: st.tool });
    else setMode({ kind: 'orbit' });
  }
  function completeStage() {
    const st = PRO_STAGES[stageIdx];
    if (!st) return;
    pushOp({ type: 'stage', stageId: st.id, name: st.name, note: s.stageNotes[st.id] || '', checks: (s.checks[st.id] || []).slice(), thumb: cleanThumb(220) });
    toast(`“${st.name}” tamamlandı`);
    if (stageIdx < PRO_STAGES.length) goStage(stageIdx);
    else { viewStage = PRO_STAGES.length - 1; renderAll(); }
  }
  function goStage(i) {
    viewStage = Math.max(0, Math.min(PRO_STAGES.length - 1, i));
    const st = PRO_STAGES[viewStage];
    tab = st.tab;
    stageDefaults(st);
    renderHandles();
    renderAll();
  }

  // ---------- Mod ----------
  function setMode(m) {
    if (mode.kind === 'wire' && m.kind !== 'wire') { wireDraft = []; renderDraft(); }
    mode = m;
    cursor.visible = false;
    vp.querySelector('.mode-banner')?.remove();
    const banners = {
      wire: () => `🖊 Tel çiz: <b data-n>${wireDraft.length}</b> nokta · tıkla = nokta, sürükle = döndür, sağ tık = son noktayı sil`,
      joint: () => '✥ Mavi eklemleri sürükle · tele tıklayınca tel seçilir',
      insertJoint: () => '＋ Yeni eklem için tel üzerine tıkla',
      deleteJoint: () => '− Silinecek ekleme tıkla',
      removeWire: () => '✂ Silmek istediğin tele ya da kelebeğe tıkla',
      support: () => '🔩 Destek demirinin bağlanacağı noktaya (bel / kalça) tıkla',
      butterfly: () => '🦋 Kelebeğin bağlanacağı tele tıkla',
      shape: () => `${SHAPES[mode.shape].icon} ${SHAPES[mode.shape].name}: modele tıklayarak yerleştir`,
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
    if (quick.isConnected) renderQuick();
  }

  function finishWire() {
    if (wireDraft.length < 2) return toast('Bir tel için en az 2 nokta gerekli');
    pushOp({ type: 'wire', points: wireDraft.map((p) => [r3(p.x), r3(p.y), r3(p.z)]), radius: set.wireR, twisted: set.twisted });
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
    const o = raycaster.ray.origin, d = raycaster.ray.direction;
    let best = null;
    if (clay) {
      const h = sculpt.raycastClay(o, d);
      if (h) best = { ...h, kind: 'clay' };
    }
    const objs = [];
    if (armature && sculpt.armatureGroup.visible) objs.push(sculpt.armatureGroup);
    if (base) objs.push(sculpt.base);
    const hits = raycaster.intersectObjects(objs, true);
    if (hits.length && (!best || hits[0].distance < best.distance)) {
      const h = hits[0];
      const isBase = h.object === sculpt.base;
      const n = isBase || !h.face ? new THREE.Vector3(0, 1, 0) : h.face.normal.clone().transformDirection(h.object.matrixWorld);
      const point = h.point.clone();
      if (isBase) point.y = Math.max(point.y, -0.97);
      const ud = h.object.userData || {};
      best = { point, normal: n, distance: h.distance, kind: isBase ? 'base' : ud.kind || 'wire', wireIndex: ud.wireIndex, butterflyIndex: ud.butterflyIndex };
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

  // Tel üzerindeki bir noktanın hangi iki eklem arasında olduğunu bulur
  function nearestSegment(points, p) {
    let best = 1, bd = Infinity;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const seg = new THREE.Line3();
    for (let i = 0; i < points.length - 1; i++) {
      seg.set(a.fromArray(points[i]), b.fromArray(points[i + 1]));
      seg.closestPointToPoint(p, true, c);
      const d = c.distanceTo(p);
      if (d < bd) { bd = d; best = i + 1; }
    }
    return best;
  }

  let stroke = null, last = null, consumed = false, drag = null;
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

  // Tıklama ile çalışan modlar: kısa tıklama = işlem, sürükleme = görünümü döndür
  const CLICK_MODES = new Set(['shape', 'wire', 'insertJoint', 'removeWire', 'support', 'butterfly']);
  let pending = null;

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
    } else if (k === 'insertJoint') {
      const h = hitTest(e, { clay: false, base: false });
      if (h?.kind !== 'wire') return toast('Eklem eklemek için bir telin üzerine tıkla');
      const w = sculpt.wires[h.wireIndex];
      selectedWire = h.wireIndex;
      pushOp({ type: 'insertJoint', w: h.wireIndex, i: nearestSegment(w.points, h.point), p: [r3(h.point.x), r3(h.point.y), r3(h.point.z)] });
    } else if (k === 'removeWire') {
      const h = hitTest(e, { clay: false, base: false });
      if (h?.kind === 'butterfly') { pushOp({ type: 'removeButterfly', index: h.butterflyIndex }); toast('Kelebek çıkarıldı'); }
      else if (h?.kind === 'wire') { selectedWire = -1; pushOp({ type: 'removeWire', index: h.wireIndex }); toast('Tel çıkarıldı'); }
      else return toast('Silmek için bir tele ya da kelebeğe tıkla');
      setMode({ kind: 'orbit' }); renderSide();
    } else if (k === 'support') {
      const h = hitTest(e, { base: false });
      if (!h) return toast('Destek demiri için iskeletin bel noktasına tıkla');
      pushOp({ type: 'support', attach: [r3(h.point.x), r3(h.point.y), r3(h.point.z)], radius: 0.026 });
      toast('Destek demiri kuruldu');
      setMode({ kind: 'orbit' }); renderSide();
    } else if (k === 'butterfly') {
      const h = hitTest(e, { clay: false, base: false });
      if (h?.kind !== 'wire') return toast('Kelebek için bir telin üzerine tıkla');
      const n = h.normal.clone();
      if (Math.abs(n.y) > 0.9) n.set(0, 0, 1);
      pushOp({ type: 'butterfly', p: [r3(h.point.x), r3(h.point.y), r3(h.point.z)], n: [r3(n.x), r3(n.y), r3(n.z)] });
    }
  }

  const onDown = (e) => {
    if (e.button !== 0 || e.target !== viewer.canvas) return; // düğmelere basmak sahneyi etkilemez
    consumed = false;
    pending = null;
    const k = mode.kind;
    if (CLICK_MODES.has(k)) {
      pending = { x: e.clientX, y: e.clientY, t: performance.now(), kind: k };
      return; // görünüm döndürme serbest; işlem bırakınca yapılır
    }
    if (k === 'brush') {
      const h = hitTest(e, { base: mode.tool === 'ekle' });
      if (!h) return;
      stroke = { type: 'stroke', tool: mode.tool, r: set.r, s: set.s, sym: set.sym, pts: [] };
      strokePoint(h.point);
      last = h.point.clone();
      consumed = true;
    } else if (k === 'joint' || k === 'deleteJoint' || (k === 'orbit' && tab === 'iskelet')) {
      const hh = handleHit(e);
      if (hh) {
        if (k === 'deleteJoint') {
          if (sculpt.wires[hh.w].points.length <= 2) toast('Bir telde en az 2 eklem kalmalı. Teli silmek için “Tel sil”i kullan.');
          else pushOp({ type: 'deleteJoint', w: hh.w, i: hh.i });
        } else {
          if (selectedWire !== hh.w) { selectedWire = hh.w; renderSide(); }
          drag = { w: hh.w, i: hh.i, start: new THREE.Vector3(...sculpt.wires[hh.w].points[hh.i]), moved: false };
          renderHandles();
        }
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
      if (set.guide) renderGuide();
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
    {
      const h = hitTest(e, { base: stroke.tool === 'ekle' });
      if (h) {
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
    }
  }
  const onUp = (e) => {
    if (pending) {
      const p = pending;
      pending = null;
      const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
      if (moved < 6 && performance.now() - p.t < 600 && mode.kind === p.kind) doClick(e, p.kind);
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
    // Çift tıklamanın ikinci tıklaması aynı yere fazladan nokta koyar: onu at
    const n = wireDraft.length;
    if (n >= 2 && wireDraft[n - 1].distanceTo(wireDraft[n - 2]) < 0.03) { wireDraft.pop(); renderDraft(); }
    if (wireDraft.length >= 2) finishWire();
  });
  // Sağ tık: açık modu kapat (tel çizerken son noktayı geri al)
  vp.addEventListener('contextmenu', (e) => {
    if (e.target !== viewer.canvas) return;
    if (mode.kind === 'wire' && wireDraft.length) { e.preventDefault(); wireDraft.pop(); renderDraft(); }
  });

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
      b.onclick = () => {
        tab = t.id;
        const keep = (t.id === 'aletler' && mode.kind === 'brush') || (t.id === 'sekil' && mode.kind === 'shape') || (t.id === 'iskelet' && mode.kind !== 'brush' && mode.kind !== 'shape');
        if (!keep) setMode({ kind: 'orbit' });
        renderHandles();
        renderAll();
      };
      rail.append(b);
    });
  }
  function renderSteps() {
    steps.innerHTML = '';
    PRO_STAGES.forEach((st, i) => {
      const done = i < stageIdx;
      const cls = i === viewStage ? 'active' : done ? 'done' : '';
      const b = el(`<button class="step ${cls}" title="${esc(st.name)}"><span class="num">${done && i !== viewStage ? '✓' : i + 1}</span>${esc(st.short)}</button>`);
      b.onclick = () => { goStage(i); props.classList.add('show'); };
      steps.append(b);
    });
    const tg = el(`<button class="btn sm stage-toggle ${props.classList.contains('show') ? 'primary' : ''}" data-stagecard>📋 Aşama kartı</button>`);
    tg.onclick = () => { props.classList.toggle('show'); renderSteps(); };
    steps.append(tg);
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
  const scaleCm = () => s.realHeightCm / 2;
  const cm = (v) => (v * scaleCm()).toFixed(1) + ' cm';
  const mm = (r) => '⌀ ' + (r * 2 * scaleCm() * 10).toFixed(1) + ' mm';
  const modeBtn = (label, kind) => {
    const b = el(`<button class="btn sm ${mode.kind === kind ? 'primary' : ''}">${label}</button>`);
    b.onclick = () => { setMode(mode.kind === kind ? { kind: 'orbit' } : { kind }); renderSide(); };
    return b;
  };
  const sub = (t) => el(`<div class="small muted" style="margin:4px 0 6px;font-weight:700;letter-spacing:.02em">${t}</div>`);

  function renderSide() {
    renderSideInner();
    afterRender();
  }
  function renderSideInner() {
    side.innerHTML = '';
    if (tab === 'iskelet') {
      side.append(el(`<div><h3>İskelet</h3><div class="hint">Heykel tel iskeletle başlar. <b>Mavi noktaları sürükleyerek</b> teli bük. Hazır olunca iskeleti kille sar.</div></div>`));
      const big = el(`<div class="big-actions"></div>`);
      const drawB = el(`<button class="btn ${mode.kind === 'wire' ? 'primary' : ''}" data-draw>🖊 Yeni tel çiz <small>tıkla, tıkla, çift tıkla</small></button>`);
      drawB.onclick = () => { setMode(mode.kind === 'wire' ? { kind: 'orbit' } : { kind: 'wire' }); renderSide(); };
      const wrapB = el(`<button class="btn primary" data-wrap>🟤 İskeleti kille sar <small>sonraki adım</small></button>`);
      wrapB.onclick = () => { pushOp({ type: 'wrap', thick: set.wrap }); toast('İskelet kille sarıldı'); };
      big.append(drawB, wrapB);
      side.append(big);

      const w = sculpt.wires[selectedWire];
      if (w) {
        const box = el(`<div class="card" style="padding:12px;margin-bottom:12px;box-shadow:none">
          <div class="row between"><b>${w.kind === 'support' ? 'Destek demiri' : 'Seçili tel'} #${selectedWire + 1}</b><span class="small muted">${w.points.length} eklem</span></div></div>`);
        const sl = el(`<div class="slider" style="margin:8px 0 6px"><div class="row"><span>Kalınlık</span><span data-v>${mm(w.radius)}</span></div>
          <input type="range" min="0.006" max="0.045" step="0.002" value="${w.radius}"></div>`);
        const inp = sl.querySelector('input');
        inp.oninput = () => (sl.querySelector('[data-v]').textContent = mm(+inp.value));
        inp.onchange = () => pushOp({ type: 'wireProp', w: selectedWire, radius: +inp.value });
        box.append(sl);
        if (w.kind !== 'support') {
          const tw = el(`<label class="check"><input type="checkbox" ${w.twisted ? 'checked' : ''}> Çift bükümlü tel (daha sağlam)</label>`);
          tw.querySelector('input').onchange = (e) => pushOp({ type: 'wireProp', w: selectedWire, twisted: e.target.checked });
          box.append(tw);
        }
        const del = el(`<button class="btn sm danger ghost">Bu teli sil</button>`);
        del.onclick = () => { const i = selectedWire; selectedWire = -1; pushOp({ type: 'removeWire', index: i }); toast('Tel silindi'); };
        box.append(del);
        side.append(box);
      }

      const more = (title, open = false) => {
        const d = el(`<details class="more" ${open ? 'open' : ''}><summary>${title}</summary><div class="in"></div></details>`);
        side.append(d);
        return d.querySelector('.in');
      };
      const tools = more('Tel araçları (usta)', JOINT_MODES.has(mode.kind) || ['removeWire', 'support', 'butterfly'].includes(mode.kind));
      const g2 = el(`<div class="row" style="margin-bottom:8px"></div>`);
      g2.append(modeBtn('＋ Eklem ekle', 'insertJoint'), modeBtn('− Eklem sil', 'deleteJoint'), modeBtn('✂ Tel sil', 'removeWire'));
      const g3 = el(`<div class="row" style="margin-bottom:8px"></div>`);
      g3.append(modeBtn('🔩 Destek demiri', 'support'), modeBtn('🦋 Kelebek', 'butterfly'));
      tools.append(g2, g3, el(`<div class="small muted">Destek demiri figürü belinden taşır; kelebekler büyük kil kütlelerinin kaymasını önler.</div>`));

      const opts = more('Tel ve kil ayarları');
      opts.append(slider('Yeni tel kalınlığı', 'wireR', 0.006, 0.04, 0.002, (v) => mm(v)));
      opts.append(check('Yeni teller çift bükümlü olsun', 'twisted'));
      opts.append(slider('Kille sarma kalınlığı', 'wrap', 0.02, 0.15, 0.005, cm));
      const ml = el(`<div class="mat-list"></div>`);
      Object.entries(WIRES).forEach(([k, wr]) => {
        const b = el(`<button class="mat ${sculpt.wireType === k ? 'active' : ''}"><span class="ball" style="background:${wr.color}"></span><div><b>${wr.name}</b><span>${wr.desc}</span></div></button>`);
        b.onclick = () => { if (sculpt.wireType !== k) pushOp({ type: 'wireType', wire: k }); };
        ml.append(b);
      });
      opts.append(ml);

      const view = more('Görünüm');
      view.append(check('Oran kılavuzu (7,5 baş)', 'guide', renderGuide));
      view.append(check('Röntgen (kilin içini gör)', 'xray', () => sculpt.setXray(set.xray)));

      const tpl = more('Hazır iskelet şablonları');
      const tiles = el(`<div class="tiles"></div>`);
      Object.entries(PRESETS).forEach(([k, p]) => {
        const t = el(`<button class="tile"><span class="ic">${{ bos: '│', insan: '🧍', bust: '👤', hayvan: '🐕', spiral: '🌀', el: '✋' }[k] || '◇'}</span>${esc(p.name)}</button>`);
        t.title = p.desc;
        t.onclick = async () => {
          if (!(await confirmBox(`İskelet “${p.name}” şablonuyla değiştirilsin mi? (Kil yerinde kalır, Geri ile geri alınabilir.)`, 'Değiştir'))) return;
          selectedWire = -1;
          pushOp({ type: 'armature', preset: k, radius: set.wireR, wireType: sculpt.wireType, twisted: set.twisted });
        };
        tiles.append(t);
      });
      tpl.append(tiles);
    } else if (tab === 'kil') {
      side.append(el(`<div><h3>Kil türü</h3><div class="hint">Kil türü heykelin rengini, yüzeyini ve tahmini ağırlığını belirler. Döküm yapılacaksa genelde plastilin ya da balmumu, fırınlanacaksa su bazlı kil kullanılır.</div></div>`));
      const ml = el(`<div class="mat-list"></div>`);
      Object.entries(CLAYS).forEach(([k, c]) => {
        const b = el(`<button class="mat ${sculpt.clayType === k ? 'active' : ''}"><span class="ball" style="background:${c.color}"></span><div><b>${c.name}</b><span>${c.desc} · ${c.density} g/cm³</span></div></button>`);
        b.onclick = () => { if (sculpt.clayType !== k) { pushOp({ type: 'clayType', clay: k }); renderSide(); } };
        ml.append(b);
      });
      side.append(ml);
    } else if (tab === 'sekil') {
      side.append(el(`<div><h3>Kil parçası ekle</h3><div class="hint">Parçayı seç, <b>heykelin üzerine tıkla</b>. Büyük kütleleri (göğüs, kalça, baş) böyle kur.</div></div>`));
      const tiles = el(`<div class="tiles"></div>`);
      Object.entries(SHAPES).forEach(([k, sh]) => {
        const t = el(`<button class="tile ${mode.kind === 'shape' && mode.shape === k ? 'active' : ''}"><span class="ic">${sh.icon}</span>${sh.name}</button>`);
        t.onclick = () => { setMode({ kind: 'shape', shape: k }); renderSide(); };
        tiles.append(t);
      });
      side.append(tiles);
      side.append(slider('Parça boyutu', 'shapeSize', 0.03, 0.4, 0.01, cm));
      side.append(check('X ekseninde simetrik (X)', 'sym'));
      side.append(check('Silüet kontrolü', 'sil', applySil));
    } else if (tab === 'aletler') {
      side.append(el(`<div><h3>Aletler</h3><div class="hint">Aleti seç, <b>model üzerinde sürükle</b>. Boşlukta sürüklersen heykel döner.</div></div>`));
      const tiles = el(`<div class="tiles"></div>`);
      Object.entries(TOOLS).forEach(([k, t]) => {
        const b = el(`<button class="tile ${mode.kind === 'brush' && mode.tool === k ? 'active' : ''}"><span class="ic">${t.icon}</span>${t.name}<small>${t.desc}</small></button>`);
        b.onclick = () => { setMode({ kind: 'brush', tool: k }); renderSide(); };
        tiles.append(b);
      });
      side.append(tiles);
      side.append(slider('Fırça boyutu', 'r', 0.02, 0.3, 0.005, cm, () => { if (cursor.visible) cursor.scale.setScalar(set.r); renderQuick(); }));
      side.append(slider('Güç', 's', 0.05, 1, 0.05, (v) => Math.round(v * 100) + '%', renderQuick));
      side.append(check('Simetrik çalış (sağ-sol aynı)', 'sym', renderQuick));
      const d = el(`<details class="more"><summary>Görünüm ve diğer</summary><div class="in"></div></details>`);
      const inn = d.querySelector('.in');
      inn.append(check('Silüet kontrolü (formu siyah görerek oku)', 'sil', applySil));
      inn.append(check('Röntgen görünümü', 'xray', () => sculpt.setXray(set.xray)));
      inn.append(check('Oran kılavuzu', 'guide', renderGuide));
      const clr = el(`<button class="btn sm danger" style="width:100%">Tüm kili temizle</button>`);
      clr.onclick = async () => { if (await confirmBox('Tüm kil kaldırılsın mı? (İskelet kalır, Geri ile geri alınabilir.)', 'Temizle')) pushOp({ type: 'clearClay' }); };
      inn.append(clr);
      side.append(d);
    } else if (tab === 'kayit') {
      side.append(el(`<div><h3>Yapım kaydı</h3><div class="hint">Her hareketin otomatik kaydedilir. Tamamlanan her profesyonel aşama, notu ve fotoğrafıyla bir bölüm olur. Ara anları da kaydedebilirsin.</div></div>`));
      const play = el(`<button class="btn primary" style="width:100%;margin-bottom:12px">▶ Yapımını baştan izle</button>`);
      play.onclick = async () => { await save(true); location.hash = '#izle-' + s.id; };
      side.append(play);
      const form = el(`<div class="row" style="margin-bottom:14px"><input class="input grow" placeholder="Ara kayıt adı, ör. Yüz ilk deneme" style="width:auto"><button class="btn sm">📍 Kaydet</button></div>`);
      form.querySelector('button').onclick = () => {
        const name = form.querySelector('input').value.trim() || 'Ara kayıt';
        pushOp({ type: 'stage', name, thumb: cleanThumb(200) });
        toast('Ara kayıt eklendi');
      };
      side.append(form);
      const list = el(`<div class="stage-list"></div>`);
      let prevT = ops[0]?.t || s.createdAt;
      const marks = ops.map((o, i) => [o, i]).filter(([o]) => o.type === 'stage');
      if (!marks.length) list.append(el(`<div class="empty small">Henüz tamamlanan aşama yok. Aşama kartından ilerle.</div>`));
      marks.forEach(([o, i]) => {
        const dur = o.stageId && o.t && prevT ? duration(o.t - prevT) : '';
        if (o.stageId) prevT = o.t;
        list.append(el(`<div class="stage-item"><img src="${o.thumb || ''}" alt=""><div style="min-width:0"><div class="t">${o.stageId ? '✅ ' : '📍 '}${esc(o.name)}</div>
          <div class="small muted">${i + 1}. adım${dur ? ' · ' + dur : ''}</div>${o.note ? `<div class="small" style="white-space:pre-wrap">${esc(o.note)}</div>` : ''}</div></div>`));
      });
      side.append(list);
      side.append(el(`<div class="divider"></div>`));
      side.append(sub(`SON ADIMLAR (${ops.length} TOPLAM)`));
      const hist = el(`<div class="history"></div>`);
      ops.slice(-40).forEach((o) => hist.append(el(`<div>${esc(describeOp(o))}</div>`)));
      side.append(hist);
      setTimeout(() => (hist.scrollTop = hist.scrollHeight));
    }
  }

  function applySil() {
    sculpt.setSilhouette(set.sil);
    viewer.setSilhouette(set.sil);
    sculpt.base.material.color.set(set.sil ? '#111111' : '#6b4a2f');
  }

  // ---------- Sağ panel: aşama kartı + malzeme ----------
  let statsDirty = true;
  function renderProps() {
    props.innerHTML = '';
    const closeP = el(`<button class="btn sm ghost" style="float:right" aria-label="Kapat">✕</button>`);
    closeP.onclick = () => { props.classList.remove('show'); renderSteps(); };
    props.append(closeP);
    const st = PRO_STAGES[viewStage];
    const isCurrent = viewStage === stageIdx;
    const isDone = viewStage < stageIdx;
    const allDone = stageIdx >= PRO_STAGES.length;
    const checks = s.checks[st.id] || (s.checks[st.id] = st.checklist.map(() => false));
    const card = el(`<div class="stage-card">
      <div class="small muted" style="font-weight:700">AŞAMA ${viewStage + 1} / ${PRO_STAGES.length}${isDone ? ' · TAMAMLANDI' : isCurrent ? ' · ŞU AN' : ' · SIRADA'}</div>
      <h3 style="margin:4px 0 6px">${esc(st.name)}</h3>
      <p class="small" style="margin:0 0 10px;line-height:1.5">${esc(st.desc)}</p>
      <div class="small muted" style="font-weight:700;margin-bottom:4px">KONTROL LİSTESİ</div>
      <div data-checks></div>
      <div class="small muted" style="font-weight:700;margin:10px 0 4px">USTA İPUÇLARI</div>
      <ul class="small" style="margin:0 0 10px;padding-left:18px;line-height:1.5">${st.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <div class="small muted" style="font-weight:700;margin-bottom:4px">AŞAMA NOTU</div>
      <textarea class="input" rows="2" placeholder="Bu aşamada neye dikkat ettin? Ölçüler, kararlar…" data-note></textarea>
      <div data-actions style="margin-top:10px"></div>
    </div>`);
    const cl = card.querySelector('[data-checks]');
    st.checklist.forEach((t, i) => {
      const c = el(`<label class="check small" style="margin-bottom:6px;align-items:flex-start"><input type="checkbox" ${checks[i] ? 'checked' : ''} style="margin-top:2px"> <span>${esc(t)}</span></label>`);
      c.querySelector('input').onchange = (e) => { checks[i] = e.target.checked; changed = true; updateStatus(); renderProps(); };
      cl.append(c);
    });
    const note = card.querySelector('[data-note]');
    note.value = s.stageNotes[st.id] || '';
    note.oninput = () => { s.stageNotes[st.id] = note.value; changed = true; updateStatus(); };
    const act = card.querySelector('[data-actions]');
    if (isCurrent && !allDone) {
      const done = checks.filter(Boolean).length;
      const b = el(`<button class="btn primary" style="width:100%;white-space:normal">✓ Aşamayı tamamla${viewStage < PRO_STAGES.length - 1 ? ' → ' + esc(PRO_STAGES[viewStage + 1].short) : ''}</button>`);
      b.onclick = completeStage;
      act.append(b, el(`<div class="small muted" style="margin-top:6px">${done}/${st.checklist.length} madde işaretli. Tamamlayınca bu anın fotoğrafı ve notun kayda geçer.</div>`));
    } else if (isDone) {
      act.append(el(`<div class="small" style="color:var(--ok);font-weight:600">✓ Bu aşama tamamlandı. Gerekirse yine de üzerinde çalışabilirsin.</div>`));
      if (!allDone) {
        const g = el(`<button class="btn sm" style="margin-top:8px">Şu anki aşamaya git → ${esc(PRO_STAGES[stageIdx].short)}</button>`);
        g.onclick = () => goStage(stageIdx);
        act.append(g);
      }
    } else if (allDone) {
      act.append(el(`<div class="small" style="color:var(--ok);font-weight:600">🎉 Tüm aşamalar tamamlandı.</div>`));
    } else {
      act.append(el(`<div class="small muted">Önce “${esc(PRO_STAGES[stageIdx].name)}” aşamasını tamamla. Bu aşamanın aletlerini şimdiden kullanabilirsin.</div>`));
    }
    props.append(card);
    props.append(el(`<div>
      <div class="divider"></div>
      <h3>Malzeme tahmini</h3>
      <p class="small muted" style="margin-top:0">${s.realHeightCm} cm yüksekliğinde gerçek heykel için</p>
      <div data-stats></div>
      <div class="divider"></div>
      <div class="small muted" style="line-height:1.6"><b>Kısayollar</b><br>Ctrl+Z geri · Ctrl+Y ileri · Ctrl+S kaydet<br>[ ] fırça boyutu · X simetri · Esc çık</div>
    </div>`));
    statsDirty = true;
    refreshStats();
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
      ${st.supportLenCm ? `<div class="stat"><span>Destek demiri</span><b>${Math.round(st.supportLenCm)} cm</b></div>` : ''}
      ${st.butterflies ? `<div class="stat"><span>Kelebek</span><b>${st.butterflies} adet</b></div>` : ''}
      ${st.size ? `<div class="stat"><span>Boyut (G×Y×D)</span><b>${st.size.x.toFixed(0)}×${st.size.y.toFixed(0)}×${st.size.z.toFixed(0)} cm</b></div>` : ''}`;
  }
  const statsTimer = setInterval(refreshStats, 1200);

  function renderAll() {
    renderQuick();
    renderRail();
    renderSteps();
    renderSide();
    renderProps();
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
        <label class="check"><input type="checkbox" name="arm"> İskeleti (telleri) de ekle <span class="small muted">· kilin dışına taşan tel varsa</span></label>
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

  // ---------- Adım adım öğretici ----------
  let tutorial = null;
  const TUT = [
    { t: 'Hoş geldin! 👋', p: 'Bu kısa öğreticide ilk heykelini birlikte yapacağız. Her adımda ne yapacağını göstereceğim; sen yaptıkça kendiliğinden ilerler. İstediğin an kapatabilirsin.', next: 'Başlayalım' },
    { t: 'Heykeli döndür', p: 'Heykelin <b>etrafındaki boş alana</b> basılı tut ve sürükle: heykel döner. Fare tekerleği (telefonda iki parmak) ile yakınlaşırsın.', target: '.viewport canvas', wait: 'camera' },
    { t: 'İskeleti ayarla', p: 'Gerçek heykeltıraşlar önce tel iskelet kurar. <b>Mavi noktalardan birini</b> tutup sürükle, teli bük. Ör. bir kolu yukarı kaldır.', target: '.viewport canvas', before: () => { tab = 'iskelet'; setMode({ kind: 'orbit' }); renderAll(); }, wait: (o) => o.type === 'moveJoint' },
    { t: 'İskeleti kille sar', p: 'Şimdi telin üzerini ince bir kil tabakasıyla kapla. Soldaki <b>“İskeleti kille sar”</b> düğmesine bas.', target: '[data-wrap]', before: () => { tab = 'iskelet'; setMode({ kind: 'orbit' }); renderAll(); }, wait: (o) => o.type === 'wrap' },
    { t: 'Kil parçası yapıştır', p: '<b>Kil topu</b> seçili. Heykelin göğsüne ya da başına <b>bir kez tıkla</b>: kil topu oraya yapışır. İstersen birkaç tane ekle.', target: '.viewport canvas', before: () => { tab = 'sekil'; setMode({ kind: 'shape', shape: 'top' }); renderAll(); }, wait: (o) => o.type === 'shape' },
    { t: 'Elle kil ekle', p: 'Alttaki çubukta <b>Kil</b> seçili. Heykelin <b>üzerinde basılı tutup sürükle</b>: parmağınla kil sürer gibi kil eklenir.', target: '.quickbar', before: () => { tab = 'aletler'; set.r = 0.08; setMode({ kind: 'brush', tool: 'ekle' }); renderAll(); }, wait: (o) => o.type === 'stroke' && o.tool === 'ekle' },
    { t: 'Yumuşat', p: 'Alttaki çubuktan <b>Yumuşat</b>ı seç ve pürüzlü yerlerin üzerinden sürükle. Yüzey düzelir.', target: '.quickbar', wait: (o) => o.type === 'stroke' && o.tool === 'yumusat' },
    { t: 'Hata yapmaktan korkma', p: 'Beğenmediğin her şeyi <b>↶ Geri</b> ile (ya da Ctrl+Z) geri alabilirsin. İstediğin kadar dene.', target: '[data-undo]', next: 'Tamam' },
    { t: 'Gerçek atölye sırası', p: 'Üstteki 9 adım profesyonel heykeltıraşların sırası. <b>📋 Aşama kartı</b>nda her adımın ipuçları var; bir adımı bitirince “Aşamayı tamamla”ya bas, o an fotoğrafıyla kaydedilir.', target: '.steps', next: 'Anladım' },
    { t: 'Kaydet ve bastır 🎉', p: 'Bitti! <b>Kaydet</b> ile sakla, <b>🖨 3B Yazıcı</b> ile STL dosyası indir, <b>▶ Yapımını izle</b> ile nasıl yaptığını baştan izle. Öğreticiyi yine açmak için üstteki <b>？ Öğretici</b>.', target: '[data-export]', next: 'Bitir' },
  ];
  function tutHighlight(sel) {
    root.querySelectorAll('.tut-hl').forEach((x) => x.classList.remove('tut-hl'));
    if (!sel) return;
    const t = root.querySelector(sel);
    if (t && sel !== '.viewport canvas') t.classList.add('tut-hl');
  }
  function tutShow() {
    vp.querySelector('.tut-card')?.remove();
    if (!tutorial) { tutHighlight(null); return; }
    const i = tutorial.i, st = TUT[i];
    const card = el(`<div class="tut-card" role="dialog" aria-label="Öğretici">
      <div class="bar"><i style="width:${((i + 1) / TUT.length) * 100}%"></i></div>
      <div class="small" style="opacity:.7">Adım ${i + 1} / ${TUT.length}</div>
      <div class="tt">${st.t}</div><p>${st.p}</p>
      <div class="row between"><button class="btn ghost" data-x>Öğreticiyi kapat</button>
      ${st.next ? `<button class="btn primary" data-n>${st.next}</button>` : '<span class="wait">Seni bekliyorum… <button class="btn ghost" data-n style="margin-left:4px">Atla</button></span>'}</div></div>`);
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
    if (finished) toast('Öğretici bitti. Şimdi sıra sende! 🎨', 3000);
  }
  function tutStart() { tutorial = { i: 0 }; props.classList.remove('show'); tutGo(0); }
  viewer.controls.addEventListener('end', () => tutDone('camera'));
  afterRender = () => { if (tutorial) tutHighlight(TUT[tutorial.i].target); };
  $('[data-tut]').onclick = () => (tutorial ? tutEnd() : tutStart());
  let seenTut = false;
  try { seenTut = localStorage.getItem('heykel-ogretici') === '1'; } catch {}

  // Başlangıç
  stageDefaults(PRO_STAGES[viewStage]);
  if (stageIdx <= 2) set.guide = true;
  renderGuide();
  renderAll();
  if (!seenTut) tutStart();

  const autosave = setInterval(() => { if (changed && !stroke && !drag) save(true); }, 30000);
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

function duration(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return '1 dk’dan az';
  if (m < 60) return m + ' dk';
  const h = Math.floor(m / 60);
  return h + ' sa ' + (m % 60) + ' dk';
}
