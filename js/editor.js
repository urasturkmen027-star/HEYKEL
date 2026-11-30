// Heykel atölyesi — kolay sürüm: tek ekran, büyük düğmeler
import * as THREE from 'three';
import { STLExporter } from 'three/addons/STLExporter.js';
import * as db from './db.js';
import { Sculpture } from './sculpt.js';
import { Viewer } from './viewer.js';
import { CLAYS } from './materials.js';
import { describeOp } from './ops.js';
import { aiAvailable, generate, errorText } from './ai.js';
import { esc, el, toast, modal, confirmBox, timeAgo, LOGO, saveFile, slug } from './ui.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const MIN_OPS = 2; // başlangıç iskeleti geri alınamaz

const TOOLS = [
  { id: 'ekle', ic: '＋', label: 'Ekle' },
  { id: 'oy', ic: '－', label: 'Kazı' },
  { id: 'yumusat', ic: '～', label: 'Yumuşat' },
];
const SIZES = [
  { id: 'k', r: 0.045, label: 'Küçük' },
  { id: 'o', r: 0.085, label: 'Orta' },
  { id: 'b', r: 0.15, label: 'Büyük' },
];
const STRENGTH = { ekle: 0.7, oy: 0.6, yumusat: 0.7 }; // en iyi sonuç veren sabit güçler
const STARTS = [['insan', '🧍', 'İnsan'], ['bust', '👤', 'Büst'], ['hayvan', '🐕', 'Hayvan'], ['el', '✋', 'El']];

export async function openEditor(app, s) {
  const ops = s.ops.slice();
  const redo = [];
  let changed = false;
  const wrapped = () => ops.some((o) => o.type === 'wrap' || o.type === 'stroke' || o.type === 'shape');
  // mode: 'iskelet' (teli bük) ya da 'kil' (şekillendir)
  let mode = wrapped() ? 'kil' : 'iskelet';
  let tool = 'ekle';
  let sizeId = 'o';
  let sym = false;
  let afterRender = () => {};

  app.innerHTML = '';
  const root = el(`<div class="editor easy">
    <header class="topbar">
      <a class="logo" href="#panel" title="Heykellerime dön">${LOGO}</a>
      <input class="ed-name" value="${esc(s.name)}" aria-label="Heykel adı">
      <div class="row" style="margin-left:auto">
        <button class="btn" data-undo title="Geri al">↶ Geri</button>
        <button class="btn primary" data-save>Kaydet</button>
        <button class="btn" data-menu aria-label="Diğer" title="Diğer">⋯</button>
      </div>
    </header>
    <div class="ed-main"><div class="viewport">
      <button class="turn left" data-turn="-1" aria-label="Sola döndür" title="Sola döndür">⟲</button>
      <button class="turn right" data-turn="1" aria-label="Sağa döndür" title="Sağa döndür">⟳</button>
      <div class="zoom"><button data-zoom="1" aria-label="Yakınlaş">＋</button><button data-zoom="-1" aria-label="Uzaklaş">－</button></div>
      <div class="dock" role="toolbar" aria-label="Aletler"></div>
    </div></div>
  </div>`);
  app.append(root);
  const $ = (q) => root.querySelector(q);
  const vp = $('.viewport'), dock = $('.dock');

  // ---------- Sahne ----------
  const sculpt = new Sculpture(s.resolution || 88);
  const viewer = new Viewer(vp);
  viewer.scene.add(sculpt.group);
  sculpt.applyAll(ops);
  viewer.onFrame = () => sculpt.mesher.update(14);

  const cursor = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.04, 8, 48),
    new THREE.MeshBasicMaterial({ color: '#ff7a3d', transparent: true, opacity: 0.9, depthTest: false })
  );
  cursor.renderOrder = 10;
  cursor.visible = false;
  viewer.scene.add(cursor);

  // İskelet tutamaçları (mavi noktalar)
  const handles = new THREE.Group();
  viewer.scene.add(handles);
  const hGeo = new THREE.SphereGeometry(1, 14, 10);
  const hMat = new THREE.MeshBasicMaterial({ color: '#1f6feb', depthTest: false, transparent: true, opacity: 0.95 });
  function renderHandles() {
    handles.clear();
    if (mode !== 'iskelet') return;
    sculpt.wires.forEach((w, wi) => w.points.forEach((p, pi) => {
      const m = new THREE.Mesh(hGeo, hMat);
      m.position.set(p[0], p[1], p[2]);
      m.scale.setScalar(0.034);
      m.renderOrder = 20;
      m.userData = { w: wi, i: pi };
      handles.add(m);
    }));
  }

  // ---------- Kayıt ----------
  function pushOp(op, alreadyApplied = false) {
    op.t = Date.now();
    if (!alreadyApplied) sculpt.applyOp(op);
    ops.push(op);
    redo.length = 0;
    changed = true;
    renderHandles();
    updateStatus();
    tutDone(op);
  }
  function undo() {
    if (ops.length <= MIN_OPS) return toast('Geri alınacak bir şey yok.');
    redo.push(ops.pop());
    sculpt.applyAll(ops);
    changed = true;
    if (!wrapped() && mode === 'kil') mode = 'iskelet';
    renderHandles();
    renderDock();
    updateStatus();
  }
  function thumb(size) {
    const h = [handles.visible, cursor.visible];
    handles.visible = cursor.visible = false;
    const t = viewer.thumbnail(size);
    [handles.visible, cursor.visible] = h;
    return t;
  }
  async function save(silent = false) {
    s.name = $('.ed-name').value.trim() || 'Adsız heykel';
    s.ops = ops;
    s.updatedAt = Date.now();
    s.thumbnail = thumb(320);
    await db.put('sculptures', s);
    changed = false;
    updateStatus();
    if (!silent) toast('Kaydedildi ✔');
  }
  function updateStatus() {
    $('[data-undo]').disabled = ops.length <= MIN_OPS;
    $('[data-save]').textContent = changed ? 'Kaydet' : 'Kaydedildi ✔';
  }

  // ---------- Alt çubuk ----------
  const narrow = matchMedia('(max-width: 560px)');
  const onNarrow = () => renderDock();
  narrow.addEventListener?.('change', onNarrow);
  function renderDock() {
    dock.innerHTML = '';
    vp.querySelector('.hint-pill')?.remove();
    if (mode === 'iskelet') {
      vp.append(el(`<div class="hint-pill">Mavi noktaları sürükleyerek teli bük</div>`));
      const wrapB = el(`<button class="dk big primary" data-wrap><span>🟤</span><b>${wrapped() ? 'Kile dön' : 'Kille sar ve başla'}</b></button>`);
      wrapB.onclick = () => {
        if (!wrapped()) pushOp({ type: 'wrap', thick: 0.05 });
        mode = 'kil';
        renderHandles();
        renderDock();
        if (!tutorial) toast('Şimdi heykelin üzerinde sürükleyerek kil ekle!', 3000);
      };
      const start = el(`<button class="dk"><span>🔄</span><b>Başka şekil</b></button>`);
      start.onclick = () => startPicker();
      dock.append(wrapB);
      if (aiAvailable()) dock.append(aiButton());
      dock.append(start);
      viewer.canvas.style.cursor = 'grab';
      afterRender();
      return;
    }
    const sk = el(`<button class="dk" data-skel title="İskeleti ayarla"><span>🦴</span><b>İskelet</b></button>`);
    sk.onclick = () => { mode = 'iskelet'; cursor.visible = false; renderHandles(); renderDock(); };
    dock.append(sk, el(`<i class="sep"></i>`));
    TOOLS.forEach((t) => {
      const b = el(`<button class="dk ${tool === t.id ? 'on' : ''}" data-tool="${t.id}"><span>${t.ic}</span><b>${t.label}</b></button>`);
      b.onclick = () => { tool = t.id; renderDock(); };
      dock.append(b);
    });
    dock.append(el(`<i class="sep"></i>`));
    if (narrow.matches) {
      // Telefonda tek düğme: her basışta Küçük → Orta → Büyük
      const i = SIZES.findIndex((z) => z.id === sizeId);
      const b = el(`<button class="dk" title="Fırça boyutu" aria-label="Fırça boyutu: ${SIZES[i].label}"><span><i class="dot" style="width:${8 + i * 7}px;height:${8 + i * 7}px"></i></span><b>${SIZES[i].label}</b></button>`);
      b.onclick = () => { sizeId = SIZES[(i + 1) % SIZES.length].id; renderDock(); };
      dock.append(b);
    } else {
      SIZES.forEach((z, i) => {
        const b = el(`<button class="dk size ${sizeId === z.id ? 'on' : ''}" title="${z.label} fırça" aria-label="${z.label} fırça"><span><i class="dot" style="width:${8 + i * 7}px;height:${8 + i * 7}px"></i></span><b>${z.label}</b></button>`);
        b.onclick = () => { sizeId = z.id; renderDock(); };
        dock.append(b);
      });
    }
    dock.append(el(`<i class="sep"></i>`));
    const sy = el(`<button class="dk ${sym ? 'on' : ''}" title="Sağ ve sol aynı anda"><span>⇋</span><b>Simetri</b></button>`);
    sy.onclick = () => { sym = !sym; renderDock(); };
    const col = el(`<button class="dk" title="Kil rengi"><span><i class="dot" style="width:22px;height:22px;background:${CLAYS[sculpt.clayType].color}"></i></span><b>Renk</b></button>`);
    col.onclick = () => colorPicker();
    dock.append(sy, col);
    if (aiAvailable() && !narrow.matches) dock.append(el(`<i class="sep"></i>`), aiButton());
    viewer.canvas.style.cursor = 'crosshair';
    afterRender();
  }

  function aiButton() {
    const b = el(`<button class="dk ai" data-ai title="Ne istediğini yaz, yapay zeka taslağı yapsın"><span>✨</span><b>Yapay zeka</b></button>`);
    b.onclick = () => aiModal();
    return b;
  }

  // Yapay zekaya yaptır: istek yaz → iskelet + kil kütleleri gelir, sonra elle devam edilir
  function aiModal(initial = '', autoRun = false) {
    const EX = ['Oturan kedi', 'Düşünen adam', 'Fil', 'Baykuş', 'Dans eden kadın', 'Köpek yavrusu'];
    const body = el(`<div>
      <p class="small muted" style="margin-top:0">Ne yapmak istediğini yaz. Yapay zeka tel iskeleti ve ana kil kütlelerini kurar; sonra sen elle şekillendirirsin.</p>
      <textarea class="input" rows="2" maxlength="300" placeholder="ör. Oturan bir kedi" data-wish></textarea>
      <div class="chips" style="margin:10px 0 14px"></div>
      <div class="ai-status small" aria-live="polite"></div>
      <div class="row" style="justify-content:flex-end;gap:8px;margin-top:12px"><button class="btn" data-stop hidden>Durdur</button><button class="btn primary" data-go>✨ Yap</button></div>
    </div>`);
    const wish = body.querySelector('[data-wish]');
    wish.value = initial;
    const chips = body.querySelector('.chips');
    EX.forEach((t) => {
      const c = el(`<button class="chip">${t}</button>`);
      c.onclick = () => { wish.value = t; wish.focus(); };
      chips.append(c);
    });
    const status = body.querySelector('.ai-status');
    const go = body.querySelector('[data-go]'), stop = body.querySelector('[data-stop]');
    let ctl = null;
    const m = modal({ title: '✨ Yapay zekaya yaptır', body });
    const run = async () => {
      const text = wish.value.trim();
      if (!text) { status.textContent = 'Önce ne yapmak istediğini yaz.'; wish.focus(); return; }
      ctl = new AbortController();
      go.disabled = true; stop.hidden = false; wish.disabled = true;
      status.innerHTML = '<span class="spin"></span> Yapay zeka düşünüyor… Bu 1 dakikaya kadar sürebilir.';
      try {
        const plan = await generate(text, { signal: ctl.signal, onStart: () => { status.innerHTML = '<span class="spin"></span> Heykel tasarlanıyor…'; } });
        if (!document.body.contains(body)) return; // pencere kapatıldıysa uygulama
        applyPlan(plan, text);
        m.close();
      } catch (e) {
        status.textContent = errorText(e);
      } finally {
        go.disabled = false; stop.hidden = true; wish.disabled = false;
      }
    };
    go.onclick = run;
    stop.onclick = () => ctl?.abort();
    wish.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(); } };
    if (autoRun && initial) run(); else setTimeout(() => wish.focus(), 50);
  }

  function applyPlan(plan, wishText) {
    if (sculpt.mesher.meshes.some(Boolean)) pushOp({ type: 'clearClay' });
    pushOp({ type: 'aiSkeleton', wires: plan.wires, radius: 0.014 });
    if (plan.clay && plan.clay !== sculpt.clayType) pushOp({ type: 'clayType', clay: plan.clay });
    pushOp({ type: 'blob', parts: plan.parts, smooth: 2 });
    sculpt.update();
    pushOp({ type: 'stage', name: '✨ ' + (plan.name || wishText), thumb: thumb(200) });
    const nameBox = $('.ed-name');
    if (/^(Yeni heykel|İlk heykelim|Adsız heykel)$/.test(nameBox.value.trim()) && plan.name) nameBox.value = plan.name;
    mode = 'kil';
    tool = 'yumusat';
    renderHandles();
    renderDock();
    toast('✨ Taslak hazır! Şimdi elle şekillendirebilirsin.', 3500);
  }

  function colorPicker() {
    const body = el(`<div class="swatches"></div>`);
    let close;
    Object.entries(CLAYS).forEach(([k, c]) => {
      const b = el(`<button class="sw ${sculpt.clayType === k ? 'on' : ''}"><i style="background:${c.color}"></i><span>${esc(c.name)}</span></button>`);
      b.onclick = () => { if (sculpt.clayType !== k) pushOp({ type: 'clayType', clay: k }); renderDock(); close(); };
      body.append(b);
    });
    ({ close } = modal({ title: 'Kil rengi', body }));
  }

  function startPicker() {
    const body = el(`<div class="swatches"></div>`);
    let close;
    STARTS.forEach(([k, ic, name]) => {
      const b = el(`<button class="sw"><i style="background:none;font-size:1.8rem;display:grid;place-items:center">${ic}</i><span>${name}</span></button>`);
      b.onclick = async () => {
        close();
        if (wrapped() && !(await confirmBox('Yeni şekil seçilirse tel iskelet değişir. Devam edilsin mi?', 'Değiştir'))) return;
        pushOp({ type: 'armature', preset: k, radius: 0.016, wireType: sculpt.wireType });
      };
      body.append(b);
    });
    ({ close } = modal({ title: 'Neyle başlayalım?', body }));
  }

  // ---------- Dokunma / fare ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function setRay(e) {
    const rect = viewer.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, viewer.camera);
  }
  function hitTest(e, base) {
    setRay(e);
    let best = null;
    const h = sculpt.raycastClay(raycaster.ray.origin, raycaster.ray.direction);
    if (h) best = h;
    const objs = [sculpt.armatureGroup];
    if (base) objs.push(sculpt.base);
    const hits = raycaster.intersectObjects(objs, true);
    if (hits.length && (!best || hits[0].distance < best.distance)) {
      const x = hits[0];
      const isBase = x.object === sculpt.base;
      const n = isBase || !x.face ? new THREE.Vector3(0, 1, 0) : x.face.normal.clone().transformDirection(x.object.matrixWorld);
      const point = x.point.clone();
      if (isBase) point.y = Math.max(point.y, -0.97);
      best = { point, normal: n, distance: x.distance };
    }
    return best;
  }
  function planeAt(point, e) {
    setRay(e);
    const n = new THREE.Vector3();
    viewer.camera.getWorldDirection(n);
    const p = new THREE.Vector3();
    return raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, point), p) ? p : null;
  }
  const clampBox = (p) => p.set(Math.max(-0.95, Math.min(0.95, p.x)), Math.max(-0.98, Math.min(0.95, p.y)), Math.max(-0.95, Math.min(0.95, p.z)));
  const radius = () => SIZES.find((z) => z.id === sizeId).r;

  let stroke = null, last = null, consumed = false, drag = null;
  function strokePoint(p) {
    const q = new THREE.Vector3(r3(p.x), r3(p.y), r3(p.z));
    stroke.pts.push([q.x, q.y, q.z]);
    sculpt.brush(stroke.tool, q, stroke.r, stroke.s);
    if (stroke.sym) sculpt.brush(stroke.tool, new THREE.Vector3(-q.x, q.y, q.z), stroke.r, stroke.s);
  }
  const onDown = (e) => {
    if (e.button !== 0 || e.target !== viewer.canvas) return;
    consumed = false;
    if (mode === 'iskelet') {
      setRay(e);
      const hh = raycaster.intersectObjects(handles.children, false)[0];
      if (hh) {
        const { w, i } = hh.object.userData;
        drag = { w, i, start: new THREE.Vector3(...sculpt.wires[w].points[i]), moved: false };
        consumed = true;
      }
    } else {
      const h = hitTest(e, tool === 'ekle');
      if (h) {
        stroke = { type: 'stroke', tool, r: radius(), s: STRENGTH[tool], sym, pts: [] };
        strokePoint(h.point);
        last = h.point.clone();
        consumed = true;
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
    if (mode === 'kil' && !e.buttons) {
      const h = hitTest(e, tool === 'ekle');
      if (h) showCursor(h, radius()); else cursor.visible = false;
    }
  };
  function strokeTo(e) {
    const h = hitTest(e, stroke.tool === 'ekle');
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
  const onUp = () => {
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

  // Döndür / yakınlaş düğmeleri
  function turn(dir) {
    const t = viewer.controls.target;
    const off = viewer.camera.position.clone().sub(t);
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), dir * Math.PI / 4);
    viewer.camera.position.copy(t).add(off);
    viewer.controls.update();
    tutDone({ type: 'turn' });
  }
  function zoom(dir) {
    const t = viewer.controls.target;
    const off = viewer.camera.position.clone().sub(t).multiplyScalar(dir > 0 ? 0.8 : 1.25);
    const len = Math.min(viewer.controls.maxDistance, Math.max(viewer.controls.minDistance, off.length()));
    viewer.camera.position.copy(t).add(off.setLength(len));
    viewer.controls.update();
  }
  root.querySelectorAll('[data-turn]').forEach((b) => (b.onclick = () => turn(+b.dataset.turn)));
  root.querySelectorAll('[data-zoom]').forEach((b) => (b.onclick = () => zoom(+b.dataset.zoom)));
  viewer.controls.addEventListener('end', () => tutDone({ type: 'turn' }));

  const onKey = (e) => {
    if (e.target.matches('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); undo(); }
    else if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); save(); }
    else if (k === 'arrowleft') turn(-1);
    else if (k === 'arrowright') turn(1);
  };
  document.addEventListener('keydown', onKey);

  // ---------- Üst çubuk ----------
  $('[data-undo]').onclick = undo;
  $('[data-save]').onclick = () => save();
  $('.ed-name').onchange = () => { changed = true; updateStatus(); };
  $('[data-menu]').onclick = () => {
    const body = el(`<div class="menu-list"></div>`);
    let close;
    const item = (ic, label, fn) => {
      const b = el(`<button class="menu-item"><span>${ic}</span>${label}</button>`);
      b.onclick = () => { close(); fn(); };
      body.append(b);
    };
    if (aiAvailable()) item('✨', 'Yapay zekaya yaptır', () => aiModal());
    item('？', 'Nasıl yapılır? (yardım)', () => tutStart());
    item('▶', 'Yapılışını baştan izle', async () => { await save(true); location.hash = '#izle-' + s.id; });
    item('📸', 'Bu anı kaydet', () => { pushOp({ type: 'stage', name: `${ops.filter((o) => o.type === 'stage').length + 1}. an`, thumb: thumb(200) }); toast('Bu an kaydedildi'); });
    item('🖨', '3B yazıcı dosyası indir', exportModal);
    item('⚙', 'Ad ve paylaşım', settingsModal);
    item('📜', 'Yaptığım adımlar', historyModal);
    ({ close } = modal({ title: 'Diğer', body }));
  };

  function settingsModal() {
    modal({
      title: 'Ad ve paylaşım',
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
          toast('Kaydedildi ✔');
        },
      }],
    });
  }
  function historyModal() {
    const body = el(`<div class="history" style="max-height:50vh"></div>`);
    ops.slice(-50).forEach((o) => body.append(el(`<div>${esc(describeOp(o))}</div>`)));
    modal({ title: 'Yaptığım adımlar', body });
  }
  function exportModal() {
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
  }

  // ---------- Yardım (4 adım) ----------
  let tutorial = null;
  const TUT = [
    { t: 'Heykeli çevir', p: 'Yandaki büyük <b>⟲ ⟳</b> oklarına bas ya da boşlukta parmağınla/fareyle sürükle.', target: '.turn.right', wait: (o) => o.type === 'turn', before: () => {} },
    { t: 'Teli bük', p: '<b>Mavi noktalardan birini</b> tutup sürükle. Ör. bir kolu kaldır.', before: () => { mode = 'iskelet'; renderHandles(); renderDock(); }, wait: (o) => o.type === 'moveJoint' },
    { t: 'Kille sar', p: 'Alttaki <b>“Kille sar ve başla”</b> düğmesine bas.', target: '[data-wrap]', wait: (o) => o.type === 'wrap' },
    { t: 'Kil ekle', p: '<b>Heykelin üzerinde sürükle.</b> Parmağınla kil sürer gibi kil eklenir. Kazı ve Yumuşat da aynı şekilde çalışır.', target: '[data-tool="ekle"]', before: () => { mode = 'kil'; tool = 'ekle'; renderHandles(); renderDock(); }, wait: (o) => o.type === 'stroke' },
  ];
  function tutHighlight(sel) {
    root.querySelectorAll('.tut-hl').forEach((x) => x.classList.remove('tut-hl'));
    if (sel) root.querySelector(sel)?.classList.add('tut-hl');
  }
  function tutShow() {
    vp.querySelector('.tut-card')?.remove();
    if (!tutorial) return tutHighlight(null);
    const i = tutorial.i, st = TUT[i];
    const card = el(`<div class="tut-card" role="dialog" aria-label="Yardım">
      <div class="bar"><i style="width:${((i + 1) / TUT.length) * 100}%"></i></div>
      <div class="tt">${i + 1}. ${st.t}</div><p>${st.p}</p>
      <div class="row between"><button class="btn ghost" data-x>Kapat</button><button class="btn ghost" data-n>Atla →</button></div></div>`);
    card.querySelector('[data-x]').onclick = () => tutEnd();
    card.querySelector('[data-n]').onclick = () => tutGo(i + 1);
    vp.append(card);
    tutHighlight(st.target);
  }
  function tutGo(i) {
    if (!tutorial) return;
    if (i >= TUT.length) return tutEnd(true);
    if (i === 2 && wrapped()) i = 3; // zaten kille sarılmışsa atla
    tutorial.i = i;
    TUT[i].before?.();
    tutShow();
  }
  function tutDone(op) {
    if (!tutorial || !TUT[tutorial.i].wait?.(op)) return;
    const at = tutorial.i;
    toast('Harika! 👍', 1100);
    setTimeout(() => { if (tutorial && tutorial.i === at) tutGo(at + 1); }, 600);
  }
  function tutEnd(finished) {
    tutorial = null;
    tutShow();
    try { localStorage.setItem('heykel-ogretici', '1'); } catch {}
    if (finished) toast('Hepsi bu kadar! Şimdi sıra sende 🎨', 3000);
  }
  function tutStart() { tutorial = { i: 0 }; tutGo(0); }
  afterRender = () => { if (tutorial) tutHighlight(TUT[tutorial.i].target); };

  // ---------- Başlangıç ----------
  renderHandles();
  renderDock();
  updateStatus();
  let seen = false, pendingWish = '';
  try { seen = localStorage.getItem('heykel-ogretici') === '1'; } catch {}
  try { pendingWish = sessionStorage.getItem('heykel-ai-' + s.id) || ''; sessionStorage.removeItem('heykel-ai-' + s.id); } catch {}
  if (pendingWish && aiAvailable()) aiModal(pendingWish, true);
  else if (!seen) tutStart();

  const autosave = setInterval(() => { if (changed && !stroke && !drag) save(true); }, 20000);
  const beforeUnload = (e) => { if (changed) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);

  return async () => {
    clearInterval(autosave);
    if (changed) await save(true);
    document.removeEventListener('keydown', onKey);
    narrow.removeEventListener?.('change', onNarrow);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('beforeunload', beforeUnload);
    viewer.dispose();
  };
}
