// scroller.js: text steps → scene states. Each element with [data-step] becomes active
// when its middle crosses the middle band of the screen.
export function createScroller({ steps, onStep, rootMargin = '-45% 0px -45% 0px' }) {
  let active = null;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target;
      if (el === active) continue;
      active && active.classList.remove('is-active');
      active = el; el.classList.add('is-active');
      onStep(el.dataset.step, el);
    }
  }, { rootMargin, threshold: 0 });
  steps.forEach((s) => io.observe(s));
  return { get active() { return active; }, refire() { active && onStep(active.dataset.step, active); } };
}

// Watches which regions need the 3D stage. Calls onChange(true/false).
export function watchStageRegions(regions, onChange) {
  const vis = new Set();
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? vis.add(e.target) : vis.delete(e.target);
    onChange(vis.size > 0);
  }, { threshold: 0, rootMargin: '-64px 0px 0px 0px' }); // a region hidden under the top bar counts as gone
  regions.forEach((r) => io.observe(r));
}

// Reading progress bar in the top bar.
export function progressBar(el) {
  const upd = () => {
    const h = document.documentElement.scrollHeight - innerHeight;
    el.style.width = (h > 0 ? (scrollY / h) * 100 : 0) + '%';
  };
  addEventListener('scroll', upd, { passive: true }); upd();
}
