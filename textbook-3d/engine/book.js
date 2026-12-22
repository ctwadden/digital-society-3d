// book.js: chapter chrome shared by every chapter: progress bar, chapter list drawer,
// motion toggle, teacher mode (?teacher=1: answers shown, every gate open, jump menu)
// and gated sections (a section stays locked until the step before it is done).
import { progressBar } from './scroller.js';

export const teacher = new URLSearchParams(location.search).get('teacher') === '1';

export function initBook({ chapters = [], onMotionChange } = {}) {
  const html = document.documentElement;
  if (teacher) html.classList.add('teacher');
  const bar = document.querySelector('.bar');
  progressBar(bar.querySelector('.progress i'));

  // chapter drawer
  const drawer = document.querySelector('.drawer');
  const scrim = document.querySelector('.scrim');
  const open = (on) => { drawer.classList.toggle('open', on); scrim.classList.toggle('show', on); drawer.setAttribute('aria-hidden', String(!on)); if (on) drawer.querySelector('button, a').focus(); };
  document.querySelector('[data-open-chapters]').addEventListener('click', () => open(true));
  drawer.querySelector('.close').addEventListener('click', () => open(false));
  scrim.addEventListener('click', () => open(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
  const list = drawer.querySelector('ol');
  list.innerHTML = chapters.map((c) => c.href
    ? `<li><a href="${c.href}">${c.title}</a>${c.current ? ' <b>(you are here)</b>' : ''}</li>`
    : `<li>${c.title} <span class="soon">· planned</span></li>`).join('');
  if (teacher) {
    const jump = document.createElement('div');
    jump.innerHTML = '<h2 style="margin-top:24px">Teacher: jump to</h2>' +
      [...document.querySelectorAll('[data-jump]')].map((el) => `<a class="btn ghost" style="margin:4px 4px 0 0;font-size:15px;padding:6px 12px" href="#${el.id}">${el.dataset.jump}</a>`).join('');
    drawer.appendChild(jump);
    jump.addEventListener('click', () => open(false));
  }

  // motion toggle
  const mbtn = document.querySelector('[data-motion]');
  const paint = () => { mbtn.textContent = 'Motion: ' + (html.classList.contains('reduce-motion') ? 'off' : 'on'); mbtn.setAttribute('aria-pressed', String(!html.classList.contains('reduce-motion'))); };
  new MutationObserver(paint).observe(html, { attributes: true, attributeFilter: ['class'] }); // stage.js may set reduce-motion after this runs
  mbtn.addEventListener('click', () => {
    const off = !html.classList.contains('reduce-motion');
    html.classList.toggle('reduce-motion', off);
    localStorage.setItem('tb3d.motion', off ? 'off' : 'on');
    paint(); onMotionChange && onMotionChange(off);
  });
  paint();
}

// Gate: <section class="gate locked" data-gate="quiz">…<div class="gated">…</div><div class="lock-msg"><span>…</span></div></section>
export function unlock(name) {
  const g = document.querySelector(`[data-gate="${name}"]`);
  if (g) g.classList.remove('locked');
}
export function initGates() {
  if (teacher) document.querySelectorAll('.gate').forEach((g) => g.classList.remove('locked'));
}
