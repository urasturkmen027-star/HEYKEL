// Heykel modeli: iskelet + kil.
// Kil, 3B bir yoğunluk alanı (voxel) olarak tutulur ve "marching cubes" ile
// yüzeye çevrilir. Heykel üzerindeki her işlem bir "op" (adım) olarak kaydedilir;
// böylece yapım aşamaları baştan sona tekrar oynatılabilir.
import * as THREE from 'three';
import { ChunkMesher } from './mesher.js';
import { CLAYS, WIRES } from './materials.js';
import { PRESETS, wireGeometry, samplePoints, wireLength, makeWireMaterial, twistedGeometries, supportPoints } from './armature.js';

const UP = new THREE.Vector3(0, 1, 0);
const ISO = 0.5;

export class Sculpture {
  constructor(resolution = 88) {
    this.res = resolution;
    this.group = new THREE.Group();

    this.clayMaterial = new THREE.MeshStandardMaterial({ color: '#b4603a', roughness: 0.85, metalness: 0 });
    this.mesher = new ChunkMesher(resolution, this.clayMaterial, ISO);
    this.field = this.mesher.field;
    this.group.add(this.mesher.group);

    this.armatureGroup = new THREE.Group();
    this.group.add(this.armatureGroup);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.78, 0.1, 48),
      new THREE.MeshStandardMaterial({ color: '#6b4a2f', roughness: 0.7 })
    );
    base.position.y = -1.05;
    base.receiveShadow = true;
    base.castShadow = true;
    this.base = base;
    this.group.add(base);

    this.cell = 2 / resolution;
    this.half = resolution / 2;
    this.reset();
  }

  reset() {
    this.field.fill(0);
    this.mesher.markAll();
    this.wires = [];
    this.butterflies = [];
    this.wireType = 'aluminyum';
    this.wireRadius = 0.016;
    this.setClay('terrakota');
    this.rebuildArmature();
  }

  setClay(key) {
    this.clayType = CLAYS[key] ? key : 'terrakota';
    const c = CLAYS[this.clayType];
    this.clayMaterial.color.set(this.silhouette ? '#111111' : c.color);
    this.clayMaterial.roughness = c.roughness;
  }

  setXray(on) {
    this.clayMaterial.transparent = on;
    this.clayMaterial.opacity = on ? 0.35 : 1;
    this.clayMaterial.depthWrite = !on;
    this.clayMaterial.needsUpdate = true;
  }

  // ---------- İskelet ----------
  rebuildArmature() {
    this.armatureGroup.traverse((m) => m.geometry?.dispose());
    this.armatureGroup.clear();
    const mat = makeWireMaterial(WIRES[this.wireType]);
    const steel = makeWireMaterial(WIRES.demir);
    const wood = new THREE.MeshStandardMaterial({ color: '#a07a4f', roughness: 0.9 });
    const tie = makeWireMaterial(WIRES.bakir);
    const add = (geo, m, wireIndex, kind = 'wire') => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true;
      mesh.userData = { wireIndex, kind };
      this.armatureGroup.add(mesh);
      return mesh;
    };
    this.wires.forEach((w, i) => {
      if (w.points.length < 2) return;
      const isSupport = w.kind === 'support';
      const m = isSupport ? steel : mat;
      if (w.twisted && !isSupport) {
        twistedGeometries(w.points, w.radius).forEach((g) => add(g, m, i));
        add(wireGeometry(w.points, w.radius * 0.9), new THREE.MeshBasicMaterial({ visible: false }), i); // seçim için
      } else {
        add(wireGeometry(w.points, w.radius), m, i);
      }
      const ends = [w.points[0], w.points[w.points.length - 1]];
      ends.forEach((p, k) => {
        if (isSupport && k === 0) {
          // Kaideye vidalı flanş
          const f = add(new THREE.CylinderGeometry(w.radius * 3.2, w.radius * 3.6, 0.03, 20), steel, i);
          f.position.set(p[0], -0.985, p[2]);
        } else {
          const sph = add(new THREE.SphereGeometry(w.radius * 1.5, 10, 8), m, i);
          sph.position.set(p[0], p[1], p[2]);
        }
      });
    });
    // Kelebekler: tele bağlı küçük tahta çarpılar; büyük kil kütlelerini taşır
    this.butterflies.forEach((b, i) => {
      const g = new THREE.Group();
      const stick = new THREE.BoxGeometry(0.09, 0.012, 0.012);
      const s1 = new THREE.Mesh(stick, wood), s2 = new THREE.Mesh(stick, wood);
      s1.rotation.z = Math.PI / 4; s2.rotation.z = -Math.PI / 4;
      [s1, s2].forEach((x) => { x.castShadow = true; x.userData = { butterflyIndex: i, kind: 'butterfly' }; });
      const n = new THREE.Vector3(...b.n).normalize();
      const off = 0.05;
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, off, 6), tie);
      t.position.set(0, 0, -off / 2); t.rotation.x = Math.PI / 2;
      t.userData = { butterflyIndex: i, kind: 'butterfly' };
      g.add(s1, s2, t);
      g.position.set(...b.p).addScaledVector(n, off);
      g.lookAt(g.position.clone().add(n));
      this.armatureGroup.add(g);
    });
  }

  setSilhouette(on) {
    this.clayMaterial.color.set(on ? '#111111' : CLAYS[this.clayType].color);
    this.clayMaterial.roughness = on ? 1 : CLAYS[this.clayType].roughness;
    this.clayMaterial.emissive?.set('#000000');
    this.silhouette = on;
  }

  // ---------- Alan yardımcıları ----------
  idx(i, j, k) {
    return i + j * this.res + k * this.res * this.res;
  }

  // Yerel koordinattaki yoğunluk (üç doğrusal aradeğerleme)
  sample(x, y, z) {
    const h = this.half, n = this.res;
    const gx = x * h + h, gy = y * h + h, gz = z * h + h;
    const i = Math.floor(gx), j = Math.floor(gy), k = Math.floor(gz);
    if (i < 0 || j < 0 || k < 0 || i >= n - 1 || j >= n - 1 || k >= n - 1) return 0;
    const fx = gx - i, fy = gy - j, fz = gz - k;
    const f = this.field, n2 = n * n;
    const q = i + j * n + k * n2;
    const c00 = f[q] * (1 - fx) + f[q + 1] * fx;
    const c10 = f[q + n] * (1 - fx) + f[q + n + 1] * fx;
    const c01 = f[q + n2] * (1 - fx) + f[q + n2 + 1] * fx;
    const c11 = f[q + n2 + n] * (1 - fx) + f[q + n2 + n + 1] * fx;
    return (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz;
  }

  normalAt(p, out = new THREE.Vector3()) {
    const e = this.cell;
    out.set(
      this.sample(p.x - e, p.y, p.z) - this.sample(p.x + e, p.y, p.z),
      this.sample(p.x, p.y - e, p.z) - this.sample(p.x, p.y + e, p.z),
      this.sample(p.x, p.y, p.z - e) - this.sample(p.x, p.y, p.z + e)
    );
    if (out.lengthSq() < 1e-10) out.set(0, 0, 1);
    return out.normalize();
  }

  // Yerel uzayda bir ışını kil yüzeyine kadar ilerletir.
  raycastClay(origin, dir, maxDist = 8) {
    const step = this.cell * 0.5;
    const p = new THREE.Vector3();
    // Kutuya giriş noktası
    const box = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
    const ray = new THREE.Ray(origin, dir);
    const entry = ray.intersectBox(box, new THREE.Vector3());
    if (!entry) return null;
    let t = origin.distanceTo(entry);
    let prev = 0;
    for (; t < maxDist; t += step) {
      p.copy(dir).multiplyScalar(t).add(origin);
      if (Math.abs(p.x) > 1.001 || Math.abs(p.y) > 1.001 || Math.abs(p.z) > 1.001) {
        if (t > origin.distanceTo(entry) + step) break;
        continue;
      }
      const v = this.sample(p.x, p.y, p.z);
      if (v >= ISO) {
        // İnce ayar
        let a = t - step, b = t;
        for (let i = 0; i < 6; i++) {
          const m = (a + b) / 2;
          p.copy(dir).multiplyScalar(m).add(origin);
          if (this.sample(p.x, p.y, p.z) >= ISO) b = m; else a = m;
        }
        p.copy(dir).multiplyScalar(b).add(origin);
        return { point: p.clone(), distance: b, normal: this.normalAt(p) };
      }
      prev = v;
    }
    return null;
  }

  // Bir küre bölgesindeki hücreleri dolaşır: cb(index, x, y, z, d2)
  forEachCell(c, r, cb) {
    const h = this.half, n = this.res;
    const gr = r * h;
    const gx = c.x * h + h, gy = c.y * h + h, gz = c.z * h + h;
    const i0 = Math.max(2, Math.floor(gx - gr)), i1 = Math.min(n - 3, Math.ceil(gx + gr));
    const j0 = Math.max(2, Math.floor(gy - gr)), j1 = Math.min(n - 3, Math.ceil(gy + gr));
    const k0 = Math.max(2, Math.floor(gz - gr)), k1 = Math.min(n - 3, Math.ceil(gz + gr));
    const r2 = r * r;
    this.mesher.markRange(i0, i1, j0, j1, k0, k1);
    for (let k = k0; k <= k1; k++) {
      const z = (k - h) / h, dz = z - c.z;
      for (let j = j0; j <= j1; j++) {
        const y = (j - h) / h, dy = y - c.y;
        for (let i = i0; i <= i1; i++) {
          const x = (i - h) / h, dx = x - c.x;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 <= r2) cb(i + j * n + k * n * n, x, y, z, d2);
        }
      }
    }
  }

  // ---------- Fırça ----------
  brush(tool, center, r, s) {
    const f = this.field;
    const n = this.res, n2 = n * n;
    const c = center.clone();
    const r2 = r * r;
    if (tool === 'bastir' || tool === 'sisir') {
      const nrm = this.normalAt(c);
      c.addScaledVector(nrm, tool === 'bastir' ? r * 0.55 : -r * 0.45);
    }
    if (tool === 'yumusat') {
      const updates = [];
      this.forEachCell(c, r, (q, x, y, z, d2) => {
        const w = (1 - d2 / r2) ** 2;
        const avg = (f[q - 1] + f[q + 1] + f[q - n] + f[q + n] + f[q - n2] + f[q + n2]) / 6;
        updates.push(q, f[q] + (avg - f[q]) * Math.min(1, s * 1.6) * w);
      });
      for (let i = 0; i < updates.length; i += 2) f[updates[i]] = updates[i + 1];
      return;
    }
    if (tool === 'duzle') {
      // Rende: yüzeyi bu noktadaki teğet düzleme yaklaştırır (planları bulmak için)
      const nrm = this.normalAt(center);
      const band = this.cell * 1.2;
      this.forEachCell(c, r, (q, x, y, z, d2) => {
        const w = (1 - d2 / r2) ** 2;
        const sd = (x - c.x) * nrm.x + (y - c.y) * nrm.y + (z - c.z) * nrm.z;
        const target = Math.min(1, Math.max(0, ISO - sd / (2 * band)));
        f[q] += (target - f[q]) * Math.min(1, s) * w * 0.6;
      });
      return;
    }
    if (tool === 'doku') {
      // Doku: tarak / sünger izi gibi küçük, tekrarlanabilir pürüzler
      this.forEachCell(c, r, (q, x, y, z, d2) => {
        const w = (1 - d2 / r2) ** 2;
        let h = (q * 2654435761) >>> 0;
        h = ((h ^ (h >>> 15)) * 2246822519) >>> 0;
        const rnd = (h & 0xffff) / 0xffff - 0.5;
        f[q] = Math.min(1, Math.max(0, f[q] + rnd * s * 0.5 * w));
      });
      return;
    }
    const amt = s * 0.35;
    this.forEachCell(c, r, (q, x, y, z, d2) => {
      const w = (1 - d2 / r2) ** 2;
      if (tool === 'ekle' || tool === 'sisir') f[q] = Math.min(1, f[q] + amt * w);
      else f[q] = Math.max(0, f[q] - amt * w * (tool === 'oy' ? 1.3 : 1));
    });
  }

  // Bir SDF'yi (işaretli uzaklık) alana kil olarak ekler.
  addSDF(c, reach, sdf) {
    const f = this.field;
    const band = this.cell * 1.2;
    this.forEachCell(c, reach + band * 2, (q, x, y, z) => {
      const d = sdf(x, y, z);
      const v = Math.min(1, Math.max(0, ISO - d / (2 * band)));
      if (v > f[q]) f[q] = v;
    });
  }

  shape(kind, c, nrm, size) {
    const w = nrm.clone().normalize();
    let u = new THREE.Vector3().crossVectors(UP, w);
    if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
    u.normalize();
    const v = new THREE.Vector3().crossVectors(w, u);
    const local = (x, y, z) => {
      const dx = x - c.x, dy = y - c.y, dz = z - c.z;
      return [dx * u.x + dy * u.y + dz * u.z, dx * v.x + dy * v.y + dz * v.z, dx * w.x + dy * w.y + dz * w.z];
    };
    const box = (p, bx, by, bz) => {
      const qx = Math.abs(p[0]) - bx, qy = Math.abs(p[1]) - by, qz = Math.abs(p[2]) - bz;
      const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
      return out + Math.min(Math.max(qx, qy, qz), 0);
    };
    const s = size;
    if (kind === 'top') this.addSDF(c, s, (x, y, z) => Math.hypot(x - c.x, y - c.y, z - c.z) - s);
    else if (kind === 'kup') this.addSDF(c, s * 1.3, (x, y, z) => box(local(x, y, z), s * 0.7, s * 0.7, s * 0.7) - s * 0.06);
    else if (kind === 'levha') this.addSDF(c, s * 1.5, (x, y, z) => box(local(x, y, z), s, s, s * 0.12) - s * 0.03);
    else if (kind === 'rulo') {
      const L = s * 1.3, R = s * 0.32;
      this.addSDF(c, L + R, (x, y, z) => {
        const p = local(x, y, z);
        const t = Math.max(-L, Math.min(L, p[0]));
        return Math.hypot(p[0] - t, p[1], p[2]) - R;
      });
    } else if (kind === 'koni') {
      const H = s * 1.5, R = s * 0.65;
      const k = Math.hypot(R, H);
      this.addSDF(c, H + R, (x, y, z) => {
        const p = local(x, y, z);
        const rad = Math.hypot(p[0], p[1]);
        const h = p[2];
        const side = (rad * H + h * R - R * H) / k;
        return Math.max(side, -h);
      });
    }
  }

  // Yapay zeka kil kütleleri: kapsüller (a→b, r) ve küreler (c, r), sonra yumuşatma
  blob(parts, smooth = 0) {
    const A = new THREE.Vector3(), B = new THREE.Vector3(), AB = new THREE.Vector3();
    for (const pt of parts) {
      const r = pt.r;
      if (pt.b) {
        A.fromArray(pt.a); B.fromArray(pt.b); AB.subVectors(B, A);
        const len2 = Math.max(1e-9, AB.lengthSq());
        const mid = A.clone().add(B).multiplyScalar(0.5);
        const reach = Math.sqrt(len2) / 2 + r;
        const ax = A.x, ay = A.y, az = A.z, bx = AB.x, by = AB.y, bz = AB.z;
        this.addSDF(mid, reach, (x, y, z) => {
          const t = Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / len2));
          return Math.hypot(x - ax - bx * t, y - ay - by * t, z - az - bz * t) - r;
        });
      } else {
        const c = new THREE.Vector3().fromArray(pt.a);
        this.addSDF(c, r, (x, y, z) => Math.hypot(x - c.x, y - c.y, z - c.z) - r);
      }
    }
    for (let i = 0; i < smooth; i++) this.smoothAll();
  }

  // Tüm kili bir kez hafifçe yumuşatır (birleşim yerlerindeki keskin çizgileri giderir)
  smoothAll() {
    const f = this.field, n = this.res, n2 = n * n;
    const out = new Float32Array(f.length);
    out.set(f);
    for (let k = 2; k < n - 2; k++) for (let j = 2; j < n - 2; j++) {
      let q = 2 + j * n + k * n2;
      for (let i = 2; i < n - 2; i++, q++) {
        const avg = (f[q - 1] + f[q + 1] + f[q - n] + f[q + n] + f[q - n2] + f[q + n2]) / 6;
        if (avg === 0 && f[q] === 0) continue;
        out[q] = f[q] * 0.5 + avg * 0.5;
      }
    }
    f.set(out);
    this.mesher.markAll();
  }

  // Telin çevresini kille sarar.
  wrap(thick) {
    for (const w of this.wires) {
      if (w.kind === 'support') continue;
      const pts = samplePoints(w.points, this.cell * 0.7);
      for (const p of pts) {
        this.addSDF(p, thick, (x, y, z) => Math.hypot(x - p.x, y - p.y, z - p.z) - thick);
      }
    }
  }

  // ---------- Kayıtlı adımları uygulama ----------
  applyOp(op) {
    switch (op.type) {
      case 'armature': {
        const preset = PRESETS[op.preset] || PRESETS.bos;
        if (op.wireType) this.wireType = op.wireType;
        this.wireRadius = op.radius || this.wireRadius;
        const supports = this.wires.filter((w) => w.kind === 'support');
        this.wires = [...supports, ...preset.wires().map((points) => ({ points, radius: this.wireRadius, twisted: !!op.twisted }))];
        this.butterflies = [];
        this.rebuildArmature();
        break;
      }
      case 'wire':
        this.wires.push({ points: op.points.map((p) => p.slice()), radius: op.radius || this.wireRadius, twisted: !!op.twisted });
        this.rebuildArmature();
        break;
      case 'moveJoint': {
        const w = this.wires[op.w];
        if (w && w.points[op.i]) { w.points[op.i] = op.p.slice(); this.rebuildArmature(); }
        break;
      }
      case 'insertJoint': {
        const w = this.wires[op.w];
        if (w) { w.points.splice(op.i, 0, op.p.slice()); this.rebuildArmature(); }
        break;
      }
      case 'deleteJoint': {
        const w = this.wires[op.w];
        if (w && w.points.length > 2) { w.points.splice(op.i, 1); this.rebuildArmature(); }
        break;
      }
      case 'wireProp': {
        const w = this.wires[op.w];
        if (w) {
          if (op.radius != null) w.radius = op.radius;
          if (op.twisted != null) w.twisted = op.twisted;
          this.rebuildArmature();
        }
        break;
      }
      case 'support':
        this.wires.push({ points: supportPoints(op.attach), radius: op.radius || 0.026, kind: 'support' });
        this.rebuildArmature();
        break;
      case 'butterfly':
        this.butterflies.push({ p: op.p.slice(), n: op.n.slice() });
        this.rebuildArmature();
        break;
      case 'removeButterfly':
        this.butterflies.splice(op.index, 1);
        this.rebuildArmature();
        break;
      case 'removeWire':
        this.wires.splice(op.index, 1);
        this.rebuildArmature();
        break;
      case 'wireType':
        this.wireType = op.wire;
        this.rebuildArmature();
        break;
      case 'clayType':
        this.setClay(op.clay);
        break;
      case 'wrap':
        this.wrap(op.thick);
        break;
      case 'shape': {
        const c = new THREE.Vector3(...op.c), n = new THREE.Vector3(...op.n);
        this.shape(op.shape, c, n, op.size);
        if (op.sym) this.shape(op.shape, new THREE.Vector3(-c.x, c.y, c.z), new THREE.Vector3(-n.x, n.y, n.z), op.size);
        break;
      }
      case 'stroke': {
        const p = new THREE.Vector3();
        for (const pt of op.pts) {
          p.set(pt[0], pt[1], pt[2]);
          this.brush(op.tool, p, op.r, op.s);
          if (op.sym) this.brush(op.tool, p.set(-pt[0], pt[1], pt[2]), op.r, op.s);
        }
        break;
      }
      case 'aiSkeleton':
        // Yapay zekanın kurduğu iskelet: mevcut tellerin yerini alır
        this.wires = op.wires.map((pts) => ({ points: pts.map((p) => p.slice()), radius: op.radius || this.wireRadius }));
        this.butterflies = [];
        this.rebuildArmature();
        break;
      case 'blob':
        this.blob(op.parts, op.smooth || 0);
        break;
      case 'clearClay':
        this.field.fill(0);
        this.mesher.markAll();
        break;
      case 'stage':
        break;
    }
  }

  applyAll(ops, upTo = ops.length) {
    this.reset();
    for (let i = 0; i < upTo; i++) this.applyOp(ops[i]);
    this.update();
  }

  update() {
    this.mesher.update();
  }

  // ---------- Ölçüm ve dışa aktarma ----------
  clayGeometry() {
    return this.mesher.geometry();
  }

  armatureGeometries() {
    const list = [];
    this.group.updateMatrixWorld(true);
    this.armatureGroup.traverse((m) => {
      if (!m.isMesh || m.material.visible === false) return;
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      list.push(g);
    });
    return list;
  }

  stats(realHeightCm = 30) {
    const g = this.clayGeometry();
    const pos = g.attributes.position.array;
    let vol = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < pos.length; i += 9) {
      a.fromArray(pos, i); b.fromArray(pos, i + 3); c.fromArray(pos, i + 6);
      vol += a.dot(b.cross(c)) / 6;
    }
    vol = Math.abs(vol);
    const box = new THREE.Box3();
    if (pos.length) box.setFromBufferAttribute(g.attributes.position);
    this.wires.forEach((w) => w.points.forEach((p) => box.expandByPoint(new THREE.Vector3(...p))));
    const h = box.isEmpty() ? 2 : Math.max(0.05, box.max.y - box.min.y);
    const k = realHeightCm / h; // yerel birim → cm
    const clay = CLAYS[this.clayType];
    const wire = WIRES[this.wireType];
    const volCm3 = vol * k ** 3;
    let lenLocal = 0, supLocal = 0;
    this.wires.forEach((w) => {
      const l = wireLength(w.points);
      if (w.kind === 'support') supLocal += l; else lenLocal += l * (w.twisted ? 2 : 1);
    });
    const mainWire = this.wires.find((w) => w.kind !== 'support');
    const wireDiamMm = (mainWire ? mainWire.radius : this.wireRadius) * 2 * k * 10;
    const wireLenCm = lenLocal * k;
    const wireMassG = Math.PI * (wireDiamMm / 20) ** 2 * wireLenCm * wire.density;
    g.dispose();
    return {
      triangles: pos.length / 9,
      volumeCm3: volCm3,
      clayKg: (volCm3 * clay.density) / 1000,
      wireLenM: wireLenCm / 100,
      wireDiamMm,
      wireMassG,
      supportLenCm: supLocal * k,
      butterflies: this.butterflies.length,
      size: box.isEmpty() ? null : box.getSize(new THREE.Vector3()).multiplyScalar(k),
    };
  }

  exportGeometry({ heightMm = 100, includeArmature = false, includeBase = false } = {}) {
    const parts = [this.clayGeometry()];
    if (includeArmature) parts.push(...this.armatureGeometries());
    if (includeBase) {
      this.base.updateMatrix();
      const bg = this.base.geometry.toNonIndexed();
      bg.applyMatrix4(this.base.matrix);
      parts.push(bg);
    }
    let total = 0;
    parts.forEach((p) => (total += p.attributes.position.count));
    const pos = new Float32Array(total * 3);
    let off = 0;
    parts.forEach((p) => {
      pos.set(p.attributes.position.array.subarray(0, p.attributes.position.count * 3), off);
      off += p.attributes.position.count * 3;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const h = Math.max(1e-6, bb.max.y - bb.min.y);
    const k = heightMm / h;
    // Yazıcı için: Z yukarı, tabanı z=0'da ortalanmış
    const m = new THREE.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    g.applyMatrix4(m);
    g.applyMatrix4(new THREE.Matrix4().makeScale(k, k, k));
    g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    g.computeVertexNormals();
    return g;
  }
}
