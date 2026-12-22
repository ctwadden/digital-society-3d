// health.js: the real model behind "One step count's journey".
// A made-up Nova Scotia town (Bellwater, 1,200 demo residents). Nothing here is a real person.
// Every number on the page is computed here: step detection runs a real peak-detection
// algorithm on a simulated accelerometer signal; records, syncing, grouping and the
// dashboard decision are computed from the population, not typed in.

// ---------- seeded random numbers (same town every time) ----------
export function rng(seed = 7) {
  let a = seed >>> 0;
  const r = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.normal = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  return r;
}

// ---------- stage 1: the sensor ----------
export const SAMPLE_HZ = 50;            // accelerometer samples per second
export const MIN_GAP_S = 0.3;           // two steps can't be closer than this
export const THRESHOLD_OK = 0.6;        // m/s² above gravity: counts slow steps
export const THRESHOLD_UPDATE = 1.2;    // after the "fewer false steps" update

// Cadence (steps per second) rises with walking speed.
export const cadence = (speed) => 1.0 + 0.62 * speed;
// How hard each step shakes the device (m/s² above gravity). A phone in a pocket rides on the hip
// and feels each footfall; a wristband feels the arm swing, which shrinks a lot at slow speeds.
export function peakAmp(speed, device) {
  return device === 'phone' ? 2.4 * speed + 0.6 : 1.45 * Math.pow(speed, 1.9);
}

// A simulated accelerometer trace: one bump per step, each step a little different, plus noise.
export function makeSignal(speed, device, seconds, seed = 1) {
  const r = rng(seed);
  const n = Math.round(seconds * SAMPLE_HZ), out = new Float32Array(n);
  const f = cadence(speed), base = peakAmp(speed, device);
  let phase = 0, stepAmp = base * (1 + 0.22 * r.normal()), steps = 0;
  for (let i = 0; i < n; i++) {
    const prev = phase;
    phase += f / SAMPLE_HZ;
    if (Math.floor(phase) !== Math.floor(prev)) { stepAmp = Math.max(0.05, base * (1 + 0.22 * r.normal())); steps++; }
    const p = phase % 1;
    const bump = Math.exp(-Math.pow((p - 0.5) / 0.14, 2));     // footfall
    out[i] = stepAmp * bump - 0.25 * stepAmp * Math.sin(2 * Math.PI * p) * 0.3 + 0.12 * r.normal();
  }
  return { samples: out, trueSteps: Math.floor(phase) };
}

// The real algorithm: a step is a local peak above the threshold, at least MIN_GAP_S after the last one.
export function detectSteps(samples, threshold, hz = SAMPLE_HZ) {
  const gap = Math.round(MIN_GAP_S * hz), peaks = [];
  let last = -1e9;
  for (let i = 1; i < samples.length - 1; i++) {
    const v = samples[i];
    if (v > threshold && v >= samples[i - 1] && v > samples[i + 1] && i - last >= gap) { peaks.push(i); last = i; }
  }
  return peaks;
}

// Share of real steps the counter catches, by device and speed: measured by running the
// detector on 2 minutes of simulated walking (not a typed-in percentage).
const _ratio = new Map();
export function detectRatio(speed, device, threshold) {
  const s = Math.round(speed * 20) / 20;
  const key = `${device}|${s}|${threshold}`;
  if (_ratio.has(key)) return _ratio.get(key);
  const { samples, trueSteps } = makeSignal(s, device, 120, Math.round(s * 100) + (device === 'phone' ? 0 : 500));
  const found = detectSteps(samples, threshold).length;
  const v = Math.min(1, found / Math.max(1, trueSteps));
  _ratio.set(key, v);
  return v;
}

// ---------- the town ----------
export const TODAY = '2027-01-05';
export const HOODS = [
  { id: 'harbour', name: 'Harbourfront', n: 360 },
  { id: 'school', name: 'Schoolside', n: 300 },
  { id: 'mill', name: 'Old Mill', n: 280 },
  { id: 'hill', name: 'Lighthouse Hill', n: 260 },
];
export const AGES = ['18–29', '30–49', '50–64', '65–79', '80+'];
const AGE_MIX = { // share of residents in each age band
  harbour: [0.30, 0.34, 0.20, 0.13, 0.03],
  school: [0.16, 0.46, 0.24, 0.11, 0.03],
  mill: [0.07, 0.16, 0.22, 0.37, 0.18],
  hill: [0.14, 0.32, 0.30, 0.18, 0.06],
};
const BASE_STEPS = { harbour: 8600, school: 7600, mill: 6900, hill: 5900 }; // the hill is car-dependent
const AGE_FACTOR = [1.08, 1.04, 0.97, 0.86, 0.70];
const AGE_SPEED = [1.40, 1.35, 1.25, 1.00, 0.78];      // typical walking speed, m/s
const WRIST_SHARE = [0.22, 0.28, 0.34, 0.62, 0.78];     // older residents in Bellwater wear wristbands more

function pickBand(r, mix) { let x = r(), c = 0; for (let i = 0; i < mix.length; i++) { c += mix[i]; if (x < c) return i; } return mix.length - 1; }

export function buildTown(seed = 2027) {
  const r = rng(seed), people = [];
  let id = 0;
  for (const h of HOODS) {
    for (let k = 0; k < h.n; k++) {
      const age = pickBand(r, AGE_MIX[h.id]);
      const device = r() < WRIST_SHARE[age] ? 'wrist' : 'phone';
      const speed = Math.max(0.6, Math.min(1.7, AGE_SPEED[age] + 0.12 * r.normal()));
      const trueSteps = Math.max(800, Math.round(BASE_STEPS[h.id] * AGE_FACTOR[age] * Math.exp(0.28 * r.normal())));
      const summerSteps = Math.round(trueSteps * (1.32 + 0.1 * r.normal()));
      people.push({ id: ++id, hood: h.id, age, device, speed, trueSteps, summerSteps, deviceId: devId(r) });
    }
  }
  // Exactly one Harbourfront resident aged 80+ wears a wristband: the "group of one" in step 5.
  const hb80 = people.filter((p) => p.hood === 'harbour' && p.age === 4);
  hb80.forEach((p, i) => { p.device = i === 0 ? 'wrist' : 'phone'; });
  // Lighthouse Hill's clinic app stopped syncing in August for some residents (used only when that problem is on).
  people.filter((p) => p.hood === 'hill').forEach((p) => { p.staleIfBroken = r() < 0.46; });
  return people;
}
function devId(r) { const h = '0123456789ABCDEF'; let s = ''; for (let i = 0; i < 8; i++) s += h[Math.floor(r() * 16)]; return s.slice(0, 4) + '-' + s.slice(4); }

// ---------- the problems the student can switch on (one at a time) ----------
export const FAULTS = {
  none: { stage: 0, label: 'No problem: every stage works' },
  sensor: { stage: 2, label: 'Stage 2: an update raises the step threshold' },
  sync: { stage: 3, label: 'Stage 3: one app stops syncing' },
  small: { stage: 5, label: 'Stage 5: the dashboard shows tiny groups' },
};

// stages 1–4: what record each person's device ends up storing in the cloud
export function recordFor(p, fault) {
  const threshold = fault === 'sensor' ? THRESHOLD_UPDATE : THRESHOLD_OK;
  const stale = fault === 'sync' && p.staleIfBroken;
  const counted = Math.round((stale ? p.summerSteps : p.trueSteps) * detectRatio(p.speed, p.device, threshold));
  return { deviceId: p.deviceId, date: stale ? '2026-08-14' : TODAY, steps: counted, source: p.device === 'phone' ? 'phone (pocket)' : 'wristband', stale, threshold };
}

// stage 5: group the records. by: array of 'hood' | 'age' | 'device'. currentOnly drops records older than 7 days.
export function aggregate(people, { fault = 'none', by = ['hood'], currentOnly = false } = {}) {
  const groups = new Map();
  for (const p of people) {
    const rec = recordFor(p, fault);
    if (currentOnly && rec.stale) continue;
    const key = by.map((k) => (k === 'hood' ? p.hood : k === 'age' ? p.age : p.device)).join('|');
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, hood: p.hood, age: by.includes('age') ? p.age : null, device: by.includes('device') ? p.device : null, n: 0, sum: 0, trueSum: 0, stale: 0 }));
    g.n++; g.sum += rec.steps; g.trueSum += p.trueSteps; g.stale += rec.stale ? 1 : 0;
  }
  const list = [...groups.values()].map((g) => ({ ...g, avg: Math.round(g.sum / g.n), trueAvg: Math.round(g.trueSum / g.n) }));
  const order = (g) => HOODS.findIndex((h) => h.id === g.hood) * 100 + (g.age ?? 0) * 2 + (g.device === 'wrist' ? 1 : 0);
  return list.sort((a, b) => order(a) - order(b));
}

export const SMALL_GROUP = 5; // CIHI-style rule: results from groups of 1–4 people are hidden

// stages 6–7: the dashboard and the decision (lowest average neighbourhood gets the walking program)
export function journey(people, fault = 'none') {
  const byHood = aggregate(people, { fault, by: ['hood'] });
  const truth = aggregate(people, { fault: 'none', by: ['hood'] });
  const lowest = (arr, k) => arr.reduce((m, g) => (g[k] < m[k] ? g : m));
  const chosen = lowest(byHood, 'avg'), deserved = lowest(truth, 'trueAvg');
  const detail = aggregate(people, { fault, by: ['hood', 'age', 'device'] });
  const smallest = detail.reduce((m, g) => (g.n < m.n ? g : m));
  const showsTiny = fault === 'small';
  return {
    fault, byHood, truth, chosen: chosen.hood, deserved: deserved.hood, correct: chosen.hood === deserved.hood,
    dashboardGroups: showsTiny ? detail : byHood,
    smallestShown: showsTiny ? smallest : byHood.reduce((m, g) => (g.n < m.n ? g : m)),
    exposed: showsTiny ? detail.filter((g) => g.n < SMALL_GROUP) : [],
  };
}

export const hoodName = (id) => HOODS.find((h) => h.id === id).name;
export const fmt = (n) => Math.round(n).toLocaleString('en-CA');

// Plain "because" sentence for the simulation readout.
export function because(j) {
  const n = hoodName;
  if (j.fault === 'none') return `Every stage works, so the dashboard matches real life: ${n(j.chosen)} walks least and gets the program.`;
  if (j.fault === 'sensor') {
    const mill = j.byHood.find((g) => g.hood === 'mill'), mt = j.truth.find((g) => g.hood === 'mill');
    return `The update (stage 2) makes the counter skip small arm swings. Old Mill has many older residents with wristbands, so its average falls from ${fmt(mt.trueAvg)} to ${fmt(mill.avg)}. The program goes to ${n(j.chosen)}${j.correct ? '' : `, not ${n(j.deserved)}`}.`;
  }
  if (j.fault === 'sync') {
    const hill = j.byHood.find((g) => g.hood === 'hill');
    return `${hill.stale} Lighthouse Hill records stopped syncing in August (stage 3), so the cloud still holds their busier summer numbers. The hill's average looks like ${fmt(hill.avg)}, and the program goes to ${n(j.chosen)}${j.correct ? '' : `, not ${n(j.deserved)}`}.`;
  }
  const g = j.exposed.find((x) => x.n === 1) || j.exposed[0];
  return `The decision is still right, but the dashboard (stage 5) now shows ${j.exposed.length} groups smaller than 5. One is a single person: ${n(g.hood)}, age ${AGES[g.age]}, ${g.device === 'wrist' ? 'wristband' : 'phone'}, ${fmt(g.avg)} steps. A neighbour could work out who that is.`;
}
