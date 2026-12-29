/* ==========================================================================
   Page turning for the intro binder.
   Wide screens: sheets rotate around the spine, by dragging, the tabs, the
   buttons or the arrow keys. Narrow screens: one spread at a time, by swipe.
   ========================================================================== */

(() => {
  'use strict';

  const binder = document.querySelector('.binder');
  if (!binder) return;

  const leaves = Array.from(binder.querySelectorAll('.leaf'));
  const pages  = Array.from(binder.querySelectorAll('.page'));
  const tabs   = Array.from(binder.querySelectorAll('.binder-tabs a'));
  const turner = binder.querySelector('.turner');
  const label  = binder.querySelector('.turner-label');
  const [prev, next] = turner.querySelectorAll('button');
  const names  = ['Intro', ...pages.filter(p => p.matches('.page-back')).map(p => p.querySelector('h2').textContent)];
  const last   = leaves.length;

  const narrow = window.matchMedia('(max-width: 900px)');
  const calm   = window.matchMedia('(prefers-reduced-motion: reduce)');

  const TURN_MS = 750;
  const STAGGER_MS = 90;     // between sheets when a tab skips several

  let current = 0;                       // spread being shown, or turned to
  const angles = leaves.map(() => 0);    // 0 = right side, 180 = left side
  let frame = 0;

  function paintLeaf(i) {
    const a = angles[i];
    leaves[i].style.setProperty('--angle', a);
    leaves[i].style.setProperty('--shade', Math.sin(a * Math.PI / 180) * 0.35);
    // Right stack: first sheet on top. Left stack: last sheet on top.
    leaves[i].style.zIndex = a < 90 ? 50 - i : 50 + i;
    tabs[i].classList.toggle('is-left', a >= 90);
  }

  // Only spreads from..to are drawn, so buried photos never peek out.
  function show(from, to) {
    const lo = Math.min(from, to), hi = Math.max(from, to);
    pages.forEach((p) => {
      const n = Number(p.dataset.spread);
      const on = n >= lo && n <= hi;
      p.classList.toggle('is-shown', on);
      p.classList.toggle('is-away', !on);
      p.inert = n !== current;
    });
  }

  function announce() {
    label.textContent = `${current + 1} / ${last + 1}  ${names[current]}`;
    prev.disabled = current === 0;
    next.disabled = current === last;
    tabs.forEach((t, i) => {
      if (i + 1 === current) t.setAttribute('aria-current', 'true');
      else t.removeAttribute('aria-current');
    });
  }

  function settle() {
    cancelAnimationFrame(frame);
    angles.forEach((_, i) => { angles[i] = i < current ? 180 : 0; paintLeaf(i); });
    show(current, current);
  }

  function turnTo(n) {
    const target = Math.max(0, Math.min(last, n));
    // Sheets still in the air from an interrupted turn stay visible too.
    let lo = Math.min(current, target), hi = Math.max(current, target);
    angles.forEach((a, i) => { if (a > 0 && a < 180) { lo = Math.min(lo, i); hi = Math.max(hi, i + 1); } });
    current = target;
    announce();
    if (narrow.matches || calm.matches) { settle(); return; }

    cancelAnimationFrame(frame);
    show(lo, hi);
    const moving = angles
      .map((from, i) => ({ i, from, to: i < current ? 180 : 0 }))
      .filter(m => m.from !== m.to);
    if (moving.length && moving[0].to === 0) moving.reverse();
    const began = performance.now();
    const step = (now) => {
      let busy = false;
      moving.forEach((m, k) => {
        const p = Math.max(0, Math.min(1, (now - began - k * STAGGER_MS) / TURN_MS));
        const eased = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        angles[m.i] = m.from + (m.to - m.from) * eased;
        paintLeaf(m.i);
        if (p < 1) busy = true;
      });
      if (busy) frame = requestAnimationFrame(step);
      else settle();
    };
    frame = requestAnimationFrame(step);
  }

  /* ------------------------------ dragging ------------------------------- */

  let drag = null;

  binder.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || !e.target.closest('.page')) return;
    const box = binder.getBoundingClientRect();
    const spine = box.left + box.width / 2;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, forward: e.clientX > spine,
             reach: Math.max(Math.abs(e.clientX - spine), box.width * .2), on: false, dx: 0 };
  });

  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.dx = e.clientX - drag.x;
    if (!drag.on) {
      if (Math.abs(drag.dx) < 8 || Math.abs(drag.dx) < Math.abs(e.clientY - drag.y)) return;
      if (narrow.matches) drag.forward = drag.dx < 0;
      drag.leaf = drag.forward ? current : current - 1;
      if (drag.leaf < 0 || drag.leaf >= last) { drag = null; return; }
      drag.on = true;
      settle();
      binder.classList.add('is-dragging');
      show(drag.leaf, drag.leaf + 1);
      if (narrow.matches) show(current, current);
    }
    if (narrow.matches) return;
    // The grabbed point follows the pointer across the spine.
    const c = drag.forward ? 1 + drag.dx / drag.reach : -1 + drag.dx / drag.reach;
    angles[drag.leaf] = Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
    paintLeaf(drag.leaf);
  });

  function drop(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.on) return;
    binder.classList.remove('is-dragging');
    // A drag that ends on a link must not also open it.
    const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    binder.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => binder.removeEventListener('click', swallow, true), 60);

    const far = d.forward ? d.dx < -50 : d.dx > 50;
    turnTo(far && e.type === 'pointerup' ? current + (d.forward ? 1 : -1) : current);
  }
  window.addEventListener('pointerup', drop);
  window.addEventListener('pointercancel', drop);
  binder.addEventListener('dragstart', (e) => e.preventDefault());

  /* ------------------------- tabs, buttons, keys ------------------------- */

  tabs.forEach((t, i) => t.addEventListener('click', (e) => { e.preventDefault(); turnTo(i + 1); }));

  turner.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    turnTo(current + Number(b.dataset.turn));
    // Stacked pages are tall; bring the new spread's start into view.
    if (narrow.matches) binder.scrollIntoView({ block: 'start' });
  });

  binder.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); turnTo(current + 1); }
    if (e.key === 'ArrowLeft')  { e.preventDefault(); turnTo(current - 1); }
  });

  narrow.addEventListener('change', settle);

  binder.classList.add('can-turn');
  turner.hidden = false;
  settle();
  announce();
  label.textContent = narrow.matches ? 'Swipe to turn the page' : 'Drag a page to turn it';
})();
