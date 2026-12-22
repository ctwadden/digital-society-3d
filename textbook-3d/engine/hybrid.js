// hybrid.js: the "Hybrid" look Chad chose on 22 Dec 2026 (look test round 2, option C):
// a realistic object (aluminium, glass, studio reflections on a near-black surround) with the
// invisible thing (data) drawn as a glowing path with travelling particles.
// Use: const stage = createStage({ host, variant: 'dark', theme: 'hybrid' }); const hy = applyHybrid(stage);
// Studio Clay chapters never import this file, so they are unchanged.
//
// The four lookdev weak spots are fixed here for every chapter, not per scene:
//  1. Caption over the top label  -> one caption band at the bottom centre of the stage (setCaption), never near labels.
//  2. Flat closed view            -> softboxes on all four sides + a rim light that follows the camera, so every shot has a highlight edge.
//  3. Small detail part           -> focus(): the director brings the camera to the part (chapters make the key part big on its own shot).
//  4. Crossing leader lines       -> label rail: rows sorted by the anchors' screen height, elbow leaders through one shared column.
// Quality: ?quality=high|low, else the saved choice, else "auto" (starts high and drops to low if the first seconds run under 40 fps).
// Low = pixel ratio 1, no post-processing, no shadows: the Chromebook mode.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const ACCENT = { blue: 0x2F6FEB, amber: 0xF2A33A, teal: 0x2BB3A3, red: 0xE5484D };

export function resolveQuality() {
  const q = new URLSearchParams(location.search).get('quality');
  if (q === 'low' || q === 'high') return { value: q, auto: false };
  const saved = localStorage.getItem('tb3d.quality');
  if (saved === 'low' || saved === 'high') return { value: saved, auto: false };
  return { value: 'high', auto: true };
}

// A dark studio for reflections: bright softboxes on all four sides and overhead (fix 2).
function studioEnvironment(renderer) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color('#080b10');
  const panel = (w, h, x, y, z, power) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveIntensity: power, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m);
  };
  panel(0.55, 5, -2, 0, -2, 10); panel(0.4, 5, 2, 0, -2, 12);   // two tall strips behind (edge lines)
  panel(4, 2, 0, 4, 0, 8);                                        // overhead softbox
  panel(2, 2, 0, 1, 3, 5);                                        // front card
  panel(0.5, 3.6, 1.7, 0.6, -4.3, 5); panel(0.14, 4, -0.9, 0, -3.4, 12); // back hero band + thin edge strip
  panel(1.2, 2.4, -3.4, 0.4, 1.4, 4); panel(0.35, 3, 3.4, 0.6, 1.8, 7);    // side cards, left and right
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(studio, 0.04).texture;
  pmrem.dispose();
  return tex;
}

export function applyHybrid(stage, { bloom = { strength: 0.4, radius: 0.32, threshold: 1.3 }, envIntensity = 0.55 } = {}) {
  // threshold 1.3: only the glowing paths (emissive > 1, not tone-mapped) bloom; lit metal and glass do not
  const { renderer, scene, camera, controls } = stage;
  const quality = resolveQuality();
  document.documentElement.classList.add('theme-hybrid');

  // Light: the realistic studio from the lookdev, plus a rim that follows the camera (fix 2).
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = envIntensity;
  scene.traverse((o) => {
    if (!o.isLight) return;
    if (o.isHemisphereLight) o.intensity = 0.12;
    if (o.isDirectionalLight) o.castShadow = false;
  });
  renderer.shadowMap.enabled = false; // the contact decals do this job in Hybrid (cheaper, no hard slab shadows)
  renderer.toneMappingExposure = 1.0;
  const rim = new THREE.DirectionalLight(0x9db9ff, 1.3);
  scene.add(rim, rim.target);
  const _d = new THREE.Vector3(), _s = new THREE.Vector3();
  stage.onFrame(() => {
    _d.copy(controls.target).sub(camera.position).setY(0).normalize();     // looking direction, flat
    _s.set(-_d.z, 0, _d.x);                                                 // camera's right
    rim.position.copy(controls.target).addScaledVector(_d, 6).addScaledVector(_s, -2.5).setY(controls.target.y + 3.5);
    rim.target.position.copy(controls.target);
  });

  // Post-processing (high only): MSAA render target -> bloom on the glowing paths -> output.
  let composer = null;
  function buildComposer() {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(size.x, size.y), bloom.strength, bloom.radius, bloom.threshold));
    composer.addPass(new OutputPass());
  }
  function setQuality(q, { save = false } = {}) {
    quality.value = q;
    if (save) { localStorage.setItem('tb3d.quality', q); quality.auto = false; }
    document.documentElement.dataset.quality = q;
    renderer.setPixelRatio(q === 'low' ? 1 : Math.min(window.devicePixelRatio, 1.5));
    if (q === 'high') { if (!composer) buildComposer(); stage.setRenderFn(() => { renderer.info.autoReset = false; renderer.info.reset(); composer.render(); }); } // counts include every post pass
    else { renderer.info.autoReset = true; stage.setRenderFn(null); }
    stage.size();
    for (const f of qualityFns) f(q);
  }
  stage.onResize((w, h) => { if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); } });
  const qualityFns = [];
  setQuality(quality.value);

  // Auto: drop to low if the first ~4 s on screen average under 40 fps (school Chromebooks).
  if (quality.auto) {
    const check = setInterval(() => {
      const s = stage.fps.samples;
      if (s.length < 4) return;
      clearInterval(check);
      const avg = s.slice(0, 4).reduce((a, b) => a + b, 0) / 4;
      if (avg < 40 && quality.value === 'high') setQuality('low');
    }, 1000);
  }

  return { quality, setQuality, onQuality: (fn) => qualityFns.push(fn) };
}

// A glowing data path: an emissive tube along a curve with particles that travel along it in the
// real direction of flow. rate = particles per path (show real rates by changing it), speed = laps per second.
// One mesh for the tube; all particles of every path share one InstancedMesh (see createParticles).
export function glowPath(curve, color, { radius = 0.012, segments = 64, opacity = 1 } = {}) {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2), transparent: opacity < 1, opacity, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 6, false), mat);
  mesh.userData.curve = curve; mesh.userData.base = new THREE.Color(color);
  mesh.setCurve = (c) => { mesh.geometry.dispose(); mesh.geometry = new THREE.TubeGeometry(c, segments, radius, 6, false); mesh.userData.curve = c; };
  mesh.setLevel = (k) => { // 0 = dim (path not part of this step), 1 = full glow
    mat.color.copy(mesh.userData.base).multiplyScalar(0.3 + 1.9 * k);
  };
  return mesh;
}

// Particles for many paths in one draw call. streams: [{ path, n, speed, color, size }]
export function createParticles(maxN = 256) {
  const geo = new THREE.SphereGeometry(1, 10, 8);
  const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const mesh = new THREE.InstancedMesh(geo, mat, maxN);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const streams = [];
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), c = new THREE.Color();
  let t = 0;
  for (let i = 0; i < maxN; i++) mesh.setColorAt(i, c.set(0xffffff));
  return {
    mesh,
    set(list) { streams.length = 0; streams.push(...list); },
    update(dt, still) {
      if (!still) t += dt;
      let k = 0;
      for (const st of streams) {
        if (!st.path.visible) continue;
        const curve = st.path.userData.curve;
        for (let i = 0; i < st.n && k < maxN; i++, k++) {
          const u = still ? (i + 0.5) / st.n : ((i / st.n) + t * st.speed) % 1;
          curve.getPointAt(Math.min(Math.max(u, 0), 0.999), p); // u -> t mapping can round past 1 at the very end
          m.compose(p, q, s.setScalar(st.size || 0.022));
          mesh.setMatrixAt(k, m);
          mesh.setColorAt(k, c.set(st.color).multiplyScalar(2.6));
        }
      }
      mesh.count = k;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}

// The caption band (fix 1): one line at the bottom centre of the stage, with an optional colour key.
export function stageCaption(host) {
  const el = document.createElement('div');
  el.className = 'hy-caption'; el.setAttribute('aria-hidden', 'true'); el.hidden = true;
  host.appendChild(el);
  return {
    el,
    set(html) { el.hidden = !html; if (html) el.innerHTML = html; },
    key: (items) => items.map(([color, text]) => `<i style="background:${color}"></i>${text}`).join(''),
  };
}

// Label rail (fix 4): tags sit in a row above the picture (or a column at one side), assigned in the anchors'
// screen order every frame. Top row: each leader rises straight up from its anchor. Side column: each leader runs
// flat to one shared column, then to its row. Ordered ends + no shared segments = leaders never cross, from any angle.
// items: [{ id, html, anchor: () => THREE.Vector3 (world), tone }]
export function labelRail(stage, host, { side = 'top', top = 0.12, gap = 0.085, x = (w) => (w > 980 ? w - 560 : w - 16) } = {}) {
  // side 'top': a row of tags across the top of the picture (x = right limit). 'left' / 'right': a column (x = the column's edge).
  const rail = document.createElement('div'); rail.className = side === 'top' ? 'hy-rail' : 'hy-rail side'; rail.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.classList.add('hy-leaders');
  host.append(svg, rail);
  let items = [];
  const v = new THREE.Vector3();
  function set(list) {
    rail.innerHTML = ''; svg.innerHTML = '';
    items = list.map((it) => {
      const el = document.createElement('div'); el.className = `hy-tag ${it.tone || ''}`; el.innerHTML = it.html; rail.append(el);
      const line = document.createElementNS(svg.namespaceURI, 'path'); line.setAttribute('class', it.tone || ''); svg.append(line);
      return { ...it, el, line };
    });
  }
  function update() {
    if (!items.length) return;
    const w = host.clientWidth, h = host.clientHeight;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const cam = stage.camera;
    const pts = items.map((it) => {
      it.anchor(v); v.project(cam); // project() includes setViewOffset, so anchors match the shifted picture
      return { it, x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, back: v.z > 1 };
    });
    if (side === 'top') { // a row of tags above the scene, in the anchors' left-to-right order
      const maxX = typeof x === 'function' ? x(w, h) : w * x, y0 = typeof top === 'function' ? top(w, h) : h * top;
      const row = [...pts].sort((a, b) => a.x - b.x);
      let cur = 16;
      for (const p of row) { const tw = p.it.el.offsetWidth || 160; p.tw = tw; p.tx = Math.max(cur, p.x - tw / 2); cur = p.tx + tw + 14; }
      let over = cur - 14 - maxX; // pull the row back inside the picture, keeping order and gaps
      for (let k = row.length - 1; k >= 0 && over > 0; k--) { const p = row[k], room = k ? p.tx - (row[k - 1].tx + row[k - 1].tw + 14) : p.tx - 16; const d = Math.min(over, Math.max(0, room)); for (let m = k; m < row.length; m++) row[m].tx -= d; over -= d; }
      for (const p of row) {
        const th = p.it.el.offsetHeight || 40, cx = p.tx + p.tw / 2, by = y0 + th / 2;
        p.it.el.style.left = `${p.tx}px`; p.it.el.style.right = 'auto'; p.it.el.style.top = `${y0}px`;
        // vertical from the anchor, then a short ordered diagonal into the tag: verticals at distinct x never cross
        p.it.line.setAttribute('d', p.back ? '' : `M ${p.x} ${p.y} V ${by + 22} L ${cx} ${by + 4}`);
        p.it.line.style.opacity = p.back ? 0 : '';
      }
      return;
    }
    const right = side === 'right';
    const endX = typeof x === 'function' ? x(w, h) : w * x; // x: fraction of the stage width, or (w, h) => px
    // the shared elbow column sits between the anchors and the rail
    const colX = right ? Math.min(endX - 30, Math.max(...pts.map((p) => p.x)) + 30) : Math.max(endX + 30, Math.min(...pts.map((p) => p.x)) - 30);
    [...pts].sort((a, b) => a.y - b.y).forEach((p, row) => {
      const y = h * (top + row * gap);
      p.it.el.style.top = `${y}px`;
      p.it.el.style.left = right ? `${endX}px` : 'auto';
      p.it.el.style.right = right ? 'auto' : `${w - endX}px`;
      const edge = right ? endX - 6 : endX + 6;
      p.it.line.setAttribute('d', p.back ? '' : `M ${p.x} ${p.y} H ${colX} L ${right ? edge - 18 : edge + 18} ${y} H ${edge}`);
      p.it.line.style.opacity = p.back ? 0 : '';
    });
  }
  stage.onFrame(update);
  return { set, clear: () => set([]), update, el: rail };
}
