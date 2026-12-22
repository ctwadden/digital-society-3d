// The model behind "Who chose your feed?" (3.2 Algorithms). Plain ES module, no dependencies.
// A made-up school media app (Bayview Regional's "Bayview Today") ranks 12 club posts for 240 demo
// students. Everything is computed here: the score, a real insertion sort, and the feedback rounds.
// Demo data only: no real school, students or platform.

export const SEED = 20270180; // a typical run: its results sit at the medians of 200 seeds (tools/test-feed.mjs)
export function rng(seed = SEED) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// 12 posts. `appeal` = the chance a viewer who sees it watches to the end (hidden from the algorithm:
// it only ever sees what happened after it showed a post). `likeRate` = chance a finisher taps like.
// Twins: Robotics and Science demo have IDENTICAL appeal; only their starting history differs.
export const POSTS = [
  { id: 'P01', club: 'Basketball', title: 'Buzzer-beater', appeal: 0.62, likeRate: 0.30, ageH: 30, views: 120, finishes: 74, likes: 22, isNew: false },
  { id: 'P02', club: 'Jazz band', title: 'Winter concert clip', appeal: 0.55, likeRate: 0.35, ageH: 52, views: 90, finishes: 50, likes: 18, isNew: false },
  { id: 'P03', club: 'Robotics', title: 'Robot arm demo', appeal: 0.50, likeRate: 0.25, ageH: 20, views: 60, finishes: 36, likes: 9, isNew: false },
  { id: 'P04', club: 'Science', title: 'Liquid nitrogen demo', appeal: 0.50, likeRate: 0.25, ageH: 22, views: 30, finishes: 14, likes: 3, isNew: false },
  { id: 'P05', club: 'Drama', title: 'Rehearsal blooper', appeal: 0.58, likeRate: 0.40, ageH: 70, views: 80, finishes: 45, likes: 20, isNew: false },
  { id: 'P06', club: 'Art', title: 'Mural timelapse', appeal: 0.47, likeRate: 0.30, ageH: 40, views: 40, finishes: 18, likes: 6, isNew: false },
  { id: 'P07', club: 'Mi\'kmaw language club', title: 'Word of the week', appeal: 0.52, likeRate: 0.28, ageH: 6, views: 4, finishes: 2, likes: 1, isNew: true },
  { id: 'P08', club: 'Environment', title: 'Beach clean-up', appeal: 0.45, likeRate: 0.22, ageH: 48, views: 35, finishes: 15, likes: 4, isNew: false },
  { id: 'P09', club: 'Soccer', title: 'Goal of the month', appeal: 0.57, likeRate: 0.27, ageH: 90, views: 110, finishes: 60, likes: 15, isNew: false },
  { id: 'P10', club: 'Debate', title: '60-second rebuttal', appeal: 0.40, likeRate: 0.20, ageH: 26, views: 25, finishes: 9, likes: 2, isNew: false },
  { id: 'P11', club: 'Student council', title: 'Prom vote reminder', appeal: 0.35, likeRate: 0.10, ageH: 10, views: 30, finishes: 10, likes: 1, isNew: false },
  { id: 'P12', club: 'Cooking', title: '3-ingredient snack', appeal: 0.54, likeRate: 0.33, ageH: 4, views: 3, finishes: 2, likes: 1, isNew: true },
];
export const TWINS = ['P03', 'P04'];
export const VIEWERS = 240;          // demo students opening the app each day
export const SLOT_ATTENTION = [1.0, 0.6, 0.35]; // chance a viewer looks at slot 1, 2, 3
export const BELOW_FOLD = 0.04;      // chance they scroll down to any lower post
export const MAX_AGE_H = 10 * 24;    // the filter: posts older than 10 days are dropped

// Objectives the feed can be told to maximise. Each is a set of weights on three signals, all 0..1.
export const OBJECTIVES = {
  completion: { name: 'Watch to the end', w: { completion: 1, likes: 0, fresh: 0 }, reserve: false },
  likes: { name: 'Most likes', w: { completion: 0, likes: 1, fresh: 0 }, reserve: false },
  newest: { name: 'Newest first', w: { completion: 0, likes: 0, fresh: 1 }, reserve: false },
  discovery: { name: 'Watch to the end + a test slot (each post gets a turn)', w: { completion: 1, likes: 0, fresh: 0 }, reserve: true },
};

// --- signals (what the algorithm can actually see) ---
export const completionRate = (p) => (p.finishes + 1) / (p.views + 2); // smoothed, so 0 views isn't 0/0
export const likeShare = (p) => (p.likes + 1) / (p.views + 2);
export const freshness = (p) => Math.max(0, 1 - p.ageH / MAX_AGE_H);
export const untested = (p) => !p.topDays; // never had a day in the top 3 yet this week
export function score(p, w) {
  const v = { completion: completionRate(p), likes: likeShare(p) / 0.2, fresh: freshness(p) }; // likes scaled to a 0..1-ish range
  return w.completion * v.completion + w.likes * Math.min(1, v.likes) + w.fresh * v.fresh;
}

// --- the procedure: filter (conditional), score (variables), sort (loop) ---
export function filterFresh(posts) { return posts.filter((p) => p.ageH <= MAX_AGE_H); }

// Insertion sort, descending by score, ties broken by ID. Returns the order and every step, so the
// 3D scene can replay the real comparisons and moves.
export function insertionSort(items, key) {
  const a = items.slice(), steps = []; let comparisons = 0, moves = 0;
  const before = (x, y) => key(x) > key(y) || (key(x) === key(y) && x.id < y.id);
  for (let i = 1; i < a.length; i++) {
    const cur = a[i]; let j = i - 1;
    while (j >= 0) {
      comparisons++; steps.push({ type: 'compare', i: j, j: j + 1, ids: [a[j].id, cur.id] });
      if (before(cur, a[j])) { a[j + 1] = a[j]; moves++; steps.push({ type: 'shift', from: j, to: j + 1, id: a[j].id }); j--; } else break;
    }
    a[j + 1] = cur; steps.push({ type: 'place', at: j + 1, id: cur.id });
  }
  return { order: a, steps, comparisons, moves };
}

export function rank(posts, objective) {
  const o = typeof objective === 'string' ? OBJECTIVES[objective] : objective;
  const kept = filterFresh(posts);
  const { order } = insertionSort(kept, (p) => score(p, o.w));
  if (o.reserve) { // test slot: slot 3 goes to the best-scoring post that hasn't had a turn in the top 3 this week
    const top = order.slice(0, 2), fresh = order.find((p) => untested(p) && !top.includes(p));
    if (fresh && !order.slice(0, 3).includes(fresh)) { const rest = order.filter((p) => p !== fresh); return [...rest.slice(0, 2), fresh, ...rest.slice(2)]; }
  }
  return order;
}

// --- one day: the feed is shown, students react, the history (the algorithm's input) updates ---
function day(posts, objective, r) {
  const order = rank(posts, objective);
  const byId = Object.fromEntries(posts.map((p) => [p.id, p]));
  const shown = {}; posts.forEach((p) => { shown[p.id] = { views: 0, finishes: 0, likes: 0 }; });
  for (let v = 0; v < VIEWERS; v++) {
    order.forEach((p, slot) => {
      const look = slot < 3 ? SLOT_ATTENTION[slot] : BELOW_FOLD;
      if (r() >= look) return;
      const s = shown[p.id]; s.views++;
      if (r() < p.appeal) { s.finishes++; if (r() < p.likeRate) s.likes++; }
    });
  }
  // feed the results back in: tomorrow's input is today's output
  const top3 = order.slice(0, 3).map((p) => p.id);
  const next = posts.map((p) => { const s = shown[p.id]; return { ...p, views: p.views + s.views, finishes: p.finishes + s.finishes, likes: p.likes + s.likes, ageH: p.ageH + 24, topDays: (p.topDays || 0) + (top3.includes(p.id) ? 1 : 0) }; });
  return { order: order.map((p) => p.id), shown, next, byId };
}

// Run `days` days. Returns per-day top-3 and totals, plus the measures the chapter reports.
export function run(objective = 'completion', { days = 7, seed = SEED, posts = POSTS } = {}) {
  const r = rng(seed); let cur = posts.map((p) => ({ ...p }));
  const log = [], dayViews = {}, totalFinish = {}; posts.forEach((p) => { dayViews[p.id] = 0; totalFinish[p.id] = 0; });
  const everTop3 = new Set();
  for (let d = 1; d <= days; d++) {
    const res = day(cur, objective, r);
    res.order.slice(0, 3).forEach((id) => everTop3.add(id));
    for (const [id, s] of Object.entries(res.shown)) { dayViews[id] += s.views; totalFinish[id] += s.finishes; }
    log.push({ day: d, top3: res.order.slice(0, 3), order: res.order, shown: res.shown });
    cur = res.next;
  }
  const totalViews = Object.values(dayViews).reduce((a, b) => a + b, 0);
  const finishedViews = Object.values(totalFinish).reduce((a, b) => a + b, 0);
  const [topId, topV] = Object.entries(dayViews).sort((a, b) => b[1] - a[1])[0];
  const clubsSeen = everTop3.size;
  return {
    objective, days, log, final: cur, views: dayViews, finishes: totalFinish, totalViews, finishedViews,
    topPost: topId, topShare: topV / totalViews, clubsInTop3: clubsSeen,
    twins: TWINS.map((id) => ({ id, views: dayViews[id], startViews: posts.find((p) => p.id === id).views })),
  };
}

export const byId = (id) => POSTS.find((p) => p.id === id);
export const fmtPct = (x) => `${Math.round(x * 100)}%`;
export const fmt = (n) => n.toLocaleString('en-CA');

// --- for the chapter's teaching steps and the "Your turn" task (added 22 Dec 2026; the week's run is unchanged) ---

// Step 2 only: an old post that the 10-day filter (the conditional) drops. It is never part of the week.
export const OLD_POST = { id: 'P13', club: 'Yearbook', title: 'Fall fair recap', appeal: 0.5, likeRate: 0.3, ageH: 12 * 24, views: 150, finishes: 80, likes: 25, isNew: false };

// The feed-rules editor: three weights in steps of 0.25 and a test-slot switch (248 settings; all-zero is not allowed).
export const WEIGHT_STEPS = [0, 0.25, 0.5, 0.75, 1];
export const custom = (w, reserve = false) => ({ name: 'Your rules', w: { completion: w.completion, likes: w.likes, fresh: w.fresh }, reserve: !!reserve });
export function allSettings() {
  const out = [];
  for (const c of WEIGHT_STEPS) for (const l of WEIGHT_STEPS) for (const f of WEIGHT_STEPS) for (const r of [false, true]) {
    if (c + l + f === 0) continue;
    out.push({ completion: c, likes: l, fresh: f, reserve: r });
  }
  return out;
}

// The three goals. BASE = finished views under "Watch to the end", the most any setting reaches (checked in tools/test-feed.mjs).
export const BASE_FINISHED = run('completion').finishedViews;
export const GOALS = {
  A: { name: 'Goal A · Give everyone a turn', test: (r) => r.clubsInTop3 >= 10 && r.finishedViews >= 0.97 * BASE_FINISHED },
  B: { name: 'Goal B · No runaway winner', test: (r) => r.topShare <= 0.40 },
  C: { name: 'Goal C · Engagement only', test: (r) => r.finishedViews >= BASE_FINISHED },
};
