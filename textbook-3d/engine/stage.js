// stage.js: one renderer setup for every chapter (Studio Clay lighting, shadows,
// resize, pause when hidden, fps meter, reduced motion). Chapters never copy this.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

export function hasWebGL() {
  if (new URLSearchParams(location.search).has('nowebgl')) return false;
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

export function prefersReducedMotion() {
  const q = new URLSearchParams(location.search);
  if (q.get('motion') === 'off') return true;
  if (q.get('motion') === 'on') return false;
  const saved = localStorage.getItem('tb3d.motion');
  if (saved) return saved === 'off';
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * createStage({ host, variant: 'dark' | 'light' })
 * Returns { THREE, renderer, scene, camera, controls, labels, onFrame, setViewOffset, setRunning, fps, reduced }
 */
export function createStage({ host, variant = 'dark', fov = 32 } = {}) {
  const reduced = { value: prefersReducedMotion() };
  document.documentElement.classList.toggle('reduce-motion', reduced.value);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = variant === 'dark' ? 1.05 : 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = 'labels';
  host.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = variant === 'dark' ? 0.32 : 0.6;

  const camera = new THREE.PerspectiveCamera(fov, 1, 0.05, 100);
  camera.position.set(0, 0.6, 5);

  // Light like a product shot: warm key from upper left with soft shadows, cool fill from the right.
  const key = new THREE.DirectionalLight(0xfff1dc, variant === 'dark' ? 2.4 : 2.2);
  key.position.set(-4, 5, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -2; key.shadow.camera.right = 2; key.shadow.camera.top = 2; key.shadow.camera.bottom = -2;
  key.shadow.camera.near = 1; key.shadow.camera.far = 14;
  key.shadow.radius = 6; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbcd2ff, variant === 'dark' ? 0.75 : 0.6);
  fill.position.set(5, 1.5, 2);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0x8fb2ff, variant === 'dark' ? 1.1 : 0.4);
  rim.position.set(1, 2, -5);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xcfdcff, 0x1a1f2c, variant === 'dark' ? 0.35 : 0.5));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.enableZoom = false;          // wheel scrolls the page; zoom buttons instead
  controls.rotateSpeed = 0.6;
  controls.minPolarAngle = Math.PI * 0.18;
  controls.maxPolarAngle = Math.PI * 0.62; // keeps the floor below the object
  controls.minDistance = 1.6; controls.maxDistance = 9;

  // ---- loop, resize, pause ----
  const frameFns = [], resizeFns = [];
  let renderFn = null; // a theme (hybrid.js) may render through post-processing instead
  const view = { x: 0, y: 0 };
  let running = true, visible = !document.hidden, raf = 0, last = performance.now();
  const fps = { now: 0, samples: [] };
  let fpsAcc = 0, fpsFrames = 0;

  function size() {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false);
    labelRenderer.setSize(w, h);
    camera.aspect = w / h;
    applyView();
    for (const f of resizeFns) f(w, h);
  }
  function applyView() {
    const w = host.clientWidth, h = host.clientHeight;
    if (view.x || view.y) camera.setViewOffset(w, h, view.x, view.y, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  // Shift the picture sideways (so the object sits beside the text column). px of screen.
  function setViewOffset(x, y = 0) { view.x = x; view.y = y; applyView(); }

  function tick(t) {
    raf = 0;
    if (!running || !visible) return;
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    fpsAcc += dt; fpsFrames++;
    if (fpsAcc >= 1) { fps.now = Math.round(fpsFrames / fpsAcc); fps.samples.push(fps.now); if (fps.samples.length > 120) fps.samples.shift(); fpsAcc = 0; fpsFrames = 0; }
    for (const f of frameFns) f(dt, t / 1000);
    controls.update();
    renderFn ? renderFn() : renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  }
  function start() { if (!raf && running && visible) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function setRunning(on) { running = on; if (on) start(); }
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; start(); });
  new ResizeObserver(size).observe(host);
  size();
  start();

  window.__stage = { fps, renderer, info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }) };

  return {
    THREE, renderer, scene, camera, controls, labelRenderer, key, reduced, fps,
    onFrame: (fn) => frameFns.push(fn),
    onResize: (fn) => resizeFns.push(fn),
    setRenderFn: (fn) => { renderFn = fn; },
    setViewOffset, view, setRunning, size,
    renderOnce: () => { controls.update(); renderFn ? renderFn() : renderer.render(scene, camera); labelRenderer.render(scene, camera); },
  };
}

// A soft contact shadow under an object, drawn once into a canvas (no texture files).
export function contactShadow(radius = 1.2, strength = 0.55) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, `rgba(0,0,0,${strength})`); grd.addColorStop(0.45, `rgba(0,0,0,${strength * 0.45})`); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = -1;
  return m;
}

// Easing used for every camera move in the book.
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
