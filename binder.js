/* ==========================================================================
   Page turning for the intro binder.
   Spread 0 is the closed cover, spread 1 the intro, then one per project.
   Wide screens: sheets bend and turn around the rings, by dragging, the tabs,
   the buttons or the arrow keys. Narrow screens: one spread at a time.
   ========================================================================== */

(() => {
  'use strict';

  const binder = document.querySelector('.binder');
  if (!binder) return;

  const leaves = Array.from(binder.querySelectorAll('.leaf'));     // leaf 0 is the cover
  const pages  = Array.from(binder.querySelectorAll('.page'));
  const tabs   = Array.from(binder.querySelectorAll('.binder-tabs a'));
  const turner = binder.querySelector('.turner');
  const label  = binder.querySelector('.turner-label');
  const [prev, next] = turner.querySelectorAll('button');
  const names  = ['Cover', 'Intro', ...tabs.map((_, i) =>
    binder.querySelector(`.page-back[data-spread="${i + 2}"] h2`).textContent)];
  const last   = leaves.length;

  const narrow = window.matchMedia('(max-width: 900px)');
  const calm   = window.matchMedia('(prefers-reduced-motion: reduce)');

  const TURN_MS = 1050;
  const COVER_MS = 1250;
  const STAGGER_MS = 130;    // between sheets when a tab skips several
  const STRIPS = 18;         // slices a sheet is bent into
  const LEAD = 0.34;         // how far the outer edge runs ahead of the spine
  const SPILL = 90;          // room for photos that stick out of a page

  let current = 0;                      // spread being shown, or turned to
  const prog = leaves.map(() => 0);     // 0 = right side, 1 = left side
  let frame = 0;

  const cast = document.createElement('span');
  cast.className = 'cast';
  cast.setAttribute('aria-hidden', 'true');
  binder.append(cast);

  /* ------------------------------ the curl ------------------------------- */

  // Angle in radians of the paper at s (0 spine, 1 outer edge), p of the way
  // through a turn. A hand lifts the outer edge first; the spine follows.
  function angleAt(s, p, lead) {
    const u = Math.max(0, Math.min(1, (p - lead * (1 - s)) / (1 - lead)));
    return Math.PI * (0.5 - 0.5 * Math.cos(Math.PI * u));
  }

  // Sideways distance from the spine of point s, as a share of the page width.
  function reachAt(s, p) {
    let x = 0;
    for (let k = 0; k < STRIPS; k++) {
      const part = Math.max(0, Math.min(1, s * STRIPS - k));
      x += part * Math.cos(angleAt((k + .5) / STRIPS, p, LEAD)) / STRIPS;
    }
    return x;
  }

  const movers = [];
  function mover(i) {
    if (movers[i]) return movers[i];
    const el = document.createElement('div');
    el.className = 'mover';
    el.hidden = true;
    el.inert = true;
    el.setAttribute('aria-hidden', 'true');
    const sides = Array.from(leaves[i].querySelectorAll('.page'));
    const strips = [];
    let parent = el;
    for (let k = 0, n = i ? STRIPS : 1; k < n; k++) {      // the cover is stiff
      const strip = document.createElement('div');
      strip.className = 'strip';
      const faces = sides.map((page, back) => {
        const face = document.createElement('div');
        face.className = back ? 'face face-back' : 'face';
        const copy = page.cloneNode(true);
        copy.removeAttribute('data-spread');
        copy.classList.remove('is-shown');
        copy.querySelectorAll('img').forEach((img) => { img.loading = 'eager'; img.decoding = 'sync'; });
        face.append(copy);
        strip.append(face);
        return face;
      });
      parent.append(strip);
      parent = strip;
      strips.push({ strip, faces });
    }
    binder.append(el);
    return (movers[i] = { el, strips });
  }

  function measure(i) {
    const { el, strips } = mover(i);
    const w = leaves[i].offsetWidth, h = leaves[i].offsetHeight;
    const sw = w / strips.length;
    el.style.top = el.style.bottom = `${leaves[i].offsetTop}px`;
    strips.forEach(({ strip, faces }, k) => {
      if (k) strip.style.left = `${sw}px`;
      strip.style.width = `${sw}px`;
      const fw = sw + (k === strips.length - 1 ? SPILL : 2);
      faces.forEach((face, back) => {
        face.style.width = `${fw}px`;
        face.style.top = `${-SPILL}px`;
        face.style.height = `${h + 2 * SPILL}px`;
        Object.assign(face.firstChild.style, {
          width: `${w}px`, height: `${h}px`, top: `${SPILL}px`,
          left: `${back ? fw - w + k * sw : -k * sw}px`,
        });
      });
    });
  }

  function pose(i) {
    const { el, strips } = movers[i];
    const p = prog[i], n = strips.length;
    let before = 0;
    strips.forEach(({ strip, faces }, k) => {
      const a = angleAt((k + .5) / n, p, i ? LEAD : 0);
      strip.style.transform = `rotateY(${-(a - before) * 180 / Math.PI}deg)`;
      before = a;
      const light = Math.sin(a);
      faces[0].style.filter = `brightness(${1 - .2 * light})`;
      faces[1].style.filter = `brightness(${1 - .13 * light})`;
    });
    // Right stack: first sheet on top. Left stack: last sheet on top.
    el.style.zIndex = p < .5 ? 100 - i : 100 + i;
  }

  function paint(lo, hi) {
    let edge = 0, dark = 0;
    for (let i = lo; i < hi; i++) {
      pose(i);
      const lift = Math.sin(Math.PI * prog[i]);
      if (lift > dark) { dark = lift; edge = i ? reachAt(1, prog[i]) : Math.max(0, Math.cos(angleAt(1, prog[0], 0))); }
      if (i) tabs[i - 1].classList.toggle('is-left', prog[i] >= .5);
    }
    // Soft shadow the lifted sheet drops on the page under it.
    cast.style.width = `${Math.min(1, Math.abs(edge) + .1) * leaves[1].offsetWidth}px`;
    cast.style.transform = edge < 0 ? 'scaleX(-1)' : 'none';
    cast.style.opacity = edge ? dark * .55 : 0;
    binder.style.setProperty('--open', angleAt(1, prog[0], 0) / Math.PI);
  }

  /* ------------------------------- states -------------------------------- */

  // Leaves lo..hi-1 are in the air. Under them lie the left page of spread lo
  // and the right page of spread hi; at rest lo and hi are the same.
  function show(lo, hi) {
    leaves.forEach((leaf, i) => {
      const turned = i < lo;
      leaf.classList.toggle('is-turned', turned);
      leaf.style.zIndex = turned ? 10 + i : 50 - i;
      const up = i >= lo && i < hi;
      if (up) { mover(i); measure(i); }
      if (movers[i]) movers[i].el.hidden = !up;
      if (!up && i) tabs[i - 1].classList.toggle('is-left', turned);
    });
    pages.forEach((p) => {
      const n = Number(p.dataset.spread);
      p.classList.toggle('is-shown', p.matches('.page-back') ? n === lo : n === hi);
      p.inert = n !== current;
    });
    binder.classList.toggle('is-closed', hi === 0);
    binder.classList.toggle('is-opening', lo === 0 && hi > 0);
    paint(lo, hi);
  }

  function announce() {
    label.textContent = current ? `${current} / ${last}  ${names[current]}` : `${narrow.matches ? 'Tap' : 'Click'} the cover to open it`;
    prev.disabled = current === 0;
    next.disabled = current === last;
    prev.setAttribute('aria-label', current === 1 ? 'Close the book' : 'Previous page');
    next.setAttribute('aria-label', current === 0 ? 'Open the book' : 'Next page');
    tabs.forEach((t, i) => {
      if (i + 2 === current) t.setAttribute('aria-current', 'true');
      else t.removeAttribute('aria-current');
    });
  }

  function settle() {
    cancelAnimationFrame(frame);
    prog.forEach((_, i) => { prog[i] = i < current ? 1 : 0; });
    show(current, current);
  }

  function turnTo(n) {
    const target = Math.max(0, Math.min(last, n));
    const from = current;
    // Sheets still in the air from an interrupted turn stay in the air.
    let lo = Math.min(current, target), hi = Math.max(current, target);
    prog.forEach((p, i) => { if (p > 0 && p < 1) { lo = Math.min(lo, i); hi = Math.max(hi, i + 1); } });
    current = target;
    announce();
    if (narrow.matches || calm.matches) {
      settle();
      if (!calm.matches && target !== from) swing(target > from);
      return;
    }

    cancelAnimationFrame(frame);
    show(lo, hi);
    const moving = prog
      .map((p, i) => ({ i, from: p, to: i < current ? 1 : 0 }))
      .filter((m) => m.from !== m.to);
    if (moving.length && moving[0].to === 0) moving.reverse();
    moving.forEach((m) => {
      m.held = m.from > 0 && m.from < 1;       // let go mid-turn: no slow start
      m.ms = (m.i ? TURN_MS : COVER_MS) * (m.held ? Math.max(.4, Math.abs(m.to - m.from)) : 1);
    });
    const began = performance.now();
    const step = (now) => {
      let busy = false;
      moving.forEach((m, k) => {
        const t = Math.max(0, Math.min(1, (now - began - k * STAGGER_MS) / m.ms));
        const eased = m.held ? 1 - (1 - t) ** 2.4 : .5 - .5 * Math.cos(Math.PI * (1 - (1 - t) ** 1.35));
        prog[m.i] = m.from + (m.to - m.from) * eased;
        if (t < 1) busy = true;
      });
      if (busy) { paint(lo, hi); frame = requestAnimationFrame(step); }
      else settle();
    };
    frame = requestAnimationFrame(step);
  }

  // Phones: the new page swings in from its spine edge.
  function swing(forward) {
    pages.filter((p) => p.classList.contains('is-shown')).forEach((p) => {
      p.style.transformOrigin = forward ? '100% 50%' : '0 50%';
      p.animate([
        { transform: `perspective(1400px) rotateY(${forward ? 55 : -55}deg)`, opacity: 0 },
        { transform: 'perspective(1400px) rotateY(0deg)', opacity: 1 },
      ], { duration: 460, easing: 'cubic-bezier(.2,.7,.2,1)' });
    });
  }

  /* ------------------------------ dragging ------------------------------- */

  let drag = null;

  binder.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || !e.target.closest('.page')) return;
    const box = binder.getBoundingClientRect();
    const spine = box.left + box.width / 2;
    const width = box.width / 2;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, width, forward: e.clientX > spine,
             s: Math.max(.35, Math.min(1, Math.abs(e.clientX - spine) / width)), on: false, dx: 0 };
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
      if (!narrow.matches) show(drag.leaf, drag.leaf + 1);
    }
    if (narrow.matches) return;
    const { leaf, s, forward, dx, width } = drag;
    if (leaf === 0) {
      // The book slides as its cover opens, so track distance, not position.
      const part = Math.abs(dx) / (width * 1.2) * (forward === dx < 0 ? 1 : 0);
      prog[0] = forward ? Math.min(1, part) : Math.max(0, 1 - part);
    } else {
      // Find the turn that puts the grabbed point under the pointer.
      const goal = (forward ? s : -s) + dx / width;
      let lo = 0, hi = 1;
      for (let k = 0; k < 14; k++) { const mid = (lo + hi) / 2; if (reachAt(s, mid) > goal) lo = mid; else hi = mid; }
      prog[leaf] = (lo + hi) / 2;
    }
    paint(leaf, leaf + 1);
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

  /* ---------------------- cover, tabs, buttons, keys --------------------- */

  binder.querySelector('.leaf > .cover').addEventListener('click', () => turnTo(1));

  // A click beside the book closes it. The press has to start outside too, so a
  // page dragged past the edge doesn't count, and the game and links are left
  // alone. On phones closing shortens the page, so only the intro area counts.
  let pressedOutside = false;
  window.addEventListener('pointerdown', (e) => { pressedOutside = !binder.contains(e.target); }, true);
  document.addEventListener('click', (e) => {
    if (!current || !pressedOutside || binder.contains(e.target)) return;
    if (e.target.closest('a, button, input, label, summary, canvas, .game-frame')) return;
    if (narrow.matches && !e.target.closest('.hero')) return;
    if (!window.getSelection().isCollapsed) return;
    const box = binder.getBoundingClientRect();
    if (box.bottom > 0 && box.top < window.innerHeight) turnTo(0);
  });

  tabs.forEach((t, i) => t.addEventListener('click', (e) => { e.preventDefault(); turnTo(i + 2); }));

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

  narrow.addEventListener('change', () => { settle(); announce(); });

  binder.classList.add('can-turn');
  turner.hidden = false;
  settle();
  announce();

  // Prepare the sheets while nothing is happening, so the first turn is smooth.
  if (!narrow.matches && !calm.matches) {
    (window.requestIdleCallback || setTimeout)(() => leaves.forEach((_, i) => mover(i)));
  }
})();
