// One step count's journey (3.1 Data · 4.4 Health · Systems).
// The 3D diorama, the scroll story, the Notice simulation, the quiz, the dashboard-builder
// task, the portfolio and the hand-in. Every number comes from health.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createStage, hasWebGL, contactShadow } from '../../engine/stage.js';
import { createDirector } from '../../engine/director.js';
import { makeLabel } from '../../engine/labels.js';
import { createScroller, watchStageRegions } from '../../engine/scroller.js';
import { renderQuiz } from '../../engine/quiz.js';
import { renderGlossary } from '../../engine/glossary.js';
import { initBook, unlock, initGates, teacher } from '../../engine/book.js';
import * as H from './health.js';

const FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSfX-xG8F4IAiTwe5ajSf9x-6cKzKPPUnNTRWXMtIc-fnny4Ww/viewform'; // Health Day 2 Form, student link
const html = document.documentElement;
const Q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const webgl = hasWebGL();
if (!webgl) html.classList.add('no-webgl');
if (Q.has('capture')) html.classList.add('capture');
if (teacher) $('.teacher-badge').hidden = false;

/* ------------------------------------------------------------------ the model */
const town = H.buildTown();
const J = Object.fromEntries(Object.keys(H.FAULTS).map((f) => [f, H.journey(town, f)]));
const hoodName = H.hoodName, fmt = H.fmt;

/* ------------------------------------------------------------------ book chrome */
initBook({
  chapters: [
    { title: '3.4 How data travels' },
    { title: '3.1 / 4.4 One step count\'s journey', href: './', current: true },
    { title: '3.2 Who chose your feed?', href: '../3-2-feed-algorithm/' },
  ],
  onMotionChange: (off) => { if (stage) stage.reduced.value = off; },
});
initGates();

/* ------------------------------------------------------------------ 3D */
const C = { blue: 0x2F6FEB, amber: 0xF2A33A, teal: 0x2BB3A3, red: 0xE5484D };
const clay = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.62, metalness: 0, clearcoat: 0.1, clearcoatRoughness: 0.5, ...o });
const glass = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.9, roughness: 0.18, thickness: 0.08, ior: 1.45, transparent: true, ...o });
const rbox = (w, h, d, r = 0.04) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));

let stage, director, S = null; // S = scene parts
const ST = { // station positions (x, z) on the plinth, matching the Codex style frame
  1: [-2.9, -1.15], 2: [-1.35, -1.15], 3: [0.2, -1.15], 4: [1.75, -1.15],
  5: [2.45, 1.15], 6: [0.0, 1.15], 7: [-2.45, 1.15],
};

function canvasTex(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { c, g: c.getContext('2d'), tex };
}
// Merge several (geometry, position) pieces that share one material into one mesh (one draw call).
function merged(pieces, material) {
  const geos = pieces.map(([geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0]) => { const g = geo.clone(); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))); g.translate(x, y, z); return g.index ? g.toNonIndexed() : g; });
  geos.forEach((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); });
  return new THREE.Mesh(mergeGeometries(geos, false), material);
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

function buildScene() {
  stage = createStage({ host: $('#stage'), variant: 'dark', fov: 30 });
  const sc = stage.key.shadow.camera; sc.left = -5.5; sc.right = 5.5; sc.top = 5.5; sc.bottom = -5.5; sc.far = 20; sc.updateProjectionMatrix();
  stage.key.position.set(-5, 8, 5);
  stage.controls.maxDistance = 14; stage.controls.minDistance = 2.2;
  const root = new THREE.Group(); stage.scene.add(root);
  const parts = { root, labels: [], pads: {} };

  // plinth
  const plinth = new THREE.Mesh(rbox(8.8, 0.34, 4.5, 0.16), clay(0x232A3A, { roughness: 0.75 }));
  plinth.position.y = -0.17; plinth.receiveShadow = true; root.add(plinth);
  const cs = contactShadow(5.2, 0.55); cs.scale.set(1, 0.6, 1); cs.position.y = -0.345; root.add(cs);

  // pads with a status ring
  const padGeo = new THREE.CylinderGeometry(0.6, 0.64, 0.1, 48);
  const pads = merged(Object.values(ST).map(([x, z]) => [padGeo, x, 0.05, z]), clay(0x323A4F, { roughness: 0.7 }));
  pads.receiveShadow = true; root.add(pads);
  // the 7 status rings: one instanced mesh, coloured per station (one draw call)
  parts.rings = new THREE.InstancedMesh(new THREE.TorusGeometry(0.62, 0.018, 10, 72), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 7);
  parts.rings.frustumCulled = false; root.add(parts.rings);
  for (const [k, [x, z]] of Object.entries(ST)) {
    const m4 = new THREE.Matrix4().compose(new THREE.Vector3(x, 0.1, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1));
    parts.rings.setMatrixAt(+k - 1, m4); parts.rings.setColorAt(+k - 1, new THREE.Color(RING.idle));
    parts.pads[k] = { i: +k - 1 };
    const lab = makeLabel(`<span class="num">${k}</span> ${['', 'Sensor', 'Record', 'Stored', 'Shared (cloud)', 'Combined', 'Dashboard', 'Decision'][k]}`, { lead: false });
    lab.position.set(x, 0.12, z + (z < 0 ? 0.78 : 0.82)); root.add(lab); lab.userData.station = +k; parts.labels.push(lab);
  }

  // the glass track: out along the back row, U-turn, back along the front row
  const pts = [[-3.9, -0.3], [-2.9, -0.32], [-1.35, -0.3], [0.2, -0.32], [1.75, -0.3], [3.0, -0.28], [3.75, 0.0], [3.0, 0.3], [2.45, 0.32], [0.0, 0.3], [-2.45, 0.32], [-3.6, 0.3]];
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0.07, z)), false, 'centripetal');
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, 0.045, 12), glass({ color: 0xBFD3FF, emissive: C.blue, emissiveIntensity: 0.35, roughness: 0.25 }));
  root.add(tube);
  parts.curve = curve;
  // arc-length lookup table: 800 evenly spaced points, so every frame is a cheap array read
  const LUT = curve.getSpacedPoints(800);
  parts.at = (u, out) => { const f = THREE.MathUtils.clamp(Number.isFinite(u) ? u : 0, 0, 1) * 800, i = Math.min(799, Math.floor(f)); return out.copy(LUT[i]).lerp(LUT[i + 1], f - i); };
  // u (0–1) along the track nearest each station
  parts.u = {};
  for (const [k, [x, z]] of Object.entries(ST)) {
    let best = 0, bd = 1e9;
    for (let i = 0; i <= 400; i++) { const p = curve.getPointAt(i / 400); const d = (p.x - x) ** 2 + (p.z - (z < 0 ? -0.3 : 0.3)) ** 2; if (d < bd) { bd = d; best = i / 400; } }
    parts.u[k] = best;
  }
  // the datum: one amber bead (our step count) + a stream of records along the track
  parts.datum = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: C.amber, emissiveIntensity: 1.6 }));
  root.add(parts.datum);
  const flowN = 36;
  parts.flow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), flowN); parts.flow.frustumCulled = false;
  parts.flow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(flowN * 3), 3);
  root.add(parts.flow);

  // ---- 1 sensor: a faceless clay walker + a live accelerometer screen ----
  const figMat = clay(0x8A94AD, { roughness: 0.6 });
  function figure(scale = 1, mat = figMat) {
    const g = new THREE.Group();
    const body = merged([[new THREE.CapsuleGeometry(0.13, 0.28, 6, 16), 0, 0.62, 0], [new THREE.SphereGeometry(0.105, 24, 16), 0, 0.93, 0]], mat); g.add(body);
    const head = body;
    const limb = (r, len) => { const pivot = new THREE.Group(); const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mat); m.position.y = -len / 2 - r; pivot.add(m); return pivot; };
    const legL = limb(0.05, 0.24), legR = limb(0.05, 0.24); legL.position.set(0, 0.44, 0.06); legR.position.set(0, 0.44, -0.06);
    const armL = limb(0.038, 0.2), armR = limb(0.038, 0.2); armL.position.set(0, 0.76, 0.16); armR.position.set(0, 0.76, -0.16);
    g.add(legL, legR, armL, armR);
    body.castShadow = true;
    g.scale.setScalar(scale);
    return { g, legL, legR, armL, armR, body, head };
  }
  // A still figure (no animation): one merged mesh, arms slightly forward.
  function stillFigure(scale, mat) {
    const L = 0.24, A = 0.2;
    const m = merged([
      [new THREE.CapsuleGeometry(0.13, 0.28, 6, 16), 0, 0.62, 0], [new THREE.SphereGeometry(0.105, 24, 16), 0, 0.93, 0],
      [new THREE.CapsuleGeometry(0.05, L, 4, 10), 0, 0.44 - L / 2 - 0.05, 0.06], [new THREE.CapsuleGeometry(0.05, L, 4, 10), 0, 0.44 - L / 2 - 0.05, -0.06],
      [new THREE.CapsuleGeometry(0.038, A, 4, 10), 0.07, 0.76 - A / 2 - 0.02, 0.16, 0, 0, 0.5], [new THREE.CapsuleGeometry(0.038, A, 4, 10), 0.07, 0.76 - A / 2 - 0.02, -0.16, 0, 0, 0.5],
    ], mat);
    m.castShadow = true; const g = new THREE.Group(); g.add(m); g.scale.setScalar(scale); return { g };
  }
  const walker = figure(1.15);
  walker.g.position.set(ST[1][0], 0.1, ST[1][1]); walker.g.rotation.y = 0; // walks toward +x, along the track
  root.add(walker.g);
  const pocketPhone = new THREE.Mesh(rbox(0.05, 0.13, 0.08, 0.012), clay(0x2F6FEB, { emissive: C.blue, emissiveIntensity: 0.5 }));
  pocketPhone.position.set(0.0, 0.5, 0.15); walker.g.add(pocketPhone);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.016, 8, 20), clay(0x2BB3A3, { emissive: C.teal, emissiveIntensity: 0.6 }));
  band.rotation.x = Math.PI / 2; band.position.set(0, -0.2, 0); walker.armL.add(band);
  parts.walker = { ...walker, pocketPhone, band };

  const scr = canvasTex(768, 360);
  const screen = new THREE.Group();
  const panel = new THREE.Mesh(rbox(1.5, 0.72, 0.035, 0.05), glass({ color: 0xDCE6FF, roughness: 0.3, transmission: 0.6 }));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.675), new THREE.MeshBasicMaterial({ map: scr.tex, transparent: true, toneMapped: false }));
  face.position.z = 0.02; screen.add(panel, face);
  screen.position.set(ST[1][0], 1.75, ST[1][1] - 0.2); root.add(screen);
  parts.scr = scr; parts.screen = screen;

  // ---- 2 the record card ----
  const rec = canvasTex(640, 400);
  const card = new THREE.Group();
  const cardBody = new THREE.Mesh(rbox(1.02, 0.66, 0.045, 0.06), glass({ color: 0xEAF0FF, roughness: 0.22, transmission: 0.75 }));
  const cardFace = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.6125), new THREE.MeshBasicMaterial({ map: rec.tex, transparent: true, toneMapped: false }));
  cardFace.position.z = 0.025; card.add(cardBody, cardFace);
  card.position.set(ST[2][0], 0.62, ST[2][1]); card.rotation.x = -0.12; root.add(card);
  const stand = new THREE.Mesh(rbox(0.5, 0.06, 0.22, 0.02), clay(0x3A4256)); stand.position.set(ST[2][0], 0.13, ST[2][1]); root.add(stand);
  parts.rec = rec; parts.card = card;

  // ---- 3 stored on the phone ----
  const phone = new THREE.Group();
  const pBody = new THREE.Mesh(rbox(0.46, 0.9, 0.07, 0.07), clay(0x3A4256, { clearcoat: 0.6, roughness: 0.4 }));
  const pScreen = new THREE.Mesh(rbox(0.41, 0.84, 0.01, 0.05), new THREE.MeshStandardMaterial({ color: 0x0c1a3a, emissive: C.blue, emissiveIntensity: 0.55, roughness: 0.2 }));
  pScreen.position.z = 0.037; phone.add(pBody, pScreen);
  phone.position.set(ST[3][0] - 0.2, 0.58, ST[3][1]); phone.rotation.set(-0.08, 0.25, 0); root.add(phone);
  const drawers = new THREE.Group();
  const dBox = merged([0, 1, 2].map((i) => [rbox(0.42, 0.11, 0.36, 0.03), 0, 0.17 + i * 0.125, 0]), clay(0x5B6680)); dBox.castShadow = true; drawers.add(dBox);
  drawers.add(merged([0, 1, 2].map((i) => [rbox(0.12, 0.022, 0.02, 0.008), 0, 0.17 + i * 0.125, 0.19]), clay(0xF2A33A, { emissive: C.amber, emissiveIntensity: 0.4 })));
  drawers.position.set(ST[3][0] + 0.3, 0, ST[3][1] + 0.05); root.add(drawers);
  [pBody].forEach((m) => { m.castShadow = true; });
  parts.drawers = drawers;

  // ---- 4 the cloud ----
  const cloud = new THREE.Group();
  const cMat = glass({ color: 0xD7E2F7, roughness: 0.35, transmission: 0.55, emissive: 0x6f8fd0, emissiveIntensity: 0.12 });
  cloud.add(merged([[-0.3, 0, 0.24], [0, 0.1, 0.32], [0.3, 0, 0.25], [0.15, -0.08, 0.22], [-0.12, -0.08, 0.22]].map(([x, y, r]) => [new THREE.SphereGeometry(r, 32, 20), x, y, 0]), cMat));
  cloud.position.set(ST[4][0], 0.95, ST[4][1]); root.add(cloud);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.75, 16), clay(0x5B6680)); pole.position.set(ST[4][0], 0.47, ST[4][1]); pole.castShadow = true; root.add(pole);
  parts.cloud = cloud;

  // ---- 5 combined: 4 neighbourhood bars, or 40 group-size bars ----
  const tray = new THREE.Mesh(rbox(1.5, 0.06, 1.0, 0.03), clay(0x3A4256)); tray.position.set(ST[5][0], 0.13, ST[5][1]); tray.receiveShadow = true; root.add(tray);
  const barGeo = rbox(0.26, 1, 0.26, 0.05);
  // 4 neighbourhood bars drawn as one instanced mesh; each bar is a light proxy object
  parts.barMesh = new THREE.InstancedMesh(barGeo, clay(0xffffff, { emissive: C.blue, emissiveIntensity: 0.18 }), 4);
  parts.barMesh.castShadow = true; parts.barMesh.frustumCulled = false; root.add(parts.barMesh);
  parts.bars = HOODS_ORDER.map((h, i) => {
    const m = { i, visible: true, color: 0x9DB7F0, position: new THREE.Vector3(ST[5][0] - 0.51 + i * 0.34, 0.16, ST[5][1]), userData: { h: 0.01, target: 0.01 } };
    parts.barMesh.setColorAt(i, new THREE.Color(m.color));
    const lab = makeLabel('', { lead: false, cls: 'barlbl' }); lab.position.set(0, 0, 0); root.add(lab); m.userData.lab = lab; parts.labels.push(lab);
    return m;
  });
  const detail = J.small.dashboardGroups; // 40 groups (hood × age × device)
  const maxN = Math.max(...detail.map((g) => g.n));
  // 40 group-size bars as ONE instanced mesh (one draw call); tiny groups glow red
  parts.miniMesh = new THREE.InstancedMesh(rbox(0.1, 1, 0.1, 0.02), clay(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.0 }), detail.length);
  parts.miniMesh.castShadow = true; parts.miniMesh.frustumCulled = false; parts.miniMesh.visible = false; root.add(parts.miniMesh);
  parts.mini = detail.map((g, i) => {
    const row = HOODS_ORDER.indexOf(g.hood), col = g.age * 2 + (g.device === 'wrist' ? 1 : 0);
    const tiny = g.n < H.SMALL_GROUP;
    parts.miniMesh.setColorAt(i, new THREE.Color(tiny ? 0xFF5A5F : 0x9DB7F0));
    return { i, x: ST[5][0] - 0.6 + col * 0.133, z: ST[5][1] - 0.33 + row * 0.22, h: 0.01, target: Math.max(0.03, (g.n / maxN) * 1.1), g, tiny };
  });
  const lone = parts.mini.find((m) => m.g.n === 1);
  parts.loneLabel = makeLabel('Group of <b>1</b>: one person', { tone: 'red' }); parts.loneLabel.position.set(lone.x, 0.4, lone.z); root.add(parts.loneLabel); parts.labels.push(parts.loneLabel);
  // 1,200 little record cards that fly from the cloud into the bars (one per resident)
  const cardsGeo = new THREE.BoxGeometry(0.05, 0.006, 0.036);
  parts.cards = new THREE.InstancedMesh(cardsGeo, new THREE.MeshStandardMaterial({ color: 0xffe2b8, emissive: C.amber, emissiveIntensity: 0.9 }), town.length); parts.cards.frustumCulled = false;
  parts.cards.visible = false; root.add(parts.cards);
  parts.cardT = 1;

  // ---- 6 dashboard monitor ----
  const dash = canvasTex(800, 480);
  const mon = new THREE.Group();
  const bezel = new THREE.Mesh(rbox(1.3, 0.82, 0.07, 0.05), clay(0x3A4256, { clearcoat: 0.5, roughness: 0.45 }));
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.72), new THREE.MeshBasicMaterial({ map: dash.tex, toneMapped: false }));
  disp.position.z = 0.037; mon.add(bezel, disp);
  mon.add(merged([[rbox(0.1, 0.34, 0.06, 0.02), 0, -0.55, -0.03], [rbox(0.5, 0.04, 0.3, 0.02), 0, -0.72, 0]], clay(0x5B6680)));
  mon.position.set(ST[6][0], 0.86, ST[6][1]); mon.rotation.y = -0.15; root.add(mon);
  bezel.castShadow = true;
  parts.dash = dash;

  // ---- 7 the people who act on it ----
  const table = merged([[new THREE.CylinderGeometry(0.3, 0.3, 0.05, 36), ST[7][0], 0.48, ST[7][1]], [new THREE.CylinderGeometry(0.05, 0.08, 0.38, 16), ST[7][0], 0.29, ST[7][1]]], clay(0x5B6680)); table.castShadow = true; root.add(table);
  const who = [
    { name: 'Resident', col: 0xE3A65C, a: 2.4 }, { name: 'Clinician', col: 0x7FD1C5, a: 0.3 }, { name: 'Health team', col: 0x8FB0F0, a: -1.6 },
  ];
  parts.people = who.map((w) => {
    const f = stillFigure(0.82, clay(w.col, { roughness: 0.6 }));
    f.g.position.set(ST[7][0] + Math.cos(w.a) * 0.45, 0.1, ST[7][1] + Math.sin(w.a) * 0.45);
    f.g.lookAt(ST[7][0], 0.1, ST[7][1]); f.g.rotateY(-Math.PI / 2);
    root.add(f.g);
    const l = makeLabel(w.name, { lead: false, cls: 'small-lbl' }); l.position.set(0, 1.25, 0); f.g.add(l); parts.labels.push(l); l.userData.group = 'people';
    return f;
  });
  parts.decision = makeLabel('', { tone: 'teal', big: true }); parts.decision.position.set(ST[7][0] + 0.2, 0.95, ST[7][1] + 0.55); root.add(parts.decision); parts.labels.push(parts.decision);

  root.traverse((m) => { if (m.isMesh && m.castShadow === false && m !== plinth && !m.material.transparent) m.receiveShadow = true; });
  return parts;
}
const HOODS_ORDER = H.HOODS.map((h) => h.id);

/* ------------------------------------------------------------------ sensor trace (stage 1) */
const SIG_SECONDS = 40;
const walks = {
  phone: { speed: 1.3, device: 'phone' },
  wrist: { speed: 0.85, device: 'wrist' },
};
for (const w of Object.values(walks)) {
  const { samples } = H.makeSignal(w.speed, w.device, SIG_SECONDS, w.device === 'phone' ? 11 : 23);
  w.samples = samples;
  w.cad = H.cadence(w.speed);
  w.trueIdx = []; for (let k = 0; (k + 0.5) / w.cad < SIG_SECONDS; k++) w.trueIdx.push(Math.round(((k + 0.5) / w.cad) * H.SAMPLE_HZ));
}
const sensor = { walk: walks.phone, threshold: H.THRESHOLD_OK, play: 0, counted: 0, peaks: [] };
function setSensor(mode, threshold) {
  sensor.walk = walks[mode]; sensor.threshold = threshold;
  sensor.peaks = H.detectSteps(sensor.walk.samples, threshold);
  sensor.play = 4 * H.SAMPLE_HZ; sensor.counted = sensor.peaks.filter((p) => p < sensor.play).length;
  if (S) { S.walker.pocketPhone.visible = mode === 'phone'; S.walker.band.visible = mode === 'wrist'; }
}
setSensor('phone', H.THRESHOLD_OK);

function drawScope() {
  const { c, g, tex } = S.scr; const W = c.width, Hh = c.height;
  g.clearRect(0, 0, W, Hh);
  g.fillStyle = 'rgba(12,18,34,0.92)'; roundRect(g, 0, 0, W, Hh, 26); g.fill();
  const w = sensor.walk, s = w.samples, win = 4 * H.SAMPLE_HZ, end = Math.floor(sensor.play), start = Math.max(0, end - win);
  const x0 = 26, x1 = W - 26, yBase = Hh - 70, scale = 62;
  const X = (i) => x0 + ((i - start) / win) * (x1 - x0), Y = (v) => yBase - v * scale;
  g.font = '600 24px "Atkinson Hyperlegible", sans-serif'; g.fillStyle = '#A9B1C3';
  g.fillText(`Accelerometer · ${w.device === 'phone' ? 'phone in pocket' : 'wristband'} · ${w.speed.toFixed(2)} m/s`, x0, 40);
  // threshold
  g.strokeStyle = '#F2A33A'; g.setLineDash([10, 8]); g.lineWidth = 3; g.beginPath(); g.moveTo(x0, Y(sensor.threshold)); g.lineTo(x1, Y(sensor.threshold)); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#F7BE6E'; g.font = '600 21px "JetBrains Mono", monospace'; g.fillText(`threshold ${sensor.threshold.toFixed(1)} m/s²`, x1 - 300, Y(sensor.threshold) - 10);
  // trace
  g.strokeStyle = '#8FB2FF'; g.lineWidth = 3.5; g.beginPath();
  for (let i = start; i < end; i++) { const xx = X(i), yy = Y(s[i]); i === start ? g.moveTo(xx, yy) : g.lineTo(xx, yy); }
  g.stroke();
  // detected steps (teal dots) and missed steps (red rings)
  const found = new Set();
  for (const p of sensor.peaks) if (p >= start && p < end) { g.fillStyle = '#2BB3A3'; g.beginPath(); g.arc(X(p), Y(s[p]), 9, 0, 7); g.fill(); found.add(p); }
  for (const t of w.trueIdx) {
    if (t < start || t >= end) continue;
    const hit = sensor.peaks.some((p) => Math.abs(p - t) < 12);
    if (!hit) { g.strokeStyle = '#FF8E91'; g.lineWidth = 3; g.beginPath(); g.arc(X(t), Y(Math.max(0.2, s[t])), 11, 0, 7); g.stroke(); }
  }
  g.fillStyle = '#fff'; g.font = '600 30px "JetBrains Mono", monospace';
  g.fillText(`steps counted: ${sensor.counted}`, x0, Hh - 22);
  const missed = w.trueIdx.filter((t) => t < end && !sensor.peaks.some((p) => Math.abs(p - t) < 12)).length;
  g.fillStyle = missed ? '#FF8E91' : '#5FD4C4'; g.font = '600 24px "JetBrains Mono", monospace';
  g.fillText(missed ? `missed: ${missed}` : 'missed: 0', x1 - 190, Hh - 22);
  tex.needsUpdate = true;
  const sc = $('#s1count'); if (sc) sc.textContent = sensor.counted;
}

/* ------------------------------------------------------------------ record card + dashboard textures */
const demoPerson = town.find((p) => p.hood === 'hill' && p.staleIfBroken && p.device === 'phone' && p.age === 1);
function drawRecord(fault) {
  const { c, g, tex } = S.rec; const W = c.width, Hh = c.height;
  const r = H.recordFor(demoPerson, fault);
  g.clearRect(0, 0, W, Hh);
  g.fillStyle = 'rgba(14,20,36,0.9)'; roundRect(g, 0, 0, W, Hh, 30); g.fill();
  g.fillStyle = '#8FB2FF'; g.font = '700 26px "Atkinson Hyperlegible", sans-serif'; g.fillText('RECORD · daily steps', 32, 50);
  const rows = [['device_id', r.deviceId, 'id'], ['date', r.date, r.stale ? 'bad' : ''], ['steps', fmt(r.steps), 'val'], ['source', r.source, ''], ['last_sync', r.stale ? '14 Aug 2026' : '5 Jan 2027', r.stale ? 'bad' : '']];
  rows.forEach(([k, v, t], i) => {
    const y = 108 + i * 58;
    g.fillStyle = '#7F8AA3'; g.font = '400 27px "JetBrains Mono", monospace'; g.fillText(k, 32, y);
    g.fillStyle = t === 'bad' ? '#FF8E91' : t === 'id' ? '#F7BE6E' : t === 'val' ? '#5FD4C4' : '#E9ECF3';
    g.font = '600 30px "JetBrains Mono", monospace'; g.fillText(v, 250, y);
  });
  tex.needsUpdate = true;
}
function drawDash(fault) {
  const { c, g, tex } = S.dash; const W = c.width, Hh = c.height;
  const j = J[fault];
  g.fillStyle = '#F7F5F1'; g.fillRect(0, 0, W, Hh);
  g.fillStyle = '#1E2430'; g.font = '700 30px "Atkinson Hyperlegible", sans-serif'; g.fillText('Average daily steps', 30, 52);
  g.fillStyle = '#6B7282'; g.font = '400 22px "Atkinson Hyperlegible", sans-serif'; g.fillText('Bellwater · 5 Jan 2027 · demo data', 30, 84);
  const groups = fault === 'small' ? j.byHood : j.byHood;
  const x0 = 250, x1 = W - 40, max = 10000;
  groups.forEach((gr, i) => {
    const y = 120 + i * 82;
    g.fillStyle = '#1E2430'; g.font = '600 25px "Atkinson Hyperlegible", sans-serif'; g.fillText(hoodName(gr.hood), 30, y + 38);
    const w = ((x1 - x0) * gr.avg) / max;
    g.fillStyle = gr.hood === j.chosen ? '#2BB3A3' : '#2F6FEB'; roundRect(g, x0, y + 8, w, 46, 6); g.fill();
    g.fillStyle = '#1E2430'; g.font = '600 24px "JetBrains Mono", monospace'; g.fillText(fmt(gr.avg), Math.min(x0 + w + 10, x1 - 90), y + 40);
  });
  if (fault === 'small') { g.fillStyle = '#B4262B'; g.font = '700 22px "Atkinson Hyperlegible", sans-serif'; g.fillText(`+ ${j.dashboardGroups.length} detail groups shown · smallest: ${j.smallestShown.n} person`, 30, Hh - 20); }
  tex.needsUpdate = true;
}

/* ------------------------------------------------------------------ scene state */
const view = { step: 'hook', fault: 'none', barsMode: 'avg', datumU: 0, datumTarget: 0, cardsGo: false, focus: 0 };
const STAGE_TEXT = {
  hook: 'A 3D tabletop model of a health-data system: seven stations joined by a glass track, from a person walking to a dashboard and the people who act on it.',
  s1: 'Close-up of a clay figure walking, with a screen above showing the accelerometer signal. Bumps above the amber threshold line are counted as steps.',
  s2: 'A glass record card showing the fields device ID, date, steps, source and last sync.',
  s3: 'The record stored in a phone health app, then copied along the track to a cloud.',
  s4: 'Four bars, one per neighbourhood, showing average daily steps; small record cards fly into them.',
  s5: 'Forty thin bars showing how many people are in each small group; one bar, a group of one person, glows red.',
  s6: 'A dashboard monitor with the four neighbourhood averages and three people at a table who decide where the walking program goes.',
  notice: 'The whole system from above. The station where the problem enters glows red, and the dashboard and decision update.',
};
const barScale = new THREE.Vector3();
const RING = { idle: 0x2347A8, on: 0xF5B947, bad: 0xFF5A5F }, ringCol = new THREE.Color();
function setStation(n, bad = 0) {
  document.querySelectorAll('#legend li').forEach((li) => { li.classList.toggle('on', +li.dataset.s === n); li.classList.toggle('bad', +li.dataset.s === bad); });
  if (!S) return;
  for (const [k, p] of Object.entries(S.pads)) {
    const isBad = +k === bad, isOn = +k === n || (n === 0 && !bad);
    S.rings.setColorAt(p.i, ringCol.setHex(isBad ? RING.bad : isOn && n ? RING.on : RING.idle));
  }
  S.rings.instanceColor.needsUpdate = true;
}
function setBars(mode, fault) {
  view.barsMode = mode;
  if (!S) return;
  const j = J[fault];
  S.bars.forEach((m, i) => {
    const gr = j.byHood[i];
    m.visible = mode === 'avg';
    m.userData.target = (gr.avg / 10000) * 1.15;
    const chosen = gr.hood === j.chosen;
    S.barMesh.setColorAt(i, ringCol.setHex(chosen ? 0x6FDCC9 : 0x9DB7F0));
    m.userData.lab.setText(`${hoodName(gr.hood)}<br><span class="num">${fmt(gr.avg)}</span>`);
    m.userData.lab.show(mode === 'avg' && view.step === 's4');
  });
  S.barMesh.instanceColor.needsUpdate = true; S.barMesh.visible = mode === 'avg';
  S.miniMesh.visible = mode === 'size'; if (mode !== 'size') S.mini.forEach((m) => { m.h = 0.01; });
  S.loneLabel.show(mode === 'size');
}
function setDecision(fault) {
  const j = J[fault];
  if (!S) return;
  S.decision.setText(`Walking program → <b>${hoodName(j.chosen)}</b>${j.correct ? '' : ' ✗'}`);
  S.decision.setTone(j.correct ? 'teal' : 'red');
  drawDash(fault); drawRecord(fault);
}
const SHOTS = {
  hook: { az: 0, elev: 38, dist: 13.6, tx: 0.2, ty: -0.55, tz: 0.1, vx: -1.25 },
  s1: { az: 24, elev: 24, dist: 6.2, tx: -2.7, ty: 1.15, tz: -1.3, vx: 1 },
  s2: { az: 8, elev: 40, dist: 5.4, tx: -1.35, ty: 0.75, tz: -1.15, vx: 1 },
  s3: { az: 0, elev: 36, dist: 6.4, tx: 0.95, ty: 0.7, tz: -1.35, vx: 1 },
  s4: { az: -20, elev: 28, dist: 5.6, tx: 2.3, ty: 0.55, tz: 1.0, vx: 1 },
  s5: { az: -12, elev: 40, dist: 4.8, tx: 2.45, ty: 0.35, tz: 1.1, vx: 1 },
  s6: { az: 24, elev: 30, dist: 6.6, tx: -1.1, ty: 0.55, tz: 1.15, vx: 1 },
  ex1: { az: 0, elev: 40, dist: 12.6, tx: 0, ty: 0, tz: 0.1, vx: 1 },
  ex2: { az: -12, elev: 40, dist: 4.8, tx: 2.45, ty: 0.35, tz: 1.1, vx: 1 },
  ex3: { az: 24, elev: 24, dist: 6.2, tx: -2.7, ty: 1.15, tz: -1.3, vx: 1 },
  notice: { az: 0, elev: 46, dist: 12.4, tx: 0, ty: 0, tz: 0.2, vx: 1 },
};
const STEP_STATE = {
  hook: { st: 0, bars: 'avg', walk: 'phone' }, s1: { st: 1, bars: 'avg', walk: 'phone' }, s2: { st: 2, bars: 'avg', walk: 'phone' },
  s3: { st: 4, bars: 'avg', walk: 'phone' }, s4: { st: 5, bars: 'avg', walk: 'phone', cards: true }, s5: { st: 5, bars: 'size', walk: 'phone' },
  s6: { st: 7, bars: 'avg', walk: 'phone' }, ex1: { st: 0, bars: 'avg', walk: 'phone' }, ex2: { st: 5, bars: 'size', walk: 'phone' },
  ex3: { st: 1, bars: 'avg', walk: 'wrist', threshold: H.THRESHOLD_UPDATE }, notice: { st: 0, bars: 'avg', walk: 'phone', sim: true },
};
function goStep(step, opts = {}) {
  view.step = step;
  const s = STEP_STATE[step] || STEP_STATE.hook;
  const fault = s.sim ? view.fault : 'none';
  const bad = s.sim ? H.FAULTS[fault].stage : 0;
  setStation(s.st, bad);
  const walkMode = s.sim && fault === 'sensor' ? 'wrist' : s.walk;
  const thr = s.threshold ?? (s.sim && fault === 'sensor' ? H.THRESHOLD_UPDATE : H.THRESHOLD_OK);
  if (sensor.walk !== walks[walkMode] || sensor.threshold !== thr) setSensor(walkMode, thr);
  setBars(s.sim && fault === 'small' ? 'avg' : s.bars, fault);
  setDecision(fault);
  if (s.cards && S) startCards();
  if (S) view.datumTarget = s.st ? S.u[s.st] : view.datumTarget;
  $('#legend').classList.toggle('off', step === 'hook');
  $('#stage').setAttribute('aria-label', STAGE_TEXT[step] || STAGE_TEXT.hook);
  if (!webgl) { $('#fallback').src = `fallback/${step}.jpg`; html.classList.toggle('at-hook', step === 'hook'); }
  if (director) director.go(step, opts);
  if (S) for (const l of S.labels) {
    if (l.userData.station) l.show(step === 'hook' || step === 'notice' || step === 'ex1');
    if (l.userData.group === 'people') l.show(step === 's6');
  }
  if (S) S.decision.show(step === 's6' || step === 'notice' || step === 'ex1');
  if (S && opts.cut) stage.renderOnce();
}

function startCards() {
  if (stage.reduced.value) return;
  S.cardT = 0; S.cards.visible = true;
  const r = H.rng(5); S.cardSeeds = town.map(() => [r(), r(), r()]);
}

/* ------------------------------------------------------------------ boot 3D */
if (webgl) {
  S = buildScene();
  setSensor('phone', H.THRESHOLD_OK);
  const shift = () => (innerWidth > 980 ? 230 : 0);
  director = createDirector(stage, {
    initial: { ...SHOTS.hook },
    angular: ['az'],
    apply(s) {
      const az = (s.az * Math.PI) / 180, el = (s.elev * Math.PI) / 180;
      stage.controls.target.set(s.tx, s.ty, s.tz);
      stage.camera.position.set(s.tx + s.dist * Math.sin(az) * Math.cos(el), s.ty + s.dist * Math.sin(el), s.tz + s.dist * Math.cos(az) * Math.cos(el));
      stage.setViewOffset(s.vx * shift());
    },
  });
  for (const [k, v] of Object.entries(SHOTS)) director.define(k, v);
  addEventListener('resize', () => stage.setViewOffset(director.state.vx * shift()));
  $('#resetView').onclick = () => director.reset();
  const zoom = (f) => { const c = stage.controls; const v = stage.camera.position.clone().sub(c.target).multiplyScalar(f); v.setLength(THREE.MathUtils.clamp(v.length(), c.minDistance, c.maxDistance)); stage.camera.position.copy(c.target).add(v); };
  $('#zoomIn').onclick = () => zoom(0.85); $('#zoomOut').onclick = () => zoom(1.18);

  const tmpM = new THREE.Matrix4(), tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  let scopeAcc = 0, flowT = 0;
  stage.onFrame((dt, t) => {
    const still = stage.reduced.value;
    // walker + sensor
    const w = sensor.walk;
    if (!still) {
      sensor.play += dt * H.SAMPLE_HZ;
      if (sensor.play >= w.samples.length - 1) { sensor.play = 4 * H.SAMPLE_HZ; sensor.counted = sensor.peaks.filter((p) => p < sensor.play).length; }
      sensor.counted = sensor.peaks.filter((p) => p < sensor.play).length;
    }
    const ph = (sensor.play / H.SAMPLE_HZ) * w.cad * Math.PI; // one leg swing per step
    const sw = Math.sin(ph) * (0.25 + 0.25 * w.speed);
    S.walker.legL.rotation.z = sw; S.walker.legR.rotation.z = -sw; S.walker.armL.rotation.z = -sw * (w.device === 'wrist' ? 0.6 : 0.8); S.walker.armR.rotation.z = sw * 0.8;
    S.walker.g.position.y = 0.1 + Math.abs(Math.cos(ph)) * 0.02;
    scopeAcc += dt; if (scopeAcc > 1 / 24 || still) { scopeAcc = 0; drawScope(); }
    // bars grow toward their target heights
    if (S.miniMesh.visible) {
      for (const m of S.mini) {
        m.h += (m.target - m.h) * (still ? 1 : Math.min(1, dt * 4));
        tmpM.compose(tmpP.set(m.x, 0.16 + m.h / 2, m.z), tmpQ, new THREE.Vector3(1, m.h, 1)); S.miniMesh.setMatrixAt(m.i, tmpM);
      }
      S.miniMesh.instanceMatrix.needsUpdate = true;
      const lone = S.mini.find((m) => m.g.n === 1); S.loneLabel.position.y = 0.3 + lone.h;
    }
    if (S.barMesh.visible) {
      for (const m of S.bars) {
        m.userData.h += (m.userData.target - m.userData.h) * (still ? 1 : Math.min(1, dt * 4));
        m.position.y = 0.16 + m.userData.h / 2;
        tmpM.compose(m.position, tmpQ, barScale.set(1, m.userData.h, 1)); S.barMesh.setMatrixAt(m.i, tmpM);
        m.userData.lab.position.set(m.position.x, 0.2 + m.userData.h + 0.08, m.position.z + 0.2);
      }
      S.barMesh.instanceMatrix.needsUpdate = true;
    }
    // the datum bead travels to the current station
    view.datumU += (view.datumTarget - view.datumU) * (still ? 1 : Math.min(1, dt * 1.6));
    S.at(view.datumU, tmpP); S.datum.position.copy(tmpP).add({ x: 0, y: 0.05, z: 0 });
    // the stream of records: amber while healthy, red after the stage where a problem entered
    if (!still) flowT += dt * 0.035;
    const badU = view.step === 'notice' && view.fault !== 'none' ? S.u[H.FAULTS[view.fault].stage] : 2;
    for (let i = 0; i < 36; i++) {
      const u = (i / 36 + flowT) % 1;
      S.at(u, tmpP); tmpP.y += 0.02;
      tmpM.compose(tmpP, tmpQ, tmpS); S.flow.setMatrixAt(i, tmpM);
      S.flow.setColorAt(i, col.setHex(u > badU ? C.red : C.amber));
    }
    S.flow.instanceMatrix.needsUpdate = true; S.flow.instanceColor.needsUpdate = true;
    // 1,200 record cards fly from the cloud into the bars
    if (S.cardT < 1) {
      S.cardT = Math.min(1, S.cardT + dt / 2.6);
      const from = new THREE.Vector3(ST[4][0], 0.95, ST[4][1]);
      town.forEach((p, i) => {
        const [a, b, c] = S.cardSeeds[i];
        const k = THREE.MathUtils.clamp((S.cardT * 1.6 - a * 0.6), 0, 1), e = k * k * (3 - 2 * k);
        const bar = S.bars[HOODS_ORDER.indexOf(p.hood)];
        const to = tmpP.set(bar.position.x + (b - 0.5) * 0.2, 0.2 + bar.userData.h, bar.position.z + (c - 0.5) * 0.2);
        const x = from.x + (b - 0.5) * 0.6 + (to.x - from.x - (b - 0.5) * 0.6) * e, z = from.z + (c - 0.5) * 0.3 + (to.z - from.z - (c - 0.5) * 0.3) * e;
        const y = from.y + (to.y - from.y) * e + Math.sin(e * Math.PI) * 0.8;
        tmpM.compose(new THREE.Vector3(x, y, z), tmpQ, k >= 1 ? new THREE.Vector3(0, 0, 0) : tmpS); S.cards.setMatrixAt(i, tmpM);
      });
      S.cards.instanceMatrix.needsUpdate = true;
      if (S.cardT >= 1) S.cards.visible = false;
    }
    // gentle cloud float
    if (!still) S.cloud.position.y = 0.95 + Math.sin(t * 0.8) * 0.03;
    for (const l of S.labels) l.userData.el.classList.toggle('hide', !l.userData.wanted);
  });
  document.fonts.ready.then(() => { drawScope(); setDecision('none'); });
}
// wait for fonts before first textures
goStep('hook', { cut: true });

/* ------------------------------------------------------------------ scroll story */
const steps = [...document.querySelectorAll('[data-step]')];
createScroller({ steps, onStep: (s) => { if (!Q.get('shot')) goStep(s); } }); // ?shot= pins one step for fallback capture
if (webgl) watchStageRegions([...document.querySelectorAll('.stage-region')], (on) => { stage.setRunning(on); $('#stageTools').style.opacity = on ? 1 : 0; $('#legend').style.visibility = on ? '' : 'hidden'; });

// s4 stats
$('#s4stats').innerHTML = J.none.byHood.map((g) => `<div class="stat ${g.hood === J.none.chosen ? 'teal' : 'blue'}"><div class="v">${fmt(g.avg)}</div><div class="k">${hoodName(g.hood)} · ${g.n} people</div></div>`).join('');
$('#s6pick').textContent = hoodName(J.none.chosen);

/* ------------------------------------------------------------------ simulation: notice */
const faultSel = $('#faultSel');
faultSel.innerHTML = Object.entries(H.FAULTS).map(([k, f]) => `<option value="${k}">${f.label}</option>`).join('');
function renderSim() {
  const j = J[view.fault];
  $('#ro1').className = 'readouts four';
  $('#ro1').innerHTML = j.byHood.map((g) => {
    const t = j.truth.find((x) => x.hood === g.hood);
    const changed = g.avg !== t.trueAvg && Math.abs(g.avg - t.trueAvg) > 60;
    return `<div class="ro ${changed ? 'changed' : ''} ${g.hood === j.chosen ? 'pick' : ''}"><div class="v">${fmt(g.avg)}</div><div class="k"><b>${hoodName(g.hood)}</b> · dashboard${changed ? ` (real: ${fmt(t.trueAvg)})` : ''}</div></div>`;
  }).join('') + `<div class="ro ${view.fault === 'small' ? 'bad' : ''}" style="grid-column:1/-1"><div class="v">${j.smallestShown.n} ${j.smallestShown.n === 1 ? 'person' : 'people'}</div><div class="k">smallest group anyone can see on the dashboard${view.fault === 'small' ? ` · ${j.exposed.length} groups under 5` : ''}</div></div>`;
  $('#bc1').innerHTML = `<b>Because:</b> ${H.because(j)}`;
}
faultSel.addEventListener('change', () => { view.fault = faultSel.value; renderSim(); if (view.step === 'notice') goStep('notice'); checkPromptHint(); });
renderSim();

const PROMPTS = [
  { fault: 'sensor', q: 'Set the live control to <b>Stage 2</b>. Which neighbourhood gets the walking program now?', opts: ['Harbourfront', 'Schoolside', 'Old Mill', 'Lighthouse Hill'], ans: 2,
    right: 'Old Mill. The update made the counter skip small arm swings, and Old Mill has many older residents walking slowly with wristbands. Their real steps never reached stage 2, so the dashboard thinks they walk least.',
    wrong: ['Harbourfront still has the highest average.', 'Schoolside is barely touched by the update.', '', 'Lighthouse Hill really walks least, but look again at the dashboard numbers after the update.'] },
  { fault: 'sync', q: 'Set it to <b>Stage 3</b>. Why does Lighthouse Hill look busier than it really is?', opts: ['Its residents started walking more', 'Old summer records were never replaced', 'The counter added extra steps', 'The dashboard counted people twice'], ans: 1,
    right: 'Yes. 99 records stopped syncing in August, so the cloud still holds busy summer numbers dated 14 Aug. Nothing in stages 5–7 can tell they are old, so the hill loses the program.',
    wrong: ['Their real steps did not change: check the record card.', '', 'The counter (stage 1–2) is fine here; the problem is in syncing.', 'Each person is counted once; look at the dates.'] },
  { fault: 'small', q: 'Set it to <b>Stage 5</b>. What goes wrong this time?', opts: ['The program goes to the wrong neighbourhood', 'The decision is right, but one group is a single person', 'The averages are wrong', 'Nothing: more detail is always better'], ans: 1,
    right: 'Right. Accuracy is fine, but privacy fails: the dashboard now shows groups smaller than 5, and one is a single person someone could recognise. A different kind of failure at a different stage.',
    wrong: ['Check the program readout: it hasn\'t moved.', '', 'The averages match real life this time.', 'More detail is exactly what exposed one person.'] },
];
const pstate = JSON.parse(localStorage.getItem('tb3d.health.prompts') || '{"i":0}');
function renderPrompt() {
  const host = $('#nPrompt');
  if (pstate.i >= PROMPTS.length) { host.innerHTML = '<div class="pn"><span>Notice · done</span><span>3 of 3</span></div><p class="done">All three noticed. Check yourself is unlocked below.</p>'; unlock('quiz'); return; }
  const p = PROMPTS[pstate.i];
  host.innerHTML = `<div class="pn"><span>Notice ${pstate.i + 1}</span><span>${pstate.i + 1} of 3</span></div><div class="pq">${p.q}</div>
    ${p.opts.map((o, i) => `<label><input type="radio" name="np" value="${i}"><span>${o}</span></label>`).join('')}
    <div class="fb" aria-live="polite"></div><div class="key">Answer: ${p.opts[p.ans]}</div>`;
  host.querySelectorAll('input').forEach((inp) => inp.addEventListener('change', () => {
    const i = +inp.value, fb = host.querySelector('.fb');
    host.querySelectorAll('label').forEach((l) => l.classList.remove('right', 'wrong'));
    if (view.fault !== p.fault) { fb.className = 'fb show'; fb.innerHTML = `First set the live control to <b>${H.FAULTS[p.fault].label.split(':')[0]}</b>, then look again.`; inp.checked = false; return; }
    if (i === p.ans) {
      inp.closest('label').classList.add('right'); fb.className = 'fb show'; fb.innerHTML = `<b>Yes.</b> ${p.right} <br><button class="btn next" type="button">Next prompt →</button>`;
      fb.querySelector('.next').onclick = () => { pstate.i++; localStorage.setItem('tb3d.health.prompts', JSON.stringify(pstate)); renderPrompt(); };
    } else { inp.closest('label').classList.add('wrong'); fb.className = 'fb show'; fb.innerHTML = `<b>Not quite.</b> ${p.wrong[i]} Try again.`; }
  }));
}
function checkPromptHint() { /* re-render keeps feedback honest when the control changes */ }
renderPrompt();
if (teacher) unlock('quiz');

/* ------------------------------------------------------------------ check yourself */
const QUESTIONS = [
  { id: 'q1', stem: 'Which order does a step count travel in?', options: ['Dashboard → record → sensor → cloud', 'Sensor → record → stored → shared → combined → dashboard → decision', 'Cloud → sensor → decision → record', 'Record → decision → sensor → dashboard'], answer: 1,
    why: { right: 'Seven stages, in that order. Each one only sees what the stage before it passed on.', wrong: ['That runs backwards: the dashboard comes near the end.', '', 'The cloud only gets what the phone sends it.', 'The sensor has to come first: nothing exists before it measures.'] } },
  { id: 'q2', stem: 'What does a phone\'s step counter actually measure?', options: ['Each step directly, like a camera watching your feet', 'Shaking from an accelerometer; code decides which bumps are steps', 'Your GPS distance divided by your height', 'How long the screen is on'], answer: 1,
    why: { right: 'The sensor feels shaking. A threshold in the code turns bumps into "steps", so changing the code changes the count.', wrong: ['No sensor sees steps. It feels movement.', '', 'Some apps use GPS for distance, but step counts come from the accelerometer.', 'Screen time has nothing to do with it.'] } },
  { id: 'q3', stem: 'A dashboard shows only group averages, never names. Is it anonymous?', options: ['Yes, averages can never point at a person', 'Not if a group is small: a group of one is one person', 'Only if it is in the cloud', 'Yes, as long as it uses aggregate data'], answer: 1,
    why: { right: 'This is the trap. Small groups can be re-identified, which is why CIHI usually hides results from groups of 1–4.', wrong: ['A one-person "average" is that person\'s own number.', '', 'Where it is stored doesn\'t change who it describes.', 'Aggregate data can still re-identify people when groups are small.'] } },
  { id: 'q4', stem: 'Some records stop syncing in August. In January, what does the dashboard show for those people?', options: ['Nothing: they disappear', 'Their old August numbers, as if they were current', 'An error message', 'Zero steps'], answer: 1,
    why: { right: 'The cloud keeps the last record it received. Later stages can\'t tell it is stale unless someone checks the date field.', wrong: ['They are still in the cloud, just old.', '', 'Nothing warns anyone; that\'s the danger.', 'The old value stays; it isn\'t reset.'] } },
  { id: 'q5', stem: 'The step-counter update happened at stage 2, but the wrong decision appeared at stage 7. What does this show about systems?', options: ['Stage 7 made a mistake', 'A change in one part spreads to the parts after it', 'Updates never matter', 'Each stage works on its own'], answer: 1,
    why: { right: 'That is the systems idea (IB concept 2.6): connected parts, so effects travel. The decision rule worked perfectly on bad data.', wrong: ['Stage 7 followed its rule correctly. The problem entered earlier.', '', 'This one moved a whole program.', 'They are connected: each stage passes its output on.'] } },
  { id: 'q6', stem: 'Why does CIHI usually hide results based on groups of 1 to 4 people?', options: ['Small groups are always wrong', 'To lower the risk of identifying someone', 'To save storage space', 'Because small groups don\'t matter'], answer: 1,
    why: { right: 'The small-group rule protects privacy. It trades a little detail for safety.', wrong: ['Small numbers can be accurate; the risk is identifying people.', '', 'Storage isn\'t the reason.', 'They matter; they are just risky to show.'] } },
];
const quizState = renderQuiz($('#quiz'), QUESTIONS, { storeKey: 'tb3d.health.quiz', onComplete: () => unlock('apply') });
if (teacher) unlock('apply');

/* ------------------------------------------------------------------ your turn: dashboard builder */
const GOALS = [
  { id: 'A', name: 'Goal A · Fair decision', text: 'Make the chart the health team will use to pick the neighbourhood for the walking program. It must be <b>accurate and current</b>, and the lowest bar must be the neighbourhood that really walks least.',
    met: (c) => c.by === 'hood' && c.current && c.decisionOk },
  { id: 'B', name: 'Goal B · Ages, safely', text: 'Show steps by <b>neighbourhood and age band</b> for the town newsletter, using current records, with <b>nobody</b> identifiable.',
    met: (c) => c.by.includes('age') && c.current && c.safe },
  { id: 'C', name: 'Goal C · The unsafe view', text: 'Publish, on purpose, the view a careless analyst might: one where <b>someone could be identified</b>. In your portfolio you\'ll explain why it must never go live.',
    met: (c) => c.exposed > 0 },
];
const bi = { by: 'hood', rec: 'all', rule: 'hide', goal: 0, table: false };
let snaps = JSON.parse(localStorage.getItem('tb3d.health.snaps') || '[]');

function evaluate(set) {
  const by = set.by.split(',');
  const groups = H.aggregate(town, { fault: 'sync', by, currentOnly: set.rec === 'current' });
  const visible = groups.map((g) => ({ ...g, hidden: set.rule === 'hide' && g.n < H.SMALL_GROUP }));
  const exposed = visible.filter((g) => !g.hidden && g.n < H.SMALL_GROUP).length;
  const lowest = set.by === 'hood' ? visible.reduce((m, g) => (g.avg < m.avg ? g : m)) : null;
  const stale = groups.reduce((s, g) => s + g.stale, 0);
  return { by: set.by, groups: visible, exposed, current: set.rec === 'current', stale, safe: exposed === 0, lowest, decisionOk: lowest ? lowest.hood === J.none.deserved : null };
}
const GROUP_NAME = (g) => [hoodName(g.hood), g.age != null ? H.AGES[g.age] : '', g.device ? (g.device === 'wrist' ? 'wristband' : 'phone') : ''].filter(Boolean).join(' · ');

function chartSVG(set, ev, { width = 760, small = false } = {}) {
  const rowH = set.by === 'hood' ? 56 : set.by === 'hood,age' ? 26 : 18;
  const labelW = set.by === 'hood' ? 170 : set.by === 'hood,age' ? 230 : 290;
  const pad = 14, max = 11000, plotW = width - labelW - 150;
  let y = pad, out = '';
  const fs = set.by === 'hood' ? 17 : 13.5;
  let lastHood = null;
  ev.groups.forEach((g, i) => {
    if (set.by !== 'hood' && g.hood !== lastHood) { y += i ? 10 : 0; lastHood = g.hood; }
    const w = g.hidden ? 0 : Math.max(2, (plotW * g.avg) / max);
    const isLow = ev.lowest && g.hood === ev.lowest.hood;
    const tiny = !g.hidden && g.n < H.SMALL_GROUP;
    const name = set.by === 'hood' ? hoodName(g.hood) : GROUP_NAME(g);
    out += `<g class="row" data-i="${i}"><rect x="0" y="${y - 1}" width="${width}" height="${rowH}" fill="transparent"/>`;
    out += `<text x="${labelW - 10}" y="${y + rowH / 2 + fs / 3}" text-anchor="end" font-size="${fs}" fill="#1E2430" font-family="Atkinson Hyperlegible, sans-serif">${name}</text>`;
    if (g.hidden) out += `<rect x="${labelW}" y="${y + 3}" width="${plotW * 0.18}" height="${rowH - 6}" rx="4" fill="url(#hatch)"/><text x="${labelW + plotW * 0.18 + 8}" y="${y + rowH / 2 + fs / 3}" font-size="${fs - 1}" fill="#6B7282" font-family="Atkinson Hyperlegible, sans-serif">hidden: fewer than 5 people</text>`;
    else {
      out += `<rect x="${labelW}" y="${y + 3}" width="${w}" height="${rowH - 6}" rx="4" fill="${tiny ? '#E5484D' : isLow ? '#2BB3A3' : '#2F6FEB'}"/>`;
      out += `<text x="${labelW + w + 8}" y="${y + rowH / 2 + fs / 3}" font-size="${fs}" fill="#1E2430" font-family="JetBrains Mono, monospace">${fmt(g.avg)}<tspan fill="#6B7282" font-size="${fs - 2}">  n=${g.n}${g.stale ? ` · ${g.stale} old` : ''}</tspan></text>`;
    }
    out += '</g>';
    y += rowH;
  });
  const h = y + pad + (small ? 0 : 24);
  const foot = small ? '' : `<text x="${labelW}" y="${h - 8}" font-size="13" fill="#6B7282" font-family="Atkinson Hyperlegible, sans-serif">${ev.lowest ? `Teal = lowest neighbourhood (gets the program). ` : ''}${ev.exposed ? 'Red = a group of fewer than 5 people. ' : ''}n = people in the group.</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${h}" width="${width}" height="${h}" role="img" aria-label="Bar chart of average daily steps"><defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#EEEAE2"/><line x1="0" y1="0" x2="0" y2="8" stroke="#C9C2B5" stroke-width="3"/></pattern></defs><rect width="100%" height="100%" fill="#fff"/>${out}${foot}</svg>`;
}

function renderBI() {
  const ev = evaluate(bi);
  $('#chartTitle').textContent = 'Average daily steps by ' + (bi.by === 'hood' ? 'neighbourhood' : bi.by === 'hood,age' ? 'neighbourhood and age band' : 'neighbourhood, age band and device');
  const chart = $('#chart');
  chart.innerHTML = chartSVG(bi, ev) + '<div class="tip" hidden></div>';
  const tip = chart.querySelector('.tip');
  chart.querySelectorAll('.row').forEach((row) => {
    row.addEventListener('mousemove', (e) => {
      const g = ev.groups[+row.dataset.i]; const r = chart.getBoundingClientRect();
      tip.hidden = false; tip.style.left = e.clientX - r.left + 'px'; tip.style.top = e.clientY - r.top + 'px';
      tip.innerHTML = g.hidden ? `${GROUP_NAME(g)}<br>hidden: fewer than 5 people` : `${GROUP_NAME(g)}<br><b>${fmt(g.avg)}</b> steps · ${g.n} people${g.stale ? `<br>${g.stale} records from 14 Aug 2026` : ''}`;
    });
    row.addEventListener('mouseleave', () => { tip.hidden = true; });
  });
  $('#chartTable').innerHTML = `<table><thead><tr><th>Group</th><th>Average steps</th><th>People</th><th>Old records</th></tr></thead><tbody>${ev.groups.map((g) => `<tr><td>${GROUP_NAME(g)}</td><td class="n">${g.hidden ? 'hidden' : fmt(g.avg)}</td><td class="n">${g.hidden ? '1–4' : g.n}</td><td class="n">${g.stale}</td></tr>`).join('')}</tbody></table>`;
  const chk = (ok, title, text) => `<div class="chk ${ok === null ? 'na' : ok ? 'ok' : 'no'}"><span class="ic" aria-hidden="true">${ok === null ? '–' : ok ? '✓' : '!'}</span><span><b>${title}: ${ok === null ? 'n/a' : ok ? 'pass' : 'problem'}</b>${text}</span></div>`;
  const goal = GOALS[bi.goal];
  const met = goal.met(ev);
  $('#checks').innerHTML = '<h4>Quality check</h4>' +
    chk(ev.current, 'Current', ev.current ? 'Only records synced in the last 7 days.' : `${ev.stale} records are from 14 Aug 2026.`) +
    chk(ev.safe, 'Safe', ev.safe ? 'No visible group has fewer than 5 people.' : `${ev.exposed} visible group${ev.exposed > 1 ? 's have' : ' has'} fewer than 5 people.`) +
    chk(ev.decisionOk, 'Decision', ev.lowest ? `Lowest: ${hoodName(ev.lowest.hood)}. ${ev.decisionOk ? 'Matches real life.' : `Real life: ${hoodName(J.none.deserved)}.`}` : 'Break down by neighbourhood only to compare.') +
    `<div class="goal-met ${met ? 'yes' : 'no'}">${met ? `This view meets ${goal.name.split(' · ')[0]}. Publish it.` : `Not yet: ${goal.name.split(' · ')[0]} isn't met.`}</div>`;
  return ev;
}
function renderGoals() {
  $('#goals').innerHTML = GOALS.map((g, i) => `<button class="goal" role="tab" aria-selected="${i === bi.goal}" data-i="${i}">${g.name}${snaps.some((s) => s.goal === g.id && s.met) ? '<span class="tick">✓</span>' : ''}</button>`).join('');
  $('#goals').querySelectorAll('.goal').forEach((b) => (b.onclick = () => { bi.goal = +b.dataset.i; renderGoals(); renderBI(); }));
  $('#goalText').innerHTML = GOALS[bi.goal].text;
}
$('#biForm').addEventListener('change', (e) => { bi[e.target.name] = e.target.value; renderBI(); });
$('#tableToggle').onclick = () => { bi.table = !bi.table; $('#tableToggle').setAttribute('aria-pressed', bi.table); $('#chartTable').hidden = !bi.table; $('#chart').hidden = bi.table; };
$('#publish').onclick = () => {
  const ev = evaluate(bi); const goal = GOALS[bi.goal];
  const snap = { n: snaps.length + 1, goal: goal.id, by: bi.by, rec: bi.rec, rule: bi.rule, met: goal.met(ev), current: ev.current, safe: ev.safe, exposed: ev.exposed, lowest: ev.lowest ? ev.lowest.hood : null, decisionOk: ev.decisionOk };
  snaps.push(snap); localStorage.setItem('tb3d.health.snaps', JSON.stringify(snaps));
  $('#pubNote').textContent = `Saved as View ${snap.n} in your portfolio${snap.met ? ` (meets ${goal.name.split(' · ')[0]})` : ` (doesn't meet ${goal.name.split(' · ')[0]} yet)`}.`;
  renderGoals(); renderPortfolio(); checkHandin();
};
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.closest && e.target.closest('#biForm') && e.target.type === 'radio') $('#publish').click(); });
renderGoals(); renderBI();

/* ------------------------------------------------------------------ portfolio + hand-in */
const pick = JSON.parse(localStorage.getItem('tb3d.health.pick') || '{}');
const bec = JSON.parse(localStorage.getItem('tb3d.health.because') || '{}');
const settingsText = (s) => `Breakdown: ${s.by === 'hood' ? 'neighbourhood' : s.by === 'hood,age' ? 'neighbourhood + age' : 'neighbourhood + age + device'} · Records: ${s.rec === 'current' ? 'last 7 days' : 'all'} · Small groups: ${s.rule === 'hide' ? 'hidden' : 'shown'}`;
const svgURL = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
function renderPortfolio() {
  $('#portfolio').innerHTML = GOALS.map((g) => {
    const mine = snaps.filter((s) => s.goal === g.id && s.met);
    if (!pick[g.id] && mine.length) pick[g.id] = mine[mine.length - 1].n;
    return `<div class="pgoal"><h3>${g.name}</h3><div class="gt">${mine.length ? `${mine.length} published view${mine.length > 1 ? 's meet' : ' meets'} this goal` : 'No view meets this goal yet'}</div>
      ${mine.map((s) => `<label class="trace"><input type="radio" name="pick-${g.id}" value="${s.n}" ${pick[g.id] === s.n ? 'checked' : ''}><span><b>View ${s.n}</b><br><span class="m">${settingsText(s)}</span><img alt="Chart for view ${s.n}" src="${svgURL(chartSVG(s, evaluate(s), { width: 520, small: true }))}"></span></label>`).join('')}
      <label class="small" for="bec-${g.id}">Finish the sentence:</label>
      <textarea id="bec-${g.id}" data-g="${g.id}" placeholder="${g.id === 'C' ? 'This view must never go live because…' : 'I chose these settings because…'}">${bec[g.id] || ''}</textarea>
      ${mine.length ? `<button class="btn ghost dl" data-g="${g.id}">Download PNG</button>` : ''}</div>`;
  }).join('');
  localStorage.setItem('tb3d.health.pick', JSON.stringify(pick));
  $('#portfolio').querySelectorAll('input[type=radio]').forEach((r) => r.addEventListener('change', () => { pick[r.name.slice(5)] = +r.value; localStorage.setItem('tb3d.health.pick', JSON.stringify(pick)); renderSummary(); }));
  $('#portfolio').querySelectorAll('textarea').forEach((t) => t.addEventListener('input', () => { bec[t.dataset.g] = t.value; localStorage.setItem('tb3d.health.because', JSON.stringify(bec)); renderSummary(); }));
  $('#portfolio').querySelectorAll('.dl').forEach((b) => (b.onclick = () => downloadPNG(b.dataset.g)));
  renderSummary();
}
function downloadPNG(gid) {
  const s = snaps.find((x) => x.n === pick[gid]); if (!s) return;
  const svg = chartSVG(s, evaluate(s), { width: 1000 });
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = 1000; c.height = img.height + 110;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#1E2430'; g.font = '700 22px sans-serif'; g.fillText(`Bellwater demo · View ${s.n} · ${GOALS.find((x) => x.id === gid).name}`, 20, 34);
    g.fillStyle = '#4A5263'; g.font = '16px sans-serif'; g.fillText(settingsText(s), 20, 62);
    g.fillText(`Current: ${s.current ? 'pass' : 'problem'} · Safe: ${s.safe ? 'pass' : 'problem'}${s.lowest ? ` · Lowest: ${hoodName(s.lowest)}` : ''} · Demo data, not real people`, 20, 86);
    g.drawImage(img, 0, 100);
    const a = document.createElement('a'); a.download = `harbourview-view-${s.n}-goal-${gid}.png`; a.href = c.toDataURL('image/png'); a.click();
  };
  img.src = svgURL(svg);
}
function renderSummary() {
  const st = quizState.state;
  const first = QUESTIONS.filter((q) => st[q.id] && st[q.id].first === true).length;
  const lines = [
    'One step count\'s journey · hand-in (demo data)',
    `Check yourself: right first time ${first} of ${QUESTIONS.length}`,
    ...GOALS.map((g) => { const s = snaps.find((x) => x.n === pick[g.id]); return `${g.name}: ${s ? `View ${s.n} · ${settingsText(s)}` : '(not done)'}\n  Because: ${bec[g.id] || '(write your sentence)'}`; }),
  ];
  $('#summary').textContent = lines.join('\n');
}
function checkHandin() { if (GOALS.every((g) => snaps.some((s) => s.goal === g.id && s.met))) unlock('handin'); }
$('#copySummary').onclick = async () => { try { await navigator.clipboard.writeText($('#summary').textContent); $('#copySummary').textContent = 'Copied ✓'; } catch { $('#copySummary').textContent = 'Select the text and copy'; } };
if (FORM_URL) { $('#formLink').href = FORM_URL; $('#formNote').textContent = 'Paste the summary into page 3 of the Form. Then finish the rest of the Form and submit it.'; }
else { $('#formLink').setAttribute('aria-disabled', 'true'); $('#formLink').classList.add('disabled'); $('#formNote').textContent = 'Your teacher will post the Google Form link in Classroom.'; }
renderPortfolio(); checkHandin();
if (teacher) unlock('handin');

/* ------------------------------------------------------------------ key words */
renderGlossary($('#glossary'), [
  { id: 'sensor', term: 'Sensor', def: 'A part that measures something in the physical world and turns it into data.', eg: 'the motion sensor in a phone' },
  { id: 'accelerometer', term: 'Accelerometer', def: 'A sensor that measures how fast a device speeds up, slows down or shakes, many times a second.', eg: 'about 50 readings a second while you walk' },
  { id: 'threshold', term: 'Threshold', def: 'A cut-off value in code: above it something counts, below it it doesn\'t.', eg: 'bumps above 0.6 m/s² count as steps' },
  { id: 'record', term: 'Record', def: 'One row of data about one thing, made of fields.', eg: 'one day of steps for one device' },
  { id: 'field', term: 'Field', def: 'One named part of a record that holds one value.', eg: 'date, steps, source' },
  { id: 'identifier', term: 'Identifier', def: 'A field that points to one person or device.', eg: 'a device ID or health card number' },
  { id: 'personal', term: 'Personal data', def: 'Data about a person who can be identified, directly or by combining it with other data.', eg: 'your step count next to your device ID' },
  { id: 'passive', term: 'Passively collected', def: 'Data gathered without you doing anything on purpose, as opposed to actively given.', eg: 'steps counted in your pocket' },
  { id: 'sync', term: 'Sync', def: 'Copying new data from a device to another place, such as a server, so both match.', eg: 'the health app uploading last night' },
  { id: 'cloud', term: 'The cloud', def: 'Computers in data centres, run by a company, that store and process data over the internet.', eg: 'the phone maker\'s health servers' },
  { id: 'aggregation', term: 'Aggregation', def: 'Combining many records into totals or averages.', eg: '1,200 records → 4 averages' },
  { id: 'aggregate', term: 'Aggregate data', def: 'Data about a group, not one person.', eg: 'average steps in Old Mill' },
  { id: 'reid', term: 'Re-identification', def: 'Working out who a person is from data that was meant to be anonymous.', eg: 'the only 80+ wristband wearer in Harbourfront' },
  { id: 'smallrule', term: 'Small-group rule', def: 'Hiding (suppressing) results built from very few people so nobody can be singled out.', eg: 'CIHI usually hides results from groups of 1–4' },
  { id: 'dashboard', term: 'Dashboard', def: 'A screen of charts and numbers that people use to make decisions.', eg: 'a public-health dashboard' },
]);

/* ------------------------------------------------------------------ test hooks */
window.__health = { goStep, J, S, view, setFault: (f) => { faultSel.value = f; faultSel.dispatchEvent(new Event('change')); }, bi, renderBI, evaluate };
window.__ready = true;
if (Q.get('shot')) {
  const s = Q.get('shot');
  if (Q.get('fault')) window.__health.setFault(Q.get('fault'));
  goStep(s, { cut: true });
}
