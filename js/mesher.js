// Parçalı (chunk) marching cubes.
// Kil alanı küçük küplere bölünür; fırça yalnızca dokunduğu parçaları yeniden
// hesaplatır. Böylece büyük heykellerde bile modelleme akıcı kalır.
import * as THREE from 'three';
import { edgeTable, triTable } from 'three/addons/MarchingCubes.js';

const C = 12; // bir parçadaki hücre sayısı (kenar başına)

// Kenar → iki köşe (Bourke sırası)
const EDGE_A = [0, 1, 3, 0, 4, 5, 7, 4, 0, 1, 2, 3];
const EDGE_B = [1, 2, 2, 3, 5, 6, 6, 7, 4, 5, 6, 7];
const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];

export class ChunkMesher {
  constructor(res, material, iso = 0.5) {
    this.n = res;
    this.iso = iso;
    this.field = new Float32Array(res * res * res);
    this.material = material;
    this.group = new THREE.Group();
    this.k = Math.ceil(res / C);
    this.meshes = new Array(this.k ** 3).fill(null);
    this.dirty = new Set();
    this.half = res / 2;
    // geçici tamponlar
    this._pos = new Float32Array(C * C * C * 15 * 3);
    this._nor = new Float32Array(C * C * C * 15 * 3);
  }

  markAll() {
    for (let i = 0; i < this.meshes.length; i++) this.dirty.add(i);
  }

  // Hücre aralığı değişti: ilgili parçaları (komşu payıyla) kirli işaretle
  markRange(i0, i1, j0, j1, k0, k1) {
    const cl = (v) => Math.max(0, Math.min(this.k - 1, v));
    const a0 = cl(Math.floor((i0 - 2) / C)), a1 = cl(Math.floor((i1 + 2) / C));
    const b0 = cl(Math.floor((j0 - 2) / C)), b1 = cl(Math.floor((j1 + 2) / C));
    const c0 = cl(Math.floor((k0 - 2) / C)), c1 = cl(Math.floor((k1 + 2) / C));
    for (let c = c0; c <= c1; c++) for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) this.dirty.add(a + b * this.k + c * this.k * this.k);
  }

  get isDirty() {
    return this.dirty.size > 0;
  }

  // Kirli parçaları yeniden oluştur. budgetMs: tek karede harcanacak en fazla süre.
  update(budgetMs = Infinity) {
    const t0 = performance.now();
    for (const id of this.dirty) {
      this.dirty.delete(id);
      this.buildChunk(id);
      if (performance.now() - t0 > budgetMs) break;
    }
  }

  grad(i, j, k, out, o) {
    const n = this.n, f = this.field, n2 = n * n;
    const q = i + j * n + k * n2;
    out[o] = (i > 0 ? f[q - 1] : 0) - (i < n - 1 ? f[q + 1] : 0);
    out[o + 1] = (j > 0 ? f[q - n] : 0) - (j < n - 1 ? f[q + n] : 0);
    out[o + 2] = (k > 0 ? f[q - n2] : 0) - (k < n - 1 ? f[q + n2] : 0);
  }

  buildChunk(id) {
    const n = this.n, k = this.k, f = this.field, n2 = n * n, iso = this.iso, h = this.half;
    const ca = id % k, cb = Math.floor(id / k) % k, cc = Math.floor(id / (k * k));
    const i0 = Math.max(1, ca * C), i1 = Math.min(n - 2, ca * C + C);
    const j0 = Math.max(1, cb * C), j1 = Math.min(n - 2, cb * C + C);
    const k0 = Math.max(1, cc * C), k1 = Math.min(n - 2, cc * C + C);
    const pos = this._pos, nor = this._nor;
    let count = 0;
    const val = new Float32Array(8);
    const vx = new Float32Array(36), vn = new Float32Array(36);
    const ga = new Float32Array(3), gb = new Float32Array(3);
    for (let z = k0; z < k1; z++) {
      for (let y = j0; y < j1; y++) {
        for (let x = i0; x < i1; x++) {
          let cube = 0;
          for (let c = 0; c < 8; c++) {
            const o = CORNER[c];
            const v = f[x + o[0] + (y + o[1]) * n + (z + o[2]) * n2];
            val[c] = v;
            if (v < iso) cube |= 1 << c;
          }
          const bits = edgeTable[cube];
          if (!bits) continue;
          for (let e = 0; e < 12; e++) {
            if (!(bits & (1 << e))) continue;
            const a = EDGE_A[e], b = EDGE_B[e];
            const va = val[a], vb = val[b];
            const t = Math.abs(vb - va) < 1e-6 ? 0.5 : (iso - va) / (vb - va);
            const A = CORNER[a], B = CORNER[b];
            const ax = x + A[0], ay = y + A[1], az = z + A[2];
            const bx = x + B[0], by = y + B[1], bz = z + B[2];
            vx[e * 3] = (ax + (bx - ax) * t - h) / h;
            vx[e * 3 + 1] = (ay + (by - ay) * t - h) / h;
            vx[e * 3 + 2] = (az + (bz - az) * t - h) / h;
            this.grad(ax, ay, az, ga, 0);
            this.grad(bx, by, bz, gb, 0);
            let nx = ga[0] + (gb[0] - ga[0]) * t, ny = ga[1] + (gb[1] - ga[1]) * t, nz = ga[2] + (gb[2] - ga[2]) * t;
            const l = Math.hypot(nx, ny, nz) || 1;
            vn[e * 3] = nx / l; vn[e * 3 + 1] = ny / l; vn[e * 3 + 2] = nz / l;
          }
          const base = cube << 4;
          for (let i = 0; triTable[base + i] !== -1; i += 3) {
            for (let m = 0; m < 3; m++) {
              const e = triTable[base + i + m] * 3;
              pos[count * 3] = vx[e]; pos[count * 3 + 1] = vx[e + 1]; pos[count * 3 + 2] = vx[e + 2];
              nor[count * 3] = vn[e]; nor[count * 3 + 1] = vn[e + 1]; nor[count * 3 + 2] = vn[e + 2];
              count++;
            }
          }
        }
      }
    }
    let mesh = this.meshes[id];
    if (!count) {
      if (mesh) { this.group.remove(mesh); mesh.geometry.dispose(); this.meshes[id] = null; }
      return;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, count * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(0, count * 3), 3));
    g.computeBoundingSphere();
    if (mesh) { mesh.geometry.dispose(); mesh.geometry = g; }
    else {
      mesh = new THREE.Mesh(g, this.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.meshes[id] = mesh;
      this.group.add(mesh);
    }
  }

  // Tüm parçaları tek bir geometri olarak döndürür
  geometry() {
    let total = 0;
    for (const m of this.meshes) if (m) total += m.geometry.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
    let off = 0;
    for (const m of this.meshes) {
      if (!m) continue;
      pos.set(m.geometry.attributes.position.array, off);
      nor.set(m.geometry.attributes.normal.array, off);
      off += m.geometry.attributes.position.array.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    return g;
  }
}
