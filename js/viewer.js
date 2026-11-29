// 3B sahne: kamera, ışıklar, döner tabla, yörünge kontrolü.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

export class Viewer {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#e9e4db');
    this.scene.fog = new THREE.Fog('#e9e4db', 8, 18);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.05, 50);
    this.camera.position.set(2.6, 1.2, 3.4);

    this.scene.add(new THREE.HemisphereLight('#fff8ee', '#7a6a5a', 0.9));
    const key = new THREE.DirectionalLight('#ffffff', 2.0);
    key.position.set(3, 5, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -2.5; key.shadow.camera.right = 2.5;
    key.shadow.camera.top = 2.5; key.shadow.camera.bottom = -2.5;
    key.shadow.bias = -0.0005;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#ffe2c4', 0.7);
    rim.position.set(-4, 2, -3);
    this.scene.add(rim);

    // Atölye masası
    const table = new THREE.Mesh(
      new THREE.CircleGeometry(6, 64),
      new THREE.MeshStandardMaterial({ color: '#d6cfc3', roughness: 1 })
    );
    table.rotation.x = -Math.PI / 2;
    table.position.y = -1.1;
    table.receiveShadow = true;
    this.scene.add(table);
    this.table = table;
    const grid = new THREE.GridHelper(6, 30, '#b9b0a2', '#cec6b9');
    grid.position.y = -1.099;
    this.scene.add(grid);
    this.grid = grid;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(0, -0.1, 0);
    this.controls.enableDamping = true;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 10;
    this.controls.update();

    this.onFrame = null;
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
    this.resize();
    this._running = true;
    const loop = () => {
      if (!this._running) return;
      requestAnimationFrame(loop);
      this.onFrame && this.onFrame();
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setSilhouette(on) {
    this.table.visible = !on;
    this.grid.visible = !on;
    this.scene.background.set(on ? '#f7f3ec' : '#e9e4db');
  }

  setView(name) {
    const d = this.camera.position.distanceTo(this.controls.target);
    const t = this.controls.target;
    const dirs = { on: [0, 0, 1], arka: [0, 0, -1], sag: [1, 0, 0], sol: [-1, 0, 0], ust: [0, 1, 0.001], perspektif: [0.6, 0.3, 0.75] };
    const v = new THREE.Vector3(...(dirs[name] || dirs.perspektif)).normalize().multiplyScalar(d);
    this.camera.position.copy(t).add(v);
    this.controls.update();
  }

  thumbnail(size = 320) {
    this.renderer.render(this.scene, this.camera);
    const src = this.canvas;
    const c = document.createElement('canvas');
    const ar = src.width / src.height;
    c.width = size; c.height = Math.round(size * 0.75);
    const ctx = c.getContext('2d');
    const tw = c.width, th = c.height;
    let sw = src.width, sh = src.width / (tw / th);
    if (sh > src.height) { sh = src.height; sw = sh * (tw / th); }
    ctx.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, tw, th);
    void ar;
    return c.toDataURL('image/jpeg', 0.8);
  }

  dispose() {
    this._running = false;
    this._ro.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
