// director.js: named camera shots and eased moves (0.8–1.4 s, easeInOutCubic).
// A "shot" is a plain object of numbers; the chapter supplies apply(state) to turn
// numbers into camera/object positions. Angles listed in `angular` take the short way round.
import { easeInOutCubic } from './stage.js';

export function createDirector(stage, { initial, apply, angular = [] }) {
  const state = { ...initial };
  let from = null, to = null, t0 = 0, dur = 1, onDone = null;
  let current = null;
  const shots = {};

  function wrap(a) { return ((a + 180) % 360 + 360) % 360 - 180; }

  stage.onFrame(() => {
    if (!to) return;
    const k = Math.min(1, (performance.now() - t0) / (dur * 1000));
    const e = easeInOutCubic(k);
    for (const key of Object.keys(to)) {
      if (typeof to[key] !== 'number') continue;
      const a = from[key] ?? to[key];
      let d = to[key] - a;
      if (angular.includes(key)) d = wrap(d);
      state[key] = a + d * e;
    }
    apply(state, k);
    if (k >= 1) { to = null; const f = onDone; onDone = null; f && f(); }
  });

  // User grabbing the scene stops a move in progress (they are in control now).
  stage.renderer.domElement.addEventListener('pointerdown', () => { if (to) { to = null; onDone = null; } });

  function go(nameOrShot, opts = {}) {
    const shot = typeof nameOrShot === 'string' ? shots[nameOrShot] : nameOrShot;
    if (!shot) return;
    if (typeof nameOrShot === 'string') current = nameOrShot;
    const target = { ...state, ...shot };
    // Bring the orbit camera home as part of the move.
    from = { ...state };
    if (stage.reduced.value || opts.cut) {
      Object.assign(state, target); to = null; apply(state, 1); opts.done && opts.done(); return;
    }
    to = target; t0 = performance.now();
    const dist = Object.keys(shot).reduce((m, k) => Math.max(m, Math.abs((angular.includes(k) ? wrap(shot[k] - (from[k] ?? 0)) : shot[k] - (from[k] ?? 0)))), 0);
    dur = opts.duration ?? Math.min(1.4, Math.max(0.8, 0.8 + dist / 120));
    onDone = opts.done || null;
  }

  return {
    state, shots,
    define(name, shot) { shots[name] = shot; },
    go,
    get current() { return current; },
    reset() { if (current) go(current); },
    moving: () => !!to,
  };
}
