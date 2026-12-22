// Who chose your feed? (3.2 Algorithms · concepts: power, systems). Hybrid look (Chad, 22 Dec 2026).
// One connected scene: post cards on a conveyor -> the ranking machine -> a phone -> students -> history -> back.
// Every number on screen comes from feed.js (checked by tools/test-feed.mjs). Demo data only.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createStage, hasWebGL, contactShadow } from '../../engine/stage.js';
import { applyHybrid, glowPath, createParticles, stageCaption, labelRail, ACCENT } from '../../engine/hybrid.js';
import { createDirector } from '../../engine/director.js';
import { makeLabel } from '../../engine/labels.js';
import { createScroller, watchStageRegions } from '../../engine/scroller.js';
import { renderQuiz } from '../../engine/quiz.js';
import { renderGlossary } from '../../engine/glossary.js';
import { initBook, unlock, initGates, teacher } from '../../engine/book.js';
import * as F from './feed.js';

const FORM_URL = ''; // Chad: paste the Form's student link here after running form/Code.gs
const html = document.documentElement;
const Q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const webgl = hasWebGL();
if (!webgl) html.classList.add('no-webgl');
if (Q.has('capture')) html.classList.add('capture');
if (teacher) $('.teacher-badge').hidden = false;
const fmt = F.fmt, pct = F.fmtPct;

/* ------------------------------------------------------------------ the model */
const RUN = Object.fromEntries(Object.keys(F.OBJECTIVES).map((o) => [o, F.run(o)]));
const SORT = F.insertionSort(F.filterFresh(F.POSTS), (p) => F.score(p, F.OBJECTIVES.completion.w));
const DAY0 = Object.fromEntries(Object.keys(F.OBJECTIVES).map((o) => [o, F.rank(F.POSTS, o).map((p) => p.id)]));
const IDS = F.POSTS.map((p) => p.id);
const post = (id) => (id === F.OLD_POST.id ? F.OLD_POST : F.byId(id));
const slot0 = (id) => DAY0.completion.indexOf(id) + 1;
// cumulative views per post after day d (0..7) of a run
const cumViews = (run, d) => { const v = Object.fromEntries(IDS.map((id) => [id, 0])); for (const L of run.log.slice(0, d)) for (const [id, s] of Object.entries(L.shown)) v[id] += s.views; return v; };
const everTop3 = (run) => new Set(run.log.flatMap((L) => L.top3));

/* ------------------------------------------------------------------ book chrome */
let stage = null, hy = null, director = null, S = null;
initBook({
  chapters: [
    { title: '3.2 Who chose your feed?', href: './', current: true },
    { title: '3.4 How data travels' },
    { title: '3.1 / 4.4 One step count\'s journey', href: '../4-4-health-data/' },
  ],
  onMotionChange: (off) => { if (stage) stage.reduced.value = off; },
});
initGates();

/* ------------------------------------------------------------------ 3D helpers */
const rbox = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
const phys = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, envMapIntensity: 1.0, ...o });
const M = {
  alu: () => phys('#7a8591', { metalness: 1, roughness: 0.24, anisotropy: 0.6, anisotropyRotation: Math.PI / 2 }),
  darkAlu: () => phys('#3b4550', { metalness: 1, roughness: 0.35 }),
  black: () => phys('#0b0f15', { roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.05 }),
  rubber: () => phys('#15191f', { roughness: 0.85, envMapIntensity: 0.6 }),
  glass: () => phys('#eef5ff', { transparent: true, opacity: 0.16, roughness: 0.05, clearcoat: 1, depthWrite: false }),
  satin: () => phys('#7f8896', { roughness: 0.6, clearcoat: 0.2, clearcoatRoughness: 0.5, envMapIntensity: 0.8 }),
};
function merged(pieces) { // [geometry, x, y, z, rx, ry, rz]
  const gs = pieces.map(([geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0]) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))); g.translate(x, y, z);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    return g;
  });
  return mergeGeometries(gs, false);
}
function canvasTex(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { c, g: c.getContext('2d'), tex };
}
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
const FONT = { serif: 'Fraunces, Georgia, serif', sans: '"Atkinson Hyperlegible", Arial, sans-serif', mono: '"JetBrains Mono", Menlo, monospace' };

/* ------------------------------------------------------------------ layout (scene units ≈ metres in a diorama) */
const ROW_Z = 1.35, ROW_X0 = -1.65, ROW_DX = 0.3;          // the sorting tray in front of the machine
const BELT = { x0: -3.55, x1: -0.95, y: 0.16 };             // conveyor top surface
const PHONE = new THREE.Vector3(2.6, 0, 0.15);
const CARD = 0.26;
const beltX = (k) => BELT.x0 + 0.12 + k * 0.205;           // 12 cards + the old one on the belt
const rowX = (slot) => ROW_X0 + slot * ROW_DX;

/* ------------------------------------------------------------------ card atlas: 4 × 4 cells of 256 px */
const atlas = canvasTex(1024, 1024);
const cardMode = {}; // id -> { text, tone }
const HUES = [212, 28, 200, 160, 280, 340, 190, 120, 95, 230, 250, 16];
function drawCard(id) {
  const k = id === F.OLD_POST.id ? 12 : IDS.indexOf(id), cx = k % 4, cy = Math.floor(k / 4), x = cx * 256, y = cy * 256, g = atlas.g, p = post(id);
  const m = cardMode[id] || {};
  g.save(); g.translate(x, y); g.clearRect(0, 0, 256, 256);
  const bg = g.createLinearGradient(0, 0, 0, 256); bg.addColorStop(0, m.tone === 'red' ? '#3a1a1f' : '#232d3c'); bg.addColorStop(1, m.tone === 'red' ? '#24111a' : '#121823');
  g.fillStyle = bg; rr(g, 4, 4, 248, 248, 22); g.fill();
  g.strokeStyle = m.tone === 'red' ? '#E5484D' : '#46546a'; g.lineWidth = 3; g.stroke();
  // thumbnail: a muted "photo" with a play mark (no real images, no text)
  const h = HUES[k % 12], th = g.createLinearGradient(18, 18, 238, 128);
  th.addColorStop(0, `hsl(${h} 22% 42%)`); th.addColorStop(1, `hsl(${(h + 40) % 360} 26% 24%)`);
  g.fillStyle = th; rr(g, 18, 18, 220, 112, 14); g.fill();
  g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(70 + (k * 37) % 120, 60, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.moveTo(118, 58); g.lineTo(118, 92); g.lineTo(146, 75); g.closePath(); g.fill();
  g.fillStyle = '#F2F5FA'; g.font = `700 25px ${FONT.sans}`; g.fillText(p.club.length > 15 ? p.club.replace('language club', 'lang. club') : p.club, 20, 165);
  g.fillStyle = '#A9B6C7'; g.font = `400 19px ${FONT.sans}`; g.fillText(p.title.length > 21 ? p.title.slice(0, 20) + '…' : p.title, 20, 192);
  if (m.text) {
    g.fillStyle = m.tone === 'amber' ? '#F2A33A' : m.tone === 'teal' ? '#4fd1c1' : m.tone === 'red' ? '#ff7b7f' : m.tone === 'blue' ? '#8fb2ff' : '#DCE5F0';
    g.font = `600 22px ${FONT.mono}`; g.fillText(m.text, 20, 232);
  } else { g.fillStyle = '#6f7c8f'; g.font = `400 17px ${FONT.mono}`; g.fillText(`${Math.round(p.ageH)} h old · ${p.id}`, 20, 230); }
  g.restore();
}
function setCardText(id, text, tone) {
  const m = cardMode[id] || (cardMode[id] = {});
  if (m.text === text && m.tone === tone) return false;
  m.text = text; m.tone = tone; drawCard(id); return true;
}
function setAllCards(fn) { let ch = false; for (const id of IDS) { const [t, tone] = fn(id); ch = setCardText(id, t, tone) || ch; } if (ch) atlas.tex.needsUpdate = true; }

/* ------------------------------------------------------------------ phone screen + machine screen */
const phoneTex = canvasTex(512, 1040);
function drawPhone(top3, { testSlot = false, day = null } = {}) {
  const g = phoneTex.g;
  g.fillStyle = '#0c1017'; g.fillRect(0, 0, 512, 1040);
  g.fillStyle = '#E8EEF6'; g.font = `600 44px ${FONT.serif}`; g.fillText('Bayview Today', 34, 96);
  g.fillStyle = '#8D9AAD'; g.font = `400 22px ${FONT.sans}`; g.fillText(day ? `For you · day ${day} of 7` : 'For you · club posts', 36, 132);
  const seen = ['seen by 100%', 'seen by 60%', 'seen by 35%'];
  top3.forEach((id, i) => {
    const p = post(id), y = 162 + i * 236, k = IDS.indexOf(id);
    g.fillStyle = '#18202d'; rr(g, 24, y, 464, 214, 22); g.fill();
    if (i === 2 && testSlot) { g.strokeStyle = '#2BB3A3'; g.lineWidth = 4; g.stroke(); }
    const h = HUES[k % 12], th = g.createLinearGradient(40, y + 16, 210, y + 198);
    th.addColorStop(0, `hsl(${h} 22% 44%)`); th.addColorStop(1, `hsl(${(h + 40) % 360} 26% 24%)`);
    g.fillStyle = th; rr(g, 40, y + 16, 170, 182, 14); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.moveTo(112, y + 86); g.lineTo(112, y + 128); g.lineTo(146, y + 107); g.closePath(); g.fill();
    g.fillStyle = '#6f9cf4'; g.font = `700 20px ${FONT.mono}`; g.fillText(`SLOT ${i + 1}`, 230, y + 46);
    g.fillStyle = '#F2F5FA'; g.font = `700 28px ${FONT.sans}`; g.fillText(p.club.length > 14 ? p.club.split(' ')[0] : p.club, 230, y + 92);
    g.fillStyle = '#A9B6C7'; g.font = `400 21px ${FONT.sans}`; g.fillText(p.title.length > 19 ? p.title.slice(0, 18) + '…' : p.title, 230, y + 126);
    g.fillStyle = i === 2 && testSlot ? '#4fd1c1' : '#7f8ca0'; g.font = `400 19px ${FONT.mono}`; g.fillText(i === 2 && testSlot ? 'test slot' : seen[i], 230, y + 178);
  });
  g.fillStyle = '#58657a'; g.font = `400 20px ${FONT.mono}`; g.fillText('below the fold · seen by 4%', 34, 900);
  g.fillStyle = '#141a24'; rr(g, 24, 918, 464, 64, 16); g.fill(); rr(g, 24, 990, 464, 64, 16); g.fill();
  phoneTex.tex.needsUpdate = true;
}
const screenTex = canvasTex(512, 200);
function drawScreen(lines) {
  const g = screenTex.g; g.fillStyle = '#071019'; g.fillRect(0, 0, 512, 200);
  g.font = `600 30px ${FONT.mono}`; g.fillStyle = '#8fb2ff'; g.fillText(lines[0] || '', 24, 56);
  g.font = `400 24px ${FONT.mono}`; g.fillStyle = '#c9d6e6'; g.fillText(lines[1] || '', 24, 110);
  g.fillStyle = '#F2A33A'; g.fillText(lines[2] || '', 24, 160);
  screenTex.tex.needsUpdate = true;
}

/* ------------------------------------------------------------------ build the scene */
function buildScene() {
  stage = createStage({ host: $('#stage'), variant: 'dark', fov: 30 });
  hy = applyHybrid(stage);
  const { scene } = stage;
  const root = new THREE.Group(); scene.add(root);

  // conveyor: aluminium side rails + rollers in one mesh, a rubber belt on top
  const rails = [];
  const len = BELT.x1 - BELT.x0, cxB = (BELT.x0 + BELT.x1) / 2;
  rails.push([rbox(len + 0.1, 0.1, 0.05, 0.02), cxB, BELT.y - 0.02, 0.2], [rbox(len + 0.1, 0.1, 0.05, 0.02), cxB, BELT.y - 0.02, -0.2]);
  for (let i = 0; i <= 8; i++) rails.push([new THREE.CylinderGeometry(0.035, 0.035, 0.36, 16), BELT.x0 + 0.05 + i * (len - 0.1) / 8, BELT.y - 0.05, 0, Math.PI / 2]);
  for (const x of [BELT.x0 + 0.1, BELT.x1 - 0.1]) for (const z of [0.2, -0.2]) rails.push([new THREE.CylinderGeometry(0.018, 0.018, BELT.y - 0.06, 10), x, (BELT.y - 0.06) / 2, z]);
  root.add(new THREE.Mesh(merged(rails), M.alu()));
  root.add(new THREE.Mesh(merged([[rbox(len, 0.025, 0.36, 0.01), cxB, BELT.y - 0.012, 0]]), M.rubber()));

  // the ranking machine: brushed housing, glass lid (lifts in step 2), three glowing modules inside
  const mach = new THREE.Group(); root.add(mach);
  const MW = 1.5, MH = 0.86, MD = 1.05, base = 0.06;
  const shell = [[rbox(MW, 0.08, MD, 0.03), 0, base + 0.04, 0], [rbox(0.06, MH, MD, 0.025), -MW / 2 + 0.03, base + MH / 2, 0], [rbox(0.06, MH, MD, 0.025), MW / 2 - 0.03, base + MH / 2, 0],
    [rbox(MW, MH, 0.06, 0.025), 0, base + MH / 2, -MD / 2 + 0.03], [rbox(MW, MH * 0.5, 0.06, 0.025), 0, base + MH * 0.25, MD / 2 - 0.03]];
  for (const x of [-0.6, 0.6]) for (const z of [-0.4, 0.4]) shell.push([new THREE.CylinderGeometry(0.035, 0.04, base, 16), x, base / 2, z]);
  mach.add(new THREE.Mesh(merged(shell), M.alu()));
  // the opening on the left where posts enter, a slot on the right where the order leaves
  mach.add(new THREE.Mesh(merged([[rbox(0.012, 0.32, 0.4, 0.005), -MW / 2 - 0.002, base + 0.3, 0], [rbox(0.012, 0.26, 0.34, 0.005), MW / 2 + 0.002, base + 0.55, 0]]), M.black()));
  const lid = new THREE.Group(); lid.position.set(0, base + MH, -MD / 2); mach.add(lid); // hinged on the back edge
  lid.add(new THREE.Mesh(rbox(MW, 0.035, MD, 0.015), M.glass()).translateZ(MD / 2));
  lid.add(new THREE.Mesh(merged([[rbox(MW, 0.04, 0.05, 0.015), 0, 0, MD - 0.025], [rbox(MW, 0.04, 0.05, 0.015), 0, 0, 0.025], [rbox(0.05, 0.04, MD, 0.015), MW / 2 - 0.025, 0, MD / 2], [rbox(0.05, 0.04, MD, 0.015), -MW / 2 + 0.025, 0, MD / 2]]), M.darkAlu()));
  // modules: gate (conditional) · score (variable) · sort (loop). Dark blocks with an emissive strip each.
  const MODX = [-0.42, 0, 0.42];
  mach.add(new THREE.Mesh(merged(MODX.map((x) => [rbox(0.3, 0.36, 0.5, 0.03), x, base + 0.26, -0.05])), M.black()));
  const modGlow = new THREE.InstancedMesh(rbox(0.26, 0.03, 0.46, 0.012), new THREE.MeshBasicMaterial({ toneMapped: false }), 3);
  MODX.forEach((x, i) => { modGlow.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, base + 0.455, -0.05)); modGlow.setColorAt(i, new THREE.Color(0x2a3240)); });
  mach.add(modGlow);
  // the front screen shows the objective, the day and the sort counters
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.36), new THREE.MeshBasicMaterial({ map: screenTex.tex, toneMapped: false }));
  screen.position.set(0, base + MH * 0.25, MD / 2 + 0.002); screen.scale.setScalar(0.95); mach.add(screen);

  // the gate (a conditional) sits where the belt meets the machine: an arm that drops for old posts
  const gate = new THREE.Group(); gate.position.set(BELT.x1 - 0.05, BELT.y, 0); root.add(gate);
  gate.add(new THREE.Mesh(merged([[rbox(0.05, 0.5, 0.05, 0.012), 0, 0.25, 0.24], [rbox(0.05, 0.5, 0.05, 0.012), 0, 0.25, -0.24]]), M.darkAlu()));
  const gateArm = new THREE.Mesh(rbox(0.04, 0.04, 0.5, 0.012), new THREE.MeshBasicMaterial({ color: 0x3a4658, toneMapped: false }));
  gateArm.position.set(0, 0.46, 0); gate.add(gateArm);

  // the phone: aluminium frame, black glass, the app on its screen
  const phone = new THREE.Group(); phone.position.copy(PHONE); phone.rotation.y = -0.38; root.add(phone);
  const PW = 0.62, PH = 1.26;
  phone.add(new THREE.Mesh(rbox(PW, PH, 0.07, 0.07), M.darkAlu()).translateY(PH / 2 + 0.08));
  phone.add(new THREE.Mesh(rbox(PW - 0.02, PH - 0.02, 0.074, 0.065), M.black()).translateY(PH / 2 + 0.08));
  const pScreen = new THREE.Mesh(new THREE.PlaneGeometry(PW - 0.06, (PW - 0.06) * 1040 / 512), new THREE.MeshBasicMaterial({ map: phoneTex.tex, toneMapped: false }));
  pScreen.position.set(0, PH / 2 + 0.08, 0.0381); pScreen.material.color.setScalar(0.92); phone.add(pScreen);
  phone.add(new THREE.Mesh(merged([[rbox(0.3, 0.06, 0.2, 0.02), 0, 0.03, 0]]), M.darkAlu())); // stand

  // students: 24 human figures (each stands for 10 of the 240), facing the phone. One instanced mesh.
  const body = merged([
    [new THREE.SphereGeometry(0.052, 18, 14), 0, 0.53, 0],
    [new THREE.CylinderGeometry(0.022, 0.026, 0.05, 10), 0, 0.47, 0],
    [new THREE.CapsuleGeometry(0.068, 0.13, 6, 14), 0, 0.35, 0],
    [new THREE.CapsuleGeometry(0.028, 0.2, 4, 10), -0.04, 0.13, 0], [new THREE.CapsuleGeometry(0.028, 0.2, 4, 10), 0.04, 0.13, 0],
    [new THREE.CapsuleGeometry(0.021, 0.17, 4, 10), -0.095, 0.34, 0.01, 0, 0, 0.12], [new THREE.CapsuleGeometry(0.021, 0.17, 4, 10), 0.095, 0.34, 0.01, 0, 0, -0.12],
  ]);
  const crowd = new THREE.InstancedMesh(body, M.satin(), 24);
  const people = [];
  for (let i = 0; i < 24; i++) {
    const row = Math.floor(i / 8), a = -0.95 + (i % 8) * 0.27 + row * 0.13;
    const r = 1.05 + row * 0.32, x = PHONE.x + 0.25 + Math.cos(a) * r * 0.9 + 0.55, z = PHONE.z + Math.sin(a) * r;
    const yaw = Math.atan2(PHONE.x - x, PHONE.z - z), s = 0.92 + ((i * 7) % 5) * 0.03;
    crowd.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(s, s, s)));
    people.push(new THREE.Vector3(x, 0.4, z));
  }
  root.add(crowd);
  const crowdC = people.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / 24);

  // contact decals instead of shadow maps (Hybrid)
  const sh = (r, s, x, z, sx = 1, sz = 1) => { const m = contactShadow(r, s); m.position.set(x, 0.002, z); m.scale.set(sx, sz, 1); root.add(m); };
  sh(1.1, 0.55, 0, 0, 1.15, 0.85); sh(0.6, 0.45, PHONE.x, PHONE.z, 1, 0.6); sh(1.5, 0.35, cxB, 0, 1.2, 0.35); sh(1.2, 0.32, crowdC.x, crowdC.z); sh(2.1, 0.32, 0, ROW_Z, 1.05, 0.25);

  // post cards: one instanced mesh, each instance reads its own atlas cell
  const cardMat = phys('#ffffff', { map: atlas.tex, emissiveMap: atlas.tex, emissive: 0xffffff, emissiveIntensity: 0.62, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.9 });
  cardMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nattribute vec2 uvOff;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = vMapUv * 0.25 + uvOff;\n#endif\n#ifdef USE_EMISSIVEMAP\nvEmissiveMapUv = vEmissiveMapUv * 0.25 + uvOff;\n#endif');
  };
  const cardGeo = rbox(CARD, CARD, 0.016, 0.022);
  const offs = new Float32Array(13 * 2);
  for (let k = 0; k < 13; k++) { offs[k * 2] = (k % 4) * 0.25; offs[k * 2 + 1] = (3 - Math.floor(k / 4)) * 0.25; }
  cardGeo.setAttribute('uvOff', new THREE.InstancedBufferAttribute(offs, 2));
  const cards = new THREE.InstancedMesh(cardGeo, cardMat, 13);
  cards.instanceMatrix.setUsage(THREE.DynamicDrawUsage); cards.frustumCulled = false; root.add(cards);

  // glass bars under the cards (heights = score or views) and their glowing caps
  const bars = new THREE.InstancedMesh(rbox(0.2, 1, 0.2, 0.012), phys('#9fb3cc', { transparent: true, opacity: 0.3, roughness: 0.1, clearcoat: 1, envMapIntensity: 0.7, depthWrite: false }), 12);
  const caps = new THREE.InstancedMesh(rbox(0.21, 0.02, 0.21, 0.008), new THREE.MeshBasicMaterial({ toneMapped: false }), 12);
  for (const m of [bars, caps]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; root.add(m); for (let i = 0; i < 12; i++) m.setColorAt(i, new THREE.Color(1, 1, 1)); }

  // the loop's scanner: a glowing ring that visits each card in turn (step 2)
  const scanner = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.008, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(ACCENT.blue).multiplyScalar(2), toneMapped: false }));
  scanner.visible = false; root.add(scanner);

  // glowing data paths: amber = input (posts + history), blue = output (the order), teal = views, amber feedback = history
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const curves = {
    input: new THREE.CatmullRomCurve3([V(-3.35, 0.62, 0), V(-2.3, 0.86, 0), V(-1.25, 0.74, 0), V(-0.78, 0.4, 0)]),
    output: new THREE.CatmullRomCurve3([V(0.76, 0.62, 0), V(1.35, 1.12, 0.05), V(2.0, 1.05, 0.12), V(PHONE.x - 0.28, 0.9, PHONE.z + 0.08)]),
    views: new THREE.CatmullRomCurve3([V(PHONE.x + 0.2, 0.95, PHONE.z + 0.12), V(PHONE.x + 0.75, 1.05, PHONE.z + 0.1), V(crowdC.x, 0.78, crowdC.z)]),
    feedback: new THREE.CatmullRomCurve3([V(crowdC.x + 0.1, 0.8, crowdC.z - 0.25), V(crowdC.x - 0.2, 1.9, -1.15), V(1.2, 2.3, -1.45), V(-0.9, 1.9, -1.0), V(-0.55, 1.05, -0.2)]),
  };
  const paths = {
    input: glowPath(curves.input, ACCENT.amber), output: glowPath(curves.output, ACCENT.blue),
    views: glowPath(curves.views, ACCENT.teal), feedback: glowPath(curves.feedback, ACCENT.amber, { radius: 0.01 }),
  };
  for (const p of Object.values(paths)) root.add(p);
  const parts = createParticles(160); root.add(parts.mesh);

  // labels
  const twinLab = ['P03', 'P04'].map((id) => { const l = makeLabel('', { tone: 'blue' }); root.add(l); l.userData.id = id; l.show(false); return l; });
  const topLab = makeLabel('', { tone: 'amber' }); root.add(topLab); topLab.show(false);
  const oldLab = makeLabel('12 days old → dropped', { tone: 'red' }); root.add(oldLab); oldLab.show(false);
  const rail = labelRail(stage, $('#stage'), { top: (w, h) => Math.max(78, h * 0.12) });
  const caption = stageCaption($('#stage'));

  return { root, mach, lid, modGlow, gate, gateArm, phone, crowd, cards, bars, caps, scanner, paths, curves, parts, twinLab, topLab, oldLab, rail, caption, people, crowdC };
}

/* ------------------------------------------------------------------ view state per step */
const view = {
  step: 'hook', mode: 'belt', obj: 'completion', noticeObj: 'completion',
  slot: {}, lift: {}, hot: {}, heights: {}, barColor: {}, // per post id
  old: { x: beltX(0) - 0.25, drop: 0, show: false },
  sort: { i: 0, t: 0, playing: false, arr: [], held: null, cmp: 0, mov: 0 },
  day: { d: 7, t: 0, playing: false },
  scan: { k: 0, t: 0, on: false },
};
const CAPTIONS = {
  s1: () => S.caption.key([['#F2A33A', 'input: posts + history'], ['#2F6FEB', 'output: an order']]),
  s2: () => S.caption.key([['#2F6FEB', 'the loop visits each post'], ['#E5484D', 'the conditional drops old posts']]),
  s3: () => S.caption.key([['#F2A33A', 'being compared'], ['#2F6FEB', 'lifted: being placed']]),
  s4: () => S.caption.key([['#2F6FEB', 'top 3 → the phone']]),
  s5: () => S.caption.key([['#2BB3A3', 'views'], ['#F2A33A', 'history fed back in'], ['#2F6FEB', "the day's top 3"]]),
  s6: () => S.caption.key([['#2F6FEB', 'output'], ['#2BB3A3', 'views'], ['#F2A33A', 'history → input']]),
  notice: () => S.caption.key([['#2BB3A3', 'reached the top 3 at least once'], ['#2F6FEB', 'the twins']]),
  ex3: () => S.caption.key([['#F2A33A', 'more views → more chance to earn (on YouTube)']]),
};
const STAGE_TEXT = {
  hook: 'Twelve post cards on a conveyor, a ranking machine, a phone showing three posts, and a crowd of students.',
  s1: 'Amber path: posts and their history go into the machine. Blue path: an order comes out to the phone.',
  s2: 'The lid lifts. A blue ring visits each card in turn and a score appears on it. An extra, 12-day-old Yearbook post is stopped at the gate.',
  s3: 'The cards stand on glass bars as tall as their scores. An insertion sort replays: two cards light amber when compared, one card is lifted and placed.',
  s4: 'The bars re-sort for the chosen objective, and the phone shows the new top three.',
  s5: 'Days 1 to 7 play. Views flow from the phone to the students and back into the machine. Robotics and Science, equally good, end with very different views.',
  s6: 'Seen from above: posts, machine, phone, students and the history path form one loop.',
  ex1: 'Close-up of the phone. Slot 3 is marked as a test slot.',
  ex2: 'The phone and the students who scroll it.',
  ex3: 'Bars of each post\'s views for the week. The tallest is highlighted.',
  notice: 'Bars show each post\'s views for the week under the chosen objective. Posts that reached the top 3 glow teal.',
};
// camera shots: azimuth/elevation in degrees around a target; vx shifts the picture beside the text column
const SHOTS = {
  hook: { az: 16, elev: 19, dist: 12.2, tx: 0.7, ty: 0.25, tz: 0.15, vx: -0.45, vy: 1 },
  s1: { az: 6, elev: 17, dist: 10.2, tx: 0.45, ty: 0.7, tz: 0.1, vx: 1 },
  s2: { az: -14, elev: 26, dist: 5.9, tx: -1.55, ty: 0.55, tz: 0.15, vx: 1 },
  s3: { az: 0, elev: 15, dist: 7.0, tx: 0, ty: 0.95, tz: ROW_Z, vx: 1 },
  s4: { az: 8, elev: 15, dist: 8.6, tx: 0.35, ty: 0.75, tz: 0.85, vx: 1 },
  s5: { az: 18, elev: 24, dist: 10.4, tx: 0.95, ty: 0.75, tz: 0.4, vx: 1 },
  s6: { az: 4, elev: 68, dist: 13.4, tx: 1.1, ty: 0.3, tz: 0.15, vx: 1 },
  ex1: { az: -12, elev: 6, dist: 3.3, tx: PHONE.x, ty: 0.78, tz: PHONE.z, vx: 1 },
  ex2: { az: 38, elev: 15, dist: 6.4, tx: PHONE.x + 0.75, ty: 0.6, tz: PHONE.z + 0.1, vx: 1 },
  ex3: { az: -6, elev: 12, dist: 7.6, tx: -0.2, ty: 1.0, tz: ROW_Z, vx: 1 },
  notice: { az: 8, elev: 18, dist: 9.6, tx: 0.4, ty: 1.0, tz: 0.85, vx: 1 },
};
const MODE = { hook: 'belt', s1: 'belt', s2: 'belt', s3: 'row', s4: 'row', s5: 'row', s6: 'row', ex1: 'belt', ex2: 'belt', ex3: 'row', notice: 'row' };

function phoneFor(step) {
  if (step === 's4') return drawPhone(DAY0[view.obj].slice(0, 3));
  if (step === 's5') { const d = Math.max(1, view.day.d); return drawPhone(RUN.completion.log[d - 1].top3, { day: d }); }
  if (step === 'notice') return drawPhone(RUN[view.noticeObj].log[6].top3, { day: 7, testSlot: view.noticeObj === 'discovery' });
  if (step === 'ex1') return drawPhone(DAY0.discovery.slice(0, 3), { testSlot: true });
  return drawPhone(DAY0.completion.slice(0, 3));
}
function screenFor(step) {
  const o = step === 'notice' ? view.noticeObj : step === 's4' ? view.obj : 'completion';
  const name = F.OBJECTIVES[o].name.replace(' (each post gets a turn)', '');
  if (step === 's3') return drawScreen(['SORT · insertion', `compare ${view.sort.cmp}/${SORT.comparisons}  move ${view.sort.mov}/${SORT.moves}`, 'score = watched to the end']);
  if (step === 's2') return drawScreen(['IF age > 10 days: DROP', 'FOR EACH post: score it', 'score = watched to the end']);
  if (step === 's5') return drawScreen([`DAY ${view.day.d} of 7`, '240 students · 3 slots', 'history += today\'s views']);
  if (step === 'notice') return drawScreen(['WEEK DONE', name.length > 22 ? name.slice(0, 22) + '…' : name, `${fmt(RUN[o].finishedViews)} finished views`]);
  return drawScreen(['OBJECTIVE', name, `12 posts in · top 3 out`]);
}

function setRowFromOrder(order) { order.forEach((id, i) => { view.slot[id] = i; }); }
function setHeightsScore(obj) { const w = F.OBJECTIVES[obj].w; for (const id of IDS) view.heights[id] = 0.08 + F.score(F.byId(id), w) * (obj === 'completion' ? 1.9 : 1.15); } // bar height ∝ score
function setHeightsViews(v, max = 1750) { for (const id of IDS) view.heights[id] = 0.05 + (v[id] / max) * 1.75; }
function setBarColors(fn) { for (const id of IDS) view.barColor[id] = fn(id); }

function goStep(step, opts = {}) {
  view.step = step;
  view.mode = MODE[step] || 'belt';
  view.sort.playing = false; view.day.playing = false; view.scan.on = false;
  for (const id of IDS) { view.hot[id] = 0; view.lift[id] = 0; }
  const fixed = () => IDS.forEach((id, i) => { view.slot[id] = i; });
  // cards' printed values
  if (step === 's2' || step === 's1' || step === 'hook' || step === 'ex1' || step === 'ex2') setAllCards((id) => (step === 's2' ? [null, null] : [null, null]));
  if (step === 's3') { sortReset(); if (!stageReduced()) view.sort.playing = true; else sortFinish(); setHeightsScore('completion'); setBarColors(() => 'neutral'); setAllCards((id) => [`score ${F.score(F.byId(id), F.OBJECTIVES.completion.w).toFixed(2)}`, 'amber']); }
  if (step === 's4') { setRowFromOrder(DAY0[view.obj]); setHeightsScore(view.obj); setBarColors((id) => (DAY0[view.obj].indexOf(id) < 3 ? 'blue' : 'neutral')); s4Cards(); }
  if (step === 's5') { fixed(); view.day.d = stageReduced() ? 7 : 0; view.day.t = 0; view.day.playing = !stageReduced(); dayApply(); }
  if (step === 's6') { fixed(); setHeightsViews(RUN.completion.views); setBarColors((id) => (everTop3(RUN.completion).has(id) ? 'teal' : 'neutral')); setAllCards((id) => [`${fmt(RUN.completion.views[id])} views`, null]); }
  if (step === 'ex3') { fixed(); setHeightsViews(RUN.completion.views); setBarColors((id) => (id === RUN.completion.topPost ? 'amber' : 'neutral')); setAllCards((id) => [`${fmt(RUN.completion.views[id])} views`, id === RUN.completion.topPost ? 'amber' : null]); }
  if (step === 'notice') noticeApply();
  view.scan.on = step === 's2'; view.scan.k = 0; view.scan.t = 0;
  view.old.show = step === 's2'; view.old.drop = 0; view.old.x = beltX(0) - 0.25;
  if (step !== 's2' && step !== 's3') { /* keep values from the branch above */ }
  if (step === 's2') { setAllCards(() => [null, null]); scored.clear(); setCardText(F.OLD_POST.id, null, null); atlas.tex.needsUpdate = true; }
  if (step === 'hook' || step === 's1' || step === 'ex1' || step === 'ex2') setAllCards(() => [null, null]);

  phoneFor(step); screenFor(step);
  $('#stage').setAttribute('aria-label', STAGE_TEXT[step] || STAGE_TEXT.hook);
  if (!webgl) { $('#fallback').src = `fallback/${step}.jpg`; html.classList.toggle('at-hook', step === 'hook'); return; }
  // paths: which are lit for this step
  const lit = { hook: ['input', 'output'], s1: ['input', 'output'], s2: ['input'], s3: [], s4: ['output'], s5: ['input', 'output', 'views', 'feedback'], s6: ['input', 'output', 'views', 'feedback'], ex1: ['output'], ex2: ['output', 'views'], ex3: ['views'], notice: ['output', 'views', 'feedback'] }[step] || [];
  for (const [k, p] of Object.entries(S.paths)) { p.visible = lit.includes(k) || step === 'hook' || step === 's1'; p.setLevel(lit.includes(k) ? 1 : 0); }
  S.parts.set(lit.map((k) => ({ path: S.paths[k], n: k === 'views' ? 16 : k === 'feedback' ? 14 : 9, speed: k === 'feedback' ? 0.07 : 0.16, color: { input: ACCENT.amber, output: ACCENT.blue, views: ACCENT.teal, feedback: ACCENT.amber }[k], size: 0.024 })));
  // labels
  S.rail.set(step === 's1' ? [
    { id: 'in', html: 'Input<small>12 posts + what happened to them</small>', tone: 'amber', anchor: (v) => v.set(-2.6, 0.55, 0) },
    { id: 'proc', html: 'Procedure<small>the same steps every time</small>', tone: '', anchor: (v) => v.set(0, 0.95, 0) },
    { id: 'out', html: 'Output<small>an order: slots 1, 2, 3</small>', tone: 'blue', anchor: (v) => v.set(PHONE.x, 1.4, PHONE.z) },
  ] : step === 's2' ? [
    { id: 'loop', html: 'Loop<small>visit each post in turn</small>', tone: 'blue', anchor: (v) => v.copy(S.scanner.position) },
    { id: 'cond', html: 'Conditional<small>if older than 10 days: drop</small>', tone: 'red', anchor: (v) => v.set(BELT.x1 - 0.05, 0.62, 0.24) },
    { id: 'var', html: 'Variable<small>score, printed on each card</small>', tone: 'amber', anchor: (v) => v.set(beltX(5), BELT.y + 0.32, 0.02) },
  ] : step === 's6' ? [
    { id: 'p', html: 'Posts', tone: 'amber', anchor: (v) => v.set(-1.6, 0.4, ROW_Z) },
    { id: 'm', html: 'Procedure', tone: '', anchor: (v) => v.set(0, 0.9, 0) },
    { id: 'f', html: 'Feed (output)', tone: 'blue', anchor: (v) => v.set(PHONE.x, 1.3, PHONE.z) },
    { id: 's', html: 'Students', tone: 'teal', anchor: (v) => v.copy(S.crowdC).setY(0.6) },
    { id: 'h', html: 'History → input', tone: 'amber', anchor: (v) => S.curves.feedback.getPointAt(0.55, v) },
  ] : []);
  S.caption.set(CAPTIONS[step] ? CAPTIONS[step]() : '');
  S.twinLab.forEach((l) => l.show(step === 's5' || step === 'notice'));
  S.topLab.show(step === 'notice' || step === 'ex3');
  S.oldLab.show(false);
  updateTwinLabels();
  if (director) director.go(step, opts);
  if (opts.cut) settle();
}
const stageReduced = () => (stage ? stage.reduced.value : true);

/* step 2: the loop visits each card; scores appear */
const scored = new Set();
/* step 3: replay the real insertion sort */
function sortReset() {
  view.sort.arr = F.filterFresh(F.POSTS).map((p) => p.id); view.sort.i = 0; view.sort.t = 0; view.sort.held = null; view.sort.cmp = 0; view.sort.mov = 0;
  setRowFromOrder(view.sort.arr); sortPaint();
}
function sortApply(st) {
  const a = view.sort.arr; for (const id of IDS) view.hot[id] = 0;
  if (st.type === 'compare') { view.sort.cmp++; if (!view.sort.held) view.sort.held = st.ids[1]; view.hot[st.ids[0]] = 1; view.hot[st.ids[1]] = 1; view.slot[view.sort.held] = st.j; }
  if (st.type === 'shift') { view.sort.mov++; a[st.to] = st.id; view.slot[st.id] = st.to; view.slot[view.sort.held] = st.from; }
  if (st.type === 'place') { a[st.at] = st.id; view.slot[st.id] = st.at; view.sort.held = null; }
  for (const id of IDS) view.lift[id] = id === view.sort.held ? 1 : 0;
}
function sortStep() { if (view.sort.i >= SORT.steps.length) sortReset(); sortApply(SORT.steps[view.sort.i++]); sortPaint(); }
function sortFinish() { sortReset(); while (view.sort.i < SORT.steps.length) sortApply(SORT.steps[view.sort.i++]); for (const id of IDS) { view.hot[id] = 0; view.lift[id] = 0; } sortPaint(); }
function sortPaint() {
  $('#cmp').textContent = view.sort.cmp; $('#mov').textContent = view.sort.mov;
  const st = SORT.steps[view.sort.i - 1];
  $('#sortNow').textContent = !st ? 'Amber = the two posts being compared. The lifted card is the one being placed.'
    : st.type === 'compare' ? `Compare ${post(st.ids[1]).club} with ${post(st.ids[0]).club}: is its score higher?`
    : st.type === 'shift' ? `Yes, so ${post(st.id).club} slides one place right.` : `${post(st.id).club} is placed in slot ${st.at + 1}.`;
  if (view.step === 's3') screenFor('s3');
  if (view.sort.i >= SORT.steps.length) $('#sortNow').textContent = `Sorted: ${SORT.comparisons} comparisons, ${SORT.moves} moves. Top 3: ${SORT.order.slice(0, 3).map((p) => p.club).join(', ')}.`;
}
$('#cmpT').textContent = SORT.comparisons; $('#movT').textContent = SORT.moves;
$('#sortStep').onclick = () => { view.sort.playing = false; sortStep(); };
$('#sortPlay').onclick = () => { sortReset(); view.sort.playing = !stageReduced(); if (stageReduced()) sortFinish(); };

/* step 4: the objective is a choice */
function s4Cards() { const w = F.OBJECTIVES[view.obj].w; setAllCards((id) => [`score ${F.score(F.byId(id), w).toFixed(2)}`, DAY0[view.obj].indexOf(id) < 3 ? 'blue' : null]); }
function s4Text() { $('#s4top').innerHTML = `<b>${F.OBJECTIVES[view.obj].name}</b> → top 3: ${DAY0[view.obj].slice(0, 3).map((id) => F.byId(id).club).join(', ')}.`; }
document.querySelectorAll('[data-obj]').forEach((b) => b.addEventListener('click', () => {
  view.obj = b.dataset.obj; document.querySelectorAll('[data-obj]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); s4Text();
  if (view.step === 's4') goStep('s4');
}));
s4Text();

/* step 5: the week plays, one day at a time */
function dayApply() {
  const d = view.day.d, v = cumViews(RUN.completion, d), top = d ? RUN.completion.log[d - 1].top3 : DAY0.completion.slice(0, 3);
  setHeightsViews(v); setBarColors((id) => (top.includes(id) ? 'blue' : 'neutral'));
  setAllCards((id) => [`${fmt(v[id])} views`, top.includes(id) ? 'blue' : null]);
  $('#s5day').textContent = d === 7 ? 'After 7 days' : d === 0 ? 'Before day 1' : `After day ${d}`;
  $('#s5r').textContent = fmt(v.P03); $('#s5s').textContent = fmt(v.P04);
  if (view.step === 's5') { phoneFor('s5'); screenFor('s5'); }
  updateTwinLabels();
}
$('#s5r0').textContent = slot0('P03'); $('#s5s0').textContent = slot0('P04');
$('#s5r').textContent = fmt(RUN.completion.views.P03); $('#s5s').textContent = fmt(RUN.completion.views.P04);

function updateTwinLabels() {
  if (!S) return;
  const v = view.step === 's5' ? cumViews(RUN.completion, view.day.d) : RUN[view.noticeObj].views;
  S.twinLab.forEach((l) => l.setText(`${F.byId(l.userData.id).club} <span class="num">${fmt(v[l.userData.id])}</span> views`));
  const r = view.step === 'ex3' ? RUN.completion : RUN[view.noticeObj];
  S.topLab.setText(`${F.byId(r.topPost).club}: ${pct(r.topShare)} of all views`);
}

/* ------------------------------------------------------------------ animation */
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3(), col = new THREE.Color();
const BAR_COL = { neutral: new THREE.Color(0.85, 0.9, 0.97), blue: new THREE.Color(ACCENT.blue), amber: new THREE.Color(ACCENT.amber), teal: new THREE.Color(ACCENT.teal) };
const CAP_COL = { neutral: new THREE.Color(0x56657a), blue: new THREE.Color(ACCENT.blue).multiplyScalar(2.6), amber: new THREE.Color(ACCENT.amber).multiplyScalar(2.6), teal: new THREE.Color(ACCENT.teal).multiplyScalar(2.6) };
const anim = {}; // id -> { x, y, z, h, rx }
function target(id, k) {
  if (view.mode === 'belt') return { x: beltX(k), y: BELT.y + CARD / 2 + 0.01, z: 0, h: 0, ry: -0.12 };
  const s = view.slot[id] ?? k, h = view.heights[id] ?? 0.3;
  return { x: rowX(s), y: h + CARD / 2 + 0.03 + (view.lift[id] ? 0.3 : 0), z: ROW_Z + (view.lift[id] ? 0.12 : 0), h, ry: 0 };
}
function settle() { // jump everything to its target (cuts, reduced motion, captures)
  IDS.forEach((id, k) => { anim[id] = { ...target(id, k) }; });
  if (S) { writeInstances(); for (const l of [...S.twinLab, S.topLab, S.oldLab]) l.userData.el.classList.toggle('hide', !l.userData.wanted); S.bars.visible = S.caps.visible = view.mode === 'row'; stage.renderOnce(); }
}
function writeInstances() {
  IDS.forEach((id, k) => {
    const a = anim[id];
    tmpM.compose(tmpP.set(a.x, a.y, a.z), tmpQ.setFromEuler(new THREE.Euler(0, a.ry, 0)), tmpS.set(1, 1, 1)); S.cards.setMatrixAt(k, tmpM);
    const showBar = view.mode === 'row';
    const hb = Math.max(0.001, a.h);
    tmpM.compose(tmpP.set(a.x, hb / 2, ROW_Z), tmpQ.identity(), tmpS.set(1, showBar ? hb : 0.0001, 1)); S.bars.setMatrixAt(k, tmpM);
    tmpM.compose(tmpP.set(a.x, hb + 0.005, ROW_Z), tmpQ.identity(), tmpS.set(1, 1, 1).multiplyScalar(showBar ? 1 : 0.0001)); S.caps.setMatrixAt(k, tmpM);
    const c = view.hot[id] ? 'amber' : (view.barColor[id] || 'neutral');
    S.bars.setColorAt(k, BAR_COL[c]); S.caps.setColorAt(k, CAP_COL[c]);
  });
  // the old post (step 2 only)
  const o = view.old;
  const e = o.drop * o.drop * (3 - 2 * o.drop); // falls off the front of the belt and lands flat on the floor
  if (o.show) tmpM.compose(tmpP.set(o.x, (BELT.y + CARD / 2 + 0.01) * (1 - e) + 0.012 * e + Math.sin(e * Math.PI) * 0.12, e * 0.5), tmpQ.setFromEuler(new THREE.Euler(-e * Math.PI / 2, -0.12, 0)), tmpS.setScalar(1));
  else tmpM.makeScale(0, 0, 0);
  S.cards.setMatrixAt(12, tmpM);
  for (const m of [S.cards, S.bars, S.caps]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  // labels follow their cards
  S.twinLab.forEach((l, i) => { const a = anim[l.userData.id]; l.position.set(a.x, a.y + (i ? 0.22 : 0.62), a.z); }); // stacked, never touching
  const top = view.step === 'ex3' ? RUN.completion.topPost : RUN[view.noticeObj].topPost; const at = anim[top]; S.topLab.position.set(at.x, at.y + (view.step === 'notice' && ['P03', 'P04'].includes(top) ? 0.45 : 0.22), at.z);
  S.oldLab.position.set(BELT.x1 - 0.2, 0.75, 0.1);
}

function frame(dt, t) {
  const still = stage.reduced.value;
  const k = still ? 1 : Math.min(1, dt * 6);
  IDS.forEach((id, i) => {
    const tg = target(id, i), a = anim[id] || (anim[id] = { ...tg });
    for (const key of ['x', 'y', 'z', 'h', 'ry']) a[key] += (tg[key] - a[key]) * (key === 'h' ? (still ? 1 : Math.min(1, dt * 4)) : k);
  });
  // step 2: the loop's scanner visits each card; the old post reaches the gate and is dropped
  if (view.scan.on) {
    if (!still) view.scan.t += dt;
    const per = 0.55, kk = still ? 12 : Math.min(13, Math.floor(view.scan.t / per));
    if (kk < 12) {
      const id = DAY0.completion.length && F.POSTS[kk].id;
      S.scanner.visible = true; S.scanner.position.set(beltX(kk), BELT.y + CARD / 2 + 0.01, 0.03);
      for (let j = 0; j <= kk; j++) { const pid = F.POSTS[j].id; if (!scored.has(pid)) { scored.add(pid); setCardText(pid, `score ${F.completionRate(F.POSTS[j]).toFixed(2)}`, 'amber'); atlas.tex.needsUpdate = true; } }
      if (id) S.modGlow.setColorAt(1, col.set(ACCENT.amber).multiplyScalar(1.6));
    } else {
      S.scanner.visible = false;
      if (scored.size < 12) { F.POSTS.forEach((p) => { scored.add(p.id); setCardText(p.id, `score ${F.completionRate(p).toFixed(2)}`, 'amber'); }); atlas.tex.needsUpdate = true; }
    }
    // the old card rides to the gate (x = BELT.x1 - 0.2), turns red and falls off
    const gx = BELT.x1 - 0.2, oldT = still ? 99 : view.scan.t;
    view.old.x = Math.min(gx, beltX(0) - 0.25 + oldT * 0.45);
    const atGate = view.old.x >= gx - 1e-3;
    if (atGate && cardMode[F.OLD_POST.id]?.tone !== 'red') { setCardText(F.OLD_POST.id, '12 days: DROP', 'red'); atlas.tex.needsUpdate = true; }
    if (atGate) view.old.drop = Math.min(1, view.old.drop + (still ? 1 : dt * 0.9));
    S.oldLab.show(atGate);
    S.gateArm.material.color.set(atGate ? ACCENT.red : 0x3a4658).multiplyScalar(atGate ? 1.8 : 1);
    S.gateArm.rotation.x = atGate ? 0 : 0;
    if (!still && view.scan.t > 13 * per + 3.5) { view.scan.t = 0; view.old.drop = 0; scored.clear(); setAllCards(() => [null, null]); setCardText(F.OLD_POST.id, null, null); atlas.tex.needsUpdate = true; }
  } else { S.scanner.visible = false; S.gateArm.material.color.set(0x3a4658); }
  // module glow: gate+score in step 2, sort in step 3
  const mg = view.step === 's2' ? [1, 1, 0] : view.step === 's3' ? [0, 0, 1] : view.step === 's4' ? [0, 1, 1] : view.step === 's5' || view.step === 's6' || view.step === 'notice' ? [1, 1, 1] : [0, 0, 0];
  const mc = [ACCENT.red, ACCENT.amber, ACCENT.blue];
  mg.forEach((on, i) => S.modGlow.setColorAt(i, on ? col.set(mc[i]).multiplyScalar(1.7) : col.set(0x2a3240)));
  S.modGlow.instanceColor.needsUpdate = true;
  // lid lifts for the cut-away in steps 2-3
  const open = view.step === 's2' || view.step === 's3' ? 1 : 0;
  S.lid.rotation.x += ((open ? -1.15 : 0) - S.lid.rotation.x) * k; // the lid swings open on its back hinge
  // step 3: the sort replays
  if (view.step === 's3' && view.sort.playing && !still) {
    view.sort.t += dt;
    if (view.sort.i >= SORT.steps.length) { if (view.sort.t > 3) { sortReset(); } }
    else if (view.sort.t > 0.42) { view.sort.t = 0; sortApply(SORT.steps[view.sort.i++]); sortPaint(); if (view.sort.i >= SORT.steps.length) { for (const id of IDS) { view.hot[id] = 0; view.lift[id] = 0; } } }
  }
  // step 5: the days play
  if (view.step === 's5' && view.day.playing && !still) {
    view.day.t += dt;
    if (view.day.t > (view.day.d === 7 ? 4 : 1.7)) { view.day.t = 0; view.day.d = view.day.d === 7 ? 0 : view.day.d + 1; dayApply(); }
  }
  writeInstances();
  S.parts.update(dt, still);
  for (const l of [...S.twinLab, S.topLab, S.oldLab]) l.userData.el.classList.toggle('hide', !l.userData.wanted);
  S.bars.visible = S.caps.visible = view.mode === 'row';
}

/* ------------------------------------------------------------------ boot 3D */
if (webgl) {
  S = buildScene();
  IDS.forEach((id) => drawCard(id)); drawCard(F.OLD_POST.id); atlas.tex.needsUpdate = true;
  const shift = () => (innerWidth > 980 && !Q.has('capture') ? 240 : 0); // fallback stills are framed centred
// On shorter screens the hook title would sit on the conveyor: lift the picture a little there.
const lift = () => (innerWidth > 980 && innerHeight < 1000 && !Q.has('capture') ? 90 : 0);
  director = createDirector(stage, {
    initial: { vy: 0, ...SHOTS.hook }, angular: ['az'],
    apply(s) {
      const az = (s.az * Math.PI) / 180, el = (s.elev * Math.PI) / 180;
      stage.controls.target.set(s.tx, s.ty, s.tz);
      stage.camera.position.set(s.tx + s.dist * Math.sin(az) * Math.cos(el), s.ty + s.dist * Math.sin(el), s.tz + s.dist * Math.cos(az) * Math.cos(el));
      stage.setViewOffset(s.vx * shift(), (s.vy || 0) * lift());
    },
  });
  for (const [k, v] of Object.entries(SHOTS)) director.define(k, { vy: 0, ...v });
  addEventListener('resize', () => stage.setViewOffset(director.state.vx * shift(), (director.state.vy || 0) * lift()));
  stage.controls.maxDistance = 14; stage.controls.maxPolarAngle = Math.PI * 0.49;
  $('#resetView').onclick = () => director.reset();
  const zoom = (f) => { const c = stage.controls; const v = stage.camera.position.clone().sub(c.target).multiplyScalar(f); v.setLength(THREE.MathUtils.clamp(v.length(), c.minDistance, c.maxDistance)); stage.camera.position.copy(c.target).add(v); };
  $('#zoomIn').onclick = () => zoom(0.85); $('#zoomOut').onclick = () => zoom(1.18);
  stage.onFrame(frame);
  // quality toggle (high = bloom; low = no post-processing, for Chromebooks)
  const qb = $('button[data-quality]');
  const paintQ = (q) => { qb.textContent = 'Quality: ' + q; qb.setAttribute('aria-pressed', String(q === 'high')); };
  hy.onQuality(paintQ); paintQ(hy.quality.value);
  qb.onclick = () => hy.setQuality(hy.quality.value === 'high' ? 'low' : 'high', { save: true });
  document.fonts.ready.then(() => { IDS.forEach((id) => drawCard(id)); drawCard(F.OLD_POST.id); atlas.tex.needsUpdate = true; phoneFor(view.step); screenFor(view.step); });
} else { $('button[data-quality]').hidden = true; }

/* ------------------------------------------------------------------ scroll story */
const steps = [...document.querySelectorAll('[data-step]')];
goStep('hook', { cut: true });
createScroller({ steps, onStep: (s) => { if (!Q.get('shot')) goStep(s); } }); // ?shot= pins one step for fallback capture
if (webgl) watchStageRegions([...document.querySelectorAll('.stage-region')], (on) => { stage.setRunning(on); $('#stageTools').style.opacity = on ? 1 : 0; });

/* ------------------------------------------------------------------ simulation: notice */
const objSel = $('#objSel');
objSel.innerHTML = Object.entries(F.OBJECTIVES).map(([k, o]) => `<option value="${k}">${o.name}</option>`).join('');
function noticeApply() {
  const r = RUN[view.noticeObj], ever = everTop3(r);
  IDS.forEach((id, i) => { view.slot[id] = i; });
  setHeightsViews(r.views); setBarColors((id) => (['P03', 'P04'].includes(id) ? 'blue' : ever.has(id) ? 'teal' : 'neutral'));
  setAllCards((id) => [`${fmt(r.views[id])} views`, ever.has(id) ? 'teal' : null]);
  updateTwinLabels();
  if (view.step === 'notice') { phoneFor('notice'); screenFor('notice'); }
}
function because(o, r) {
  const c = RUN.completion;
  if (o === 'completion') return `Posts that were shown and finished early climb, and slots 1–3 get almost all the views, so ${F.byId(r.topPost).club} takes ${pct(r.topShare)} and only ${r.clubsInTop3} of 12 posts ever reach the top 3. Robotics and Science are equally good, yet end ${fmt(r.views.P03)} to ${fmt(r.views.P04)}.`;
  if (o === 'likes') return `Rewarding likes favours posts people tap, not posts they finish, so ${F.byId(r.topPost).club} leads with ${pct(r.topShare)} and finished views drop to ${fmt(r.finishedViews)} (from ${fmt(c.finishedViews)}).`;
  if (o === 'newest') return `Being new doesn't make a post better: the three newest posts hold the top 3 all week, so only ${r.clubsInTop3} posts are ever seen and finished views fall to ${fmt(r.finishedViews)}.`;
  return `The test slot gives every post a turn in slot 3, so ${r.clubsInTop3} posts reach the top 3 (not ${c.clubsInTop3}) and Science gets a fair chance: ${fmt(r.views.P04)} views vs Robotics ${fmt(r.views.P03)}. The cost: ${fmt(c.finishedViews - r.finishedViews)} fewer finished views, about ${Math.round(100 * (c.finishedViews - r.finishedViews) / c.finishedViews)}%.`;
}
function renderSim() {
  const r = RUN[view.noticeObj], c = RUN.completion;
  const d = r.finishedViews - c.finishedViews;
  $('#ro1').className = 'readouts four';
  $('#ro1').innerHTML = `
    <div class="ro ${d ? 'changed' : ''}"><div class="v">${fmt(r.finishedViews)}</div><div class="k"><b>finished views</b> in the week${d ? ` (${d > 0 ? '+' : ''}${fmt(d)} vs watch to the end)` : ''}</div></div>
    <div class="ro"><div class="v">${pct(r.topShare)}</div><div class="k"><b>biggest post's share</b> of all ${fmt(r.totalViews)} views: ${F.byId(r.topPost).club}</div></div>
    <div class="ro ${r.clubsInTop3 !== c.clubsInTop3 ? 'changed' : ''}"><div class="v">${r.clubsInTop3} of 12</div><div class="k"><b>posts that ever reached the top 3</b></div></div>
    <div class="ro twin"><div class="v">${fmt(r.views.P03)} · ${fmt(r.views.P04)}</div><div class="k"><b>Robotics · Science</b> views (equally good posts)</div></div>`;
  $('#bc1').innerHTML = `<b>Because:</b> ${because(view.noticeObj, r)}`;
}
objSel.addEventListener('change', () => { view.noticeObj = objSel.value; renderSim(); noticeApply(); if (view.step === 'notice') goStep('notice'); });
renderSim();

const RC = RUN.completion, RN = RUN.newest, RD = RUN.discovery;
const PROMPTS = [
  { obj: 'newest', q: 'Set the live control to <b>Newest first</b>. Which post gets the most views this week?', opts: ['Basketball', 'Cooking', 'Drama', 'Science'], ans: ['Basketball', 'Cooking', 'Drama', 'Science'].indexOf(F.byId(RN.topPost).club),
    right: `${F.byId(RN.topPost).club}: it is the newest post, so it sits in slot 1 every day and takes ${pct(RN.topShare)} of all views. Finished views fall from ${fmt(RC.finishedViews)} to ${fmt(RN.finishedViews)}, because being new doesn't make a post more watchable.`,
    wrong: ['Basketball wins under "watch to the end". Look at the readouts again.', '', 'Drama wins under "most likes".', 'Science never reaches the top 3 under this rule.'] },
  { obj: 'completion', q: `Set it to <b>Watch to the end</b>. Robotics and Science are equally good. Why does Robotics end with ${(RC.views.P03 / RC.views.P04).toFixed(1)}× the views?`,
    opts: ['Robotics is a better post', 'It started in a higher slot, got seen, and those views fed its score', 'Students don\'t like science', 'The sort has a bug'], ans: 1,
    right: `Yes. Robotics started in slot ${slot0('P03')} and Science in slot ${slot0('P04')}. Being seen gave Robotics more finishes in its history, which kept it high; Science was lower down the screen, where only 4% scroll, so it never got the chance to prove itself. ${fmt(RC.views.P03)} views vs ${fmt(RC.views.P04)}.`,
    wrong: ['They are equally good: half of viewers finish each.', '', 'The model gives both posts the same appeal; students react to them the same way.', 'The sort is correct (checked step by step). The difference comes from where each post started.'] },
  { obj: 'discovery', q: 'Set it to <b>Watch to the end + a test slot</b>. What do you gain, and what does it cost?',
    opts: [`More posts reach the top 3 (${RD.clubsInTop3} instead of ${RC.clubsInTop3}) for about ${Math.round(100 * (RC.finishedViews - RD.finishedViews) / RC.finishedViews)}% fewer finished views`, 'Nothing changes', 'Finished views double', 'Robotics disappears from the feed'], ans: 0,
    right: `${RD.clubsInTop3} posts reach the top 3 instead of ${RC.clubsInTop3}, and Science finally gets a fair turn: ${fmt(RD.views.P04)} views vs Robotics ${fmt(RD.views.P03)}. The cost is ${fmt(RC.finishedViews - RD.finishedViews)} fewer finished views (${fmt(RD.finishedViews)} vs ${fmt(RC.finishedViews)}). Spreading attention is a choice with a small price.`,
    wrong: ['', 'Look at "posts that ever reached the top 3".', 'Finished views go slightly down, not up.', `Robotics still gets ${fmt(RD.views.P03)} views.`] },
];
const pstate = JSON.parse(localStorage.getItem('tb3d.feed.prompts') || '{"i":0}');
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
    if (view.noticeObj !== p.obj) { fb.className = 'fb show'; fb.innerHTML = `First set the live control to <b>${F.OBJECTIVES[p.obj].name.replace(' (each post gets a turn)', '')}</b>, then look again.`; inp.checked = false; return; }
    if (i === p.ans) {
      inp.closest('label').classList.add('right'); fb.className = 'fb show'; fb.innerHTML = `<b>Yes.</b> ${p.right} <br><button class="btn next" type="button">Next prompt →</button>`;
      fb.querySelector('.next').onclick = () => { pstate.i++; localStorage.setItem('tb3d.feed.prompts', JSON.stringify(pstate)); renderPrompt(); };
    } else { inp.closest('label').classList.add('wrong'); fb.className = 'fb show'; fb.innerHTML = `<b>Not quite.</b> ${p.wrong[i]} Try again.`; }
  }));
}
renderPrompt();
if (teacher) unlock('quiz');

/* ------------------------------------------------------------------ check yourself */
const QUESTIONS = [
  { id: 'q1', stem: 'In Bayview Today\'s feed, what is the <b>output</b> of the algorithm?', options: ['The 12 club posts', 'The order the posts appear in', 'The students\' phones', 'The score formula'], answer: 1,
    why: { right: 'The posts and their history go in; an order comes out. Slots 1, 2 and 3 are the top of that order.', wrong: ['The posts are the input.', '', 'Phones display the output; they aren\'t the output.', 'The score formula is part of the procedure.'] } },
  { id: 'q2', stem: 'Which part of the procedure is a <b>conditional</b>?', options: ['Giving each post a score', 'If a post is older than 10 days, drop it', 'Visiting each post in turn', 'Showing slot 1 to everyone'], answer: 1,
    why: { right: 'A conditional is an "if … then" decision. It filtered out the 12-day-old Yearbook post.', wrong: ['Storing a score uses a variable.', '', 'Visiting each post in turn is a loop.', 'That is how students look, not a step in the procedure.'] } },
  { id: 'q3', stem: 'What does <b>sorting</b> change?', options: ['Which posts exist', 'The order of the posts', 'How good each post is', 'How many students open the app'], answer: 1,
    why: { right: 'The insertion sort made 30 comparisons and 19 moves, and every post was still there at the end, just in a new order.', wrong: ['Filtering removes posts; sorting doesn\'t.', '', 'How good a post really is stays hidden; the sort never touches it.', 'The number of students is fixed at 240.'] } },
  { id: 'q4', stem: 'Who decides what the feed <b>rewards</b>?', options: ['Nobody: the algorithm decides by itself', 'The people who build and run the feed choose the objective', 'The students, by voting', 'The posts'], answer: 1,
    why: { right: 'Someone writes the objective into the score: watch time, likes, newness or a mix. That choice is power over what a community sees.', wrong: ['An algorithm only follows the steps people gave it.', '', 'Students react, but they don\'t set the objective.', 'Posts are the input, not the rule.'] } },
  { id: 'q5', stem: 'Robotics and Science are equally good, but Robotics gets about 2.4 times the views. Why?', options: ['Robotics is a better post', 'It started higher, got seen more, and its views fed back into its score', 'The sort made a mistake', 'Science was posted too long ago to show'], answer: 1,
    why: { right: 'This is the trap: the feed mostly shows what it showed before. A small head start grows every day.', wrong: ['They are equally good: half of viewers finish each.', '', 'The sort was checked step by step.', 'Both are less than a day old.'] } },
  { id: 'q6', stem: 'What makes this feed a <b>feedback loop</b>?', options: ['It runs every day', 'Today\'s output (what got seen) becomes tomorrow\'s input (the history it ranks with)', 'It uses a loop to sort', 'Students leave feedback in the comments'], answer: 1,
    why: { right: 'Output becomes input. That is the systems idea: connected parts, so effects come back around.', wrong: ['Running daily alone isn\'t a loop; the results must come back in.', '', 'A loop in code is different from a feedback loop in a system.', 'There are no comments in this model.'] } },
];
const quizState = renderQuiz($('#quiz'), QUESTIONS, { storeKey: 'tb3d.feed.quiz', onComplete: () => unlock('apply') });
if (teacher) unlock('apply');

/* ------------------------------------------------------------------ your turn: feed rules editor */
const GOALS = [
  { id: 'A', name: 'Goal A · Give everyone a turn', text: `Get at least <b>10 of the 12 posts</b> into the top 3 at least once, while keeping finished views at least <b>97%</b> of the "watch to the end" setting (${fmt(Math.ceil(0.97 * F.BASE_FINISHED))} or more).` },
  { id: 'B', name: 'Goal B · No runaway winner', text: 'Make sure <b>no single post takes more than 40%</b> of the week\'s views.' },
  { id: 'C', name: 'Goal C · Engagement only', text: `On purpose, set the feed to get the <b>most finished views possible</b> (${fmt(F.BASE_FINISHED)}). In your portfolio, explain <b>who loses</b> under this setting and why.` },
];
const rules = { completion: 1, likes: 0, fresh: 0, reserve: false, goal: 0, table: false };
let runs = JSON.parse(localStorage.getItem('tb3d.feed.runs') || '[]');
const evalRun = (s) => { const r = F.run(F.custom(s, s.reserve)); return { r, met: { A: F.GOALS.A.test(r), B: F.GOALS.B.test(r), C: F.GOALS.C.test(r) } }; };
const settingsText = (s) => `Watch to the end ${(+s.completion).toFixed(2)} · Likes ${(+s.likes).toFixed(2)} · Freshness ${(+s.fresh).toFixed(2)} · Test slot ${s.reserve ? 'on' : 'off'}`;
function chartSVG(r, { width = 760, small = false } = {}) {
  const ever = everTop3(r), rowH = small ? 22 : 30, labelW = small ? 150 : 210, plotW = width - labelW - 120, max = Math.max(1800, ...Object.values(r.views));
  let y = 12, out = '';
  IDS.forEach((id) => {
    const v = r.views[id], w = Math.max(2, (plotW * v) / max), p = F.byId(id), isTop = id === r.topPost;
    const fill = isTop ? '#F2A33A' : ever.has(id) ? '#2BB3A3' : '#9AA7B8';
    out += `<text x="${labelW - 10}" y="${y + rowH * 0.68}" text-anchor="end" font-size="${small ? 13 : 16}" fill="#1E2430" font-family="Atkinson Hyperlegible, sans-serif">${p.club}</text>`;
    out += `<rect x="${labelW}" y="${y + 3}" width="${w}" height="${rowH - 7}" rx="4" fill="${fill}"/>`;
    out += `<text x="${labelW + w + 8}" y="${y + rowH * 0.68}" font-size="${small ? 12 : 15}" fill="#1E2430" font-family="JetBrains Mono, monospace">${fmt(v)}</text>`;
    y += rowH;
  });
  const h = y + (small ? 8 : 34);
  const foot = small ? '' : `<text x="${labelW}" y="${h - 10}" font-size="13" fill="#6B7282" font-family="Atkinson Hyperlegible, sans-serif">Amber = most views. Teal = reached the top 3 at least once. Grey = never in the top 3.</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${h}" width="${width}" height="${h}" role="img" aria-label="Bar chart of each post's views in the week"><rect width="100%" height="100%" fill="#fff"/>${out}${foot}</svg>`;
}
function renderEditor() {
  const { r, met } = evalRun(rules);
  for (const [k, id] of [['completion', 'wC'], ['likes', 'wL'], ['fresh', 'wF']]) { $(`#${id}`).value = rules[k]; $(`#${id}o`).textContent = (+rules[k]).toFixed(2); }
  $('#reserve').checked = rules.reserve;
  const allZero = +rules.completion + +rules.likes + +rules.fresh === 0;
  $('#runWeek').disabled = allZero;
  $('#chart').innerHTML = `<div class="bi-kpis">
      <div class="ro"><div class="v">${fmt(r.finishedViews)}</div><div class="k">finished views (${Math.round((100 * r.finishedViews) / F.BASE_FINISHED)}% of ${fmt(F.BASE_FINISHED)})</div></div>
      <div class="ro"><div class="v">${r.clubsInTop3} of 12</div><div class="k">posts that reached the top 3</div></div>
      <div class="ro"><div class="v">${pct(r.topShare)}</div><div class="k">biggest post's share (${F.byId(r.topPost).club})</div></div></div>` + (allZero ? '<p class="small">Give at least one weight a value above 0: with no objective, the feed has nothing to rank by.</p>' : chartSVG(r));
  $('#chartTable').innerHTML = `<table><thead><tr><th>Post</th><th>Views</th><th>Finished</th><th>Top-3 days</th></tr></thead><tbody>${IDS.map((id) => `<tr><td>${F.byId(id).club}</td><td class="n">${fmt(r.views[id])}</td><td class="n">${fmt(r.finishes[id])}</td><td class="n">${r.final.find((p) => p.id === id).topDays || 0}</td></tr>`).join('')}</tbody></table>`;
  const chk = (ok, title, text) => `<div class="chk ${ok ? 'ok' : 'no'}"><span class="ic" aria-hidden="true">${ok ? '✓' : '!'}</span><span><b>${title}: ${ok ? 'pass' : 'not yet'}</b>${text}</span></div>`;
  const g = GOALS[rules.goal];
  $('#checks').innerHTML = '<h4>Goal checks</h4>' +
    chk(met.A, 'A · Turns', ` ${r.clubsInTop3} posts reached the top 3; finished views ${Math.round((100 * r.finishedViews) / F.BASE_FINISHED)}%.`) +
    chk(met.B, 'B · Spread', ` Biggest share ${pct(r.topShare)} (limit 40%).`) +
    chk(met.C, 'C · Engagement', ` ${fmt(r.finishedViews)} of a possible ${fmt(F.BASE_FINISHED)} finished views.`) +
    `<div class="goal-met ${met[g.id] ? 'yes' : 'no'}">${met[g.id] ? `These rules meet ${g.name.split(' · ')[0]}. Run the week to save it.` : `Not yet: ${g.name.split(' · ')[0]} isn't met.`}</div>`;
}
function renderGoals() {
  $('#goals').innerHTML = GOALS.map((g, i) => `<button class="goal" type="button" aria-pressed="${i === rules.goal}" data-i="${i}">${g.name}${runs.some((s) => s.met[g.id]) ? '<span class="tick">✓</span>' : ''}</button>`).join('');
  $('#goals').querySelectorAll('.goal').forEach((b) => (b.onclick = () => { rules.goal = +b.dataset.i; renderGoals(); renderEditor(); }));
  $('#goalText').innerHTML = GOALS[rules.goal].text;
}
$('#rulesForm').addEventListener('input', (e) => { if (e.target.type === 'range') rules[e.target.name] = +e.target.value; if (e.target.id === 'reserve') rules.reserve = e.target.checked; renderEditor(); });
$('#tableToggle').onclick = () => { rules.table = !rules.table; $('#tableToggle').setAttribute('aria-pressed', rules.table); $('#chartTable').hidden = !rules.table; $('#chart').hidden = rules.table; };
$('#runWeek').onclick = () => {
  const { r, met } = evalRun(rules), g = GOALS[rules.goal];
  const snap = { n: runs.length + 1, goal: g.id, completion: rules.completion, likes: rules.likes, fresh: rules.fresh, reserve: rules.reserve, finished: r.finishedViews, spread: r.clubsInTop3, share: r.topShare, top: r.topPost, met };
  runs.push(snap); localStorage.setItem('tb3d.feed.runs', JSON.stringify(runs));
  const hits = GOALS.filter((x) => met[x.id]).map((x) => x.id);
  $('#runNote').textContent = `Saved as Run ${snap.n}${hits.length ? `: meets Goal ${hits.join(' and ')}` : ': meets no goal yet'}.`;
  renderGoals(); renderPortfolio(); checkHandin();
};
renderGoals(); renderEditor();

/* ------------------------------------------------------------------ portfolio + hand-in */
const pick = JSON.parse(localStorage.getItem('tb3d.feed.pick') || '{}');
const bec = JSON.parse(localStorage.getItem('tb3d.feed.because') || '{}');
const svgURL = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
function renderPortfolio() {
  $('#portfolio').innerHTML = GOALS.map((g) => {
    const mine = runs.filter((s) => s.met[g.id]);
    if (!pick[g.id] && mine.length) pick[g.id] = mine[mine.length - 1].n;
    return `<div class="pgoal"><h3>${g.name}</h3><div class="gt">${mine.length ? `${mine.length} saved run${mine.length > 1 ? 's meet' : ' meets'} this goal` : 'No run meets this goal yet'}</div>
      ${mine.map((s) => `<label class="trace"><input type="radio" name="pick-${g.id}" value="${s.n}" ${pick[g.id] === s.n ? 'checked' : ''}><span><b>Run ${s.n}</b><br><span class="m">${settingsText(s)}</span><img alt="Chart for run ${s.n}: ${s.spread} of 12 posts reached the top 3; biggest share ${pct(s.share)}" src="${svgURL(chartSVG(F.run(F.custom(s, s.reserve)), { width: 520, small: true }))}"></span></label>`).join('')}
      <label class="small" for="bec-${g.id}">Finish the sentence:</label>
      <textarea id="bec-${g.id}" data-g="${g.id}" placeholder="${g.id === 'C' ? 'Under this setting the posts that lose are… because…' : 'I chose these rules because…'}">${bec[g.id] || ''}</textarea>
      ${mine.length ? `<button class="btn ghost dl" data-g="${g.id}">Download PNG</button>` : ''}</div>`;
  }).join('');
  localStorage.setItem('tb3d.feed.pick', JSON.stringify(pick));
  $('#portfolio').querySelectorAll('input[type=radio]').forEach((r) => r.addEventListener('change', () => { pick[r.name.slice(5)] = +r.value; localStorage.setItem('tb3d.feed.pick', JSON.stringify(pick)); renderSummary(); }));
  $('#portfolio').querySelectorAll('textarea').forEach((t) => t.addEventListener('input', () => { bec[t.dataset.g] = t.value; localStorage.setItem('tb3d.feed.because', JSON.stringify(bec)); renderSummary(); }));
  $('#portfolio').querySelectorAll('.dl').forEach((b) => (b.onclick = () => downloadPNG(b.dataset.g)));
  renderSummary();
}
function downloadPNG(gid) {
  const s = runs.find((x) => x.n === pick[gid]); if (!s) return;
  const r = F.run(F.custom(s, s.reserve)), svg = chartSVG(r, { width: 1000 });
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = 1000; c.height = img.height + 112;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#1E2430'; g.font = '700 22px sans-serif'; g.fillText(`Bayview Today demo · Run ${s.n} · ${GOALS.find((x) => x.id === gid).name}`, 20, 34);
    g.fillStyle = '#4A5263'; g.font = '16px sans-serif'; g.fillText(settingsText(s), 20, 62);
    g.fillText(`Finished views ${fmt(r.finishedViews)} · Posts in the top 3: ${r.clubsInTop3} of 12 · Biggest share ${pct(r.topShare)} (${F.byId(r.topPost).club}) · Demo data`, 20, 88);
    g.drawImage(img, 0, 102);
    const a = document.createElement('a'); a.download = `bayview-feed-run-${s.n}-goal-${gid}.png`; a.href = c.toDataURL('image/png'); a.click();
  };
  img.src = svgURL(svg);
}
function renderSummary() {
  const st = quizState.state;
  const first = QUESTIONS.filter((q) => st[q.id] && st[q.id].first === true).length;
  const lines = [
    'Who chose your feed? · hand-in (demo data)',
    `Check yourself: right first time ${first} of ${QUESTIONS.length}`,
    ...GOALS.map((g) => { const s = runs.find((x) => x.n === pick[g.id]); return `${g.name}: ${s ? `Run ${s.n} · ${settingsText(s)} · finished ${fmt(s.finished)}, top-3 posts ${s.spread}, biggest share ${pct(s.share)}` : '(not done)'}\n  Because: ${bec[g.id] || '(write your sentence)'}`; }),
  ];
  $('#summary').textContent = lines.join('\n');
}
function checkHandin() { if (GOALS.every((g) => runs.some((s) => s.met[g.id]))) unlock('handin'); }
$('#copySummary').onclick = async () => { try { await navigator.clipboard.writeText($('#summary').textContent); $('#copySummary').textContent = 'Copied ✓'; } catch { $('#copySummary').textContent = 'Select the text and copy'; } };
if (FORM_URL) { $('#formLink').href = FORM_URL; $('#formNote').textContent = 'Paste the summary into the Form, answer the last written question, and submit.'; }
else { $('#formLink').setAttribute('aria-disabled', 'true'); $('#formLink').classList.add('disabled'); $('#formNote').textContent = 'Your teacher will post the Google Form link in Classroom.'; }
renderPortfolio(); checkHandin();
if (teacher) unlock('handin');

/* ------------------------------------------------------------------ key words */
renderGlossary($('#glossary'), [
  { id: 'algorithm', term: 'Algorithm', def: 'A set of steps, followed in order, that turns an input into an output.', eg: 'the steps that rank Bayview Today\'s posts' },
  { id: 'input', term: 'Input', def: 'The data an algorithm starts with.', eg: '12 posts and their views, finishes and likes' },
  { id: 'output', term: 'Output', def: 'The result an algorithm produces.', eg: 'the order of posts; the top 3 reach the screen' },
  { id: 'procedure', term: 'Procedure', def: 'The steps in the middle of an algorithm that turn input into output.', eg: 'filter, score, sort' },
  { id: 'variable', term: 'Variable', def: 'A named place that stores a value the algorithm can use and change.', eg: 'score = 0.61' },
  { id: 'conditional', term: 'Conditional', def: 'An "if … then" step: the algorithm does something only when a condition is true.', eg: 'if a post is older than 10 days, drop it' },
  { id: 'loop', term: 'Loop', def: 'Steps that repeat, for example once for each item in a list.', eg: 'score each of the 12 posts in turn' },
  { id: 'filtering', term: 'Filtering', def: 'Removing items that don\'t meet a rule before the next step.', eg: 'the 12-day-old Yearbook post' },
  { id: 'sorting', term: 'Sorting', def: 'Putting items in order by a value. It changes the order, not the items.', eg: 'insertion sort: 30 comparisons, 19 moves' },
  { id: 'ranking', term: 'Ranking', def: 'Ordering items so the "best" by some measure come first, then showing the top.', eg: 'slots 1, 2 and 3' },
  { id: 'objective', term: 'Objective', def: 'What an algorithm is built to maximize. People choose it.', eg: 'watch to the end, most likes, newest first' },
  { id: 'signal', term: 'Signal', def: 'A clue the algorithm can measure and use in its score.', eg: 'finishing a video, tapping like' },
  { id: 'engagement', term: 'Engagement', def: 'How much people interact with content: views, finishes, likes, shares.', eg: '2,270 finished views in the week' },
  { id: 'feedback', term: 'Feedback loop', def: 'When a system\'s output is fed back in as its input, so results build on themselves.', eg: 'today\'s views become tomorrow\'s history, so Science never catches up' },
  { id: 'bubble', term: 'Filter bubble', def: 'When a feed keeps showing a person or group more of the same, so other content rarely reaches them.', eg: 'a student who only ever sees sports clips' },
  { id: 'recommender', term: 'Recommender system', def: 'An algorithm that picks and orders content for each person or group.', eg: 'a For You feed' },
  { id: 'testslot', term: 'Test slot (exploration)', def: 'A place in the feed kept for content that hasn\'t had a chance yet, so the algorithm can learn about it.', eg: 'slot 3 goes to a post with no top-3 day yet' },
]);

/* ------------------------------------------------------------------ test hooks */
window.__feed = { goStep, view, RUN, SORT, settle, setNotice: (o) => { objSel.value = o; objSel.dispatchEvent(new Event('change')); }, rules, renderEditor, evalRun, sortFinish, dayApply };
window.__ready = true;
if (Q.get('shot')) {
  const s = Q.get('shot');
  if (Q.get('obj')) { if (s === 'notice') window.__feed.setNotice(Q.get('obj')); else view.obj = Q.get('obj'); }
  goStep(s, { cut: true });
  if (s === 's3') sortFinish();
  if (s === 's5') { view.day.playing = false; view.day.d = +(Q.get('day') || 7); dayApply(); }
  if (s === 's2' && stage) { view.scan.t = 99; }
  settle();
}
