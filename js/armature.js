// İskelet (armatür) şablonları ve tel geometrisi.
// Koordinatlar heykel alanının yerel koordinatlarındadır: -1 … 1, y yukarı.
// Kaide y = -1 düzlemindedir.
import * as THREE from 'three';

function circle(cx, cy, cz, r, plane = 'xy', n = 14) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a) * r, s = Math.sin(a) * r;
    if (plane === 'xy') pts.push([cx + c, cy + s, cz]);
    else if (plane === 'yz') pts.push([cx, cy + s, cz + c]);
    else pts.push([cx + c, cy, cz + s]);
  }
  return pts;
}

export const PRESETS = {
  bos: {
    name: 'Boş: kendim kuracağım',
    desc: 'Sadece kaideden yükselen tek çubuk. İskeleti tel tel kendin kur.',
    wires: () => [[[0, -1, 0], [0, -0.2, 0]]],
  },
  insan: {
    name: 'Ayakta insan figürü',
    desc: 'Bacaklar, gövde, kollar ve baş',
    wires: () => [
      [[0, -1, -0.18], [0, -0.7, -0.15], [0, -0.12, -0.04]],
      [[-0.13, -0.97, 0.04], [-0.11, -0.55, 0], [-0.08, -0.12, 0], [0.08, -0.12, 0], [0.11, -0.55, 0], [0.13, -0.97, 0.04]],
      [[0, -0.12, 0], [0, 0.15, 0.01], [0, 0.36, 0], [0, 0.48, 0.02]],
      [[-0.42, -0.1, 0.06], [-0.3, 0.12, 0.02], [-0.17, 0.36, 0], [0.17, 0.36, 0], [0.3, 0.12, 0.02], [0.42, -0.1, 0.06]],
      circle(0, 0.6, 0.02, 0.11, 'yz', 12),
    ],
  },
  bust: {
    name: 'Büst (baş ve omuzlar)',
    desc: 'Portre çalışmaları için',
    wires: () => [
      [[0, -1, 0], [0, -0.45, 0], [0, 0.05, 0.02]],
      [[-0.55, -0.62, 0], [-0.3, -0.42, 0], [0, -0.38, 0], [0.3, -0.42, 0], [0.55, -0.62, 0]],
      circle(0, 0.32, 0.03, 0.28, 'yz', 16),
      circle(0, 0.32, 0.03, 0.24, 'xy', 16),
    ],
  },
  hayvan: {
    name: 'Dört ayaklı hayvan',
    desc: 'Gövde, dört bacak, boyun ve kuyruk',
    wires: () => [
      [[-0.55, -0.98, -0.15], [-0.48, -0.55, -0.1], [-0.45, -0.25, 0], [0.4, -0.25, 0], [0.45, -0.55, -0.1], [0.5, -0.98, -0.15]],
      [[-0.55, -0.98, 0.15], [-0.48, -0.55, 0.1], [-0.45, -0.25, 0]],
      [[0.4, -0.25, 0], [0.45, -0.55, 0.1], [0.5, -0.98, 0.15]],
      [[0.4, -0.25, 0], [0.55, 0.05, 0], [0.7, 0.2, 0], [0.82, 0.12, 0]],
      [[-0.45, -0.25, 0], [-0.65, -0.3, 0], [-0.8, -0.5, 0]],
    ],
  },
  spiral: {
    name: 'Soyut spiral',
    desc: 'Modern / soyut heykel için kıvrımlı tel',
    wires: () => {
      const pts = [[0, -1, 0]];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const a = t * Math.PI * 4;
        const r = 0.12 + 0.35 * Math.sin(t * Math.PI);
        pts.push([Math.cos(a) * r, -0.9 + t * 1.65, Math.sin(a) * r]);
      }
      return [pts];
    },
  },
  el: {
    name: 'El',
    desc: 'Bilek, avuç ve beş parmak',
    wires: () => {
      const w = [[[0, -1, 0], [0, -0.5, 0], [0, -0.1, 0]]];
      const fingers = [[-0.28, 0.35, 0.05, -0.38, -0.05], [-0.12, 0.6, 0, -0.14, 0.05], [0.02, 0.68, 0, 0.0, 0.05], [0.15, 0.6, 0, 0.13, 0.05], [0.26, 0.45, 0, 0.24, 0.05]];
      fingers.forEach(([x, y, z, bx], i) => {
        if (i === 0) w.push([[-0.05, -0.1, 0.03], [-0.2, 0.05, 0.06], [x, y - 0.1, z + 0.05], [x - 0.05, y, z + 0.08]]);
        else w.push([[bx * 0.4, -0.05, 0], [bx, 0.2, 0], [x, y, z]]);
      });
      return w;
    },
  },
};

export function makeWireMaterial(wire) {
  return new THREE.MeshStandardMaterial({ color: wire.color, metalness: wire.metalness, roughness: wire.roughness });
}

// Bir telin tüp geometrisini oluşturur (yerel koordinatlarda).
export function wireGeometry(points, radius) {
  const v = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  if (v.length < 2) return null;
  const parts = [];
  if (v.length === 2) {
    const curve = new THREE.LineCurve3(v[0], v[1]);
    parts.push(new THREE.TubeGeometry(curve, 4, radius, 8, false));
  } else {
    const curve = new THREE.CatmullRomCurve3(v, false, 'centripetal');
    parts.push(new THREE.TubeGeometry(curve, Math.max(8, v.length * 8), radius, 8, false));
  }
  return parts[0];
}

// Telin örnek noktaları (kil sarma ve uzunluk hesabı için).
export function samplePoints(points, step = 0.02) {
  const v = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  if (v.length < 2) return v;
  const curve = v.length === 2 ? new THREE.LineCurve3(v[0], v[1]) : new THREE.CatmullRomCurve3(v, false, 'centripetal');
  const len = curve.getLength();
  const n = Math.max(2, Math.ceil(len / step));
  return curve.getSpacedPoints(n);
}

export function wireLength(points) {
  const s = samplePoints(points, 0.01);
  let l = 0;
  for (let i = 1; i < s.length; i++) l += s[i].distanceTo(s[i - 1]);
  return l;
}

// Çift bükümlü tel: iki ince tel birbirinin etrafında döner.
export function twistedGeometries(points, radius) {
  const v = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  if (v.length < 2) return [];
  const curve = v.length === 2 ? new THREE.LineCurve3(v[0], v[1]) : new THREE.CatmullRomCurve3(v, false, 'centripetal');
  const len = curve.getLength();
  const n = Math.max(24, Math.ceil(len / 0.01));
  const frames = curve.computeFrenetFrames(n, false);
  const twists = len / (radius * 10); // her ~10 yarıçapta bir tur
  const r = radius * 0.55;
  const out = [];
  for (const phase of [0, Math.PI]) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = phase + t * twists * Math.PI * 2;
      const p = curve.getPointAt(t);
      p.addScaledVector(frames.normals[i], Math.cos(a) * r).addScaledVector(frames.binormals[i], Math.sin(a) * r);
      pts.push(p);
    }
    out.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, radius * 0.5, 6, false));
  }
  return out;
}

// Destek demiri: kaidenin arkasından yükselen ve figürün belinden tutan L biçimli boru.
export function supportPoints(attach) {
  const [x, y, z] = attach;
  const backZ = Math.min(-0.5, z - 0.35);
  return [[x, -1.0, backZ], [x, y, backZ], [x, y, z]];
}

// İnsan figürü oran kılavuzu (7,5 baş kanonu): baş ölçüsüne göre işaret noktaları
export const CANON = [
  [0, 'Tepe'],
  [1, 'Çene'],
  [2, 'Göğüs ucu'],
  [3, 'Göbek'],
  [4, 'Kasık'],
  [5, 'Uyluk ortası'],
  [6, 'Diz altı'],
  [7, 'Baldır'],
  [7.5, 'Taban'],
];
