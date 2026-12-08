/* Interaction layer: purely presentational effects on top of script.js.
   Everything here is skipped under prefers-reduced-motion; pointer-only
   effects are skipped on touch screens. Removing this file leaves the
   site fully working. */
(() => {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) return;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ================= Scroll progress line ================= */
  const progress = document.createElement('div');
  progress.className = 'scroll-progress';
  progress.setAttribute('aria-hidden', 'true');
  document.body.appendChild(progress);
  function updateProgress() {
    const max = document.documentElement.scrollHeight - innerHeight;
    progress.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`;
  }
  addEventListener('scroll', updateProgress, { passive: true });
  addEventListener('resize', updateProgress);
  updateProgress();

  /* ================= Skills ticker (scroll-velocity driven) ================= */
  (function ticker() {
    const track = document.getElementById('tickerTrack');
    if (!track) return;
    track.innerHTML += track.innerHTML; // two copies for a seamless loop
    let x = 0, dir = -1, boost = 0, lastY = window.scrollY, visible = true, last = performance.now();
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; }).observe(track);
    addEventListener('scroll', () => {
      const dy = window.scrollY - lastY;
      lastY = window.scrollY;
      if (dy) dir = dy > 0 ? -1 : 1;
      boost = clamp(boost + Math.abs(dy) * 0.6, 0, 900);
    }, { passive: true });
    function frame(now) {
      const dt = Math.min(64, now - last) / 1000;
      last = now;
      if (visible) {
        const half = track.scrollWidth / 2;
        x += dir * (55 + boost) * dt;
        if (x <= -half) x += half;
        if (x > 0) x -= half;
        track.style.transform = `translate3d(${x}px,0,0)`;
      }
      boost *= 0.92;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  })();

  /* ================= Decode (scramble) text ================= */
  const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+/<>';
  function decode(el, duration = 700) {
    if (el._decoding) return;
    const final = el.dataset.text || el.textContent;
    el.dataset.text = final;
    if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', final);
    el._decoding = true;
    const start = performance.now();
    (function step(now) {
      const p = clamp((now - start) / duration, 0, 1);
      const settled = Math.floor(p * final.length);
      let out = '';
      for (let i = 0; i < final.length; i++) {
        const ch = final[i];
        out += i < settled || ch === ' ' ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      el.textContent = out;
      if (p < 1) requestAnimationFrame(step);
      else { el.textContent = final; el._decoding = false; }
    })(start);
  }
  // Section titles decode once as they scroll into view.
  const titleIO = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      decode(en.target, 900);
      titleIO.unobserve(en.target);
    });
  }, { threshold: 0.6 });
  document.querySelectorAll('.section-title').forEach((t) => titleIO.observe(t));
  // Nav links decode on hover / focus.
  document.querySelectorAll('.nav-links a, .bar-links a').forEach((a) => {
    const run = () => decode(a, 420);
    a.addEventListener('mouseenter', run);
    a.addEventListener('focus', run);
  });

  /* ================= Hero name reacts to the pointer =================
     Letters near the cursor narrow (variable-font width axis) and pick up
     the accent. Narrowing only, so the fitted name can never overflow. */
  (function liveName() {
    const inner = document.querySelector('#wordmark .rise > span');
    if (!inner || !finePointer) return;
    const text = inner.textContent;
    inner.setAttribute('aria-hidden', 'true');
    inner.parentElement.parentElement.setAttribute('aria-label', text);
    inner.textContent = '';
    const chars = [...text].map((c) => {
      const s = document.createElement('span');
      s.className = 'wm-char';
      s.textContent = c === ' ' ? ' ' : c;
      inner.appendChild(s);
      return s;
    });
    let mx = -9999, my = -9999, raf = 0;
    function paint() {
      raf = 0;
      chars.forEach((s) => {
        const r = s.getBoundingClientRect();
        const d = Math.hypot(mx - (r.left + r.width / 2), my - (r.top + r.height / 2));
        const t = clamp(1 - d / 260, 0, 1);
        s.style.fontVariationSettings = `'wdth' ${75 - t * 13}`;
        s.style.color = t > 0.05 ? `color-mix(in srgb, var(--accent) ${Math.round(t * 100)}%, var(--text))` : '';
      });
    }
    const hero = document.querySelector('.hero');
    hero.addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; if (!raf) raf = requestAnimationFrame(paint); });
    hero.addEventListener('pointerleave', () => { mx = my = -9999; if (!raf) raf = requestAnimationFrame(paint); });
  })();

  if (!finePointer) return;

  /* ================= Card spotlight + tilt ================= */
  document.querySelectorAll('.work-card').forEach((card) => {
    let raf = 0, e0 = null;
    function apply() {
      raf = 0;
      const r = card.getBoundingClientRect();
      const px = (e0.clientX - r.left) / r.width, py = (e0.clientY - r.top) / r.height;
      card.style.setProperty('--mx', `${px * 100}%`);
      card.style.setProperty('--my', `${py * 100}%`);
      if (card.classList.contains('is-visible')) {
        card.style.transform = `perspective(1100px) rotateX(${(0.5 - py) * 4}deg) rotateY(${(px - 0.5) * 5}deg)`;
      }
    }
    card.addEventListener('pointermove', (e) => { e0 = e; if (!raf) raf = requestAnimationFrame(apply); });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  });

  /* ================= Magnetic buttons ================= */
  document.querySelectorAll('.btn, .to-top').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - r.left - r.width / 2) / r.width;
      const dy = (e.clientY - r.top - r.height / 2) / r.height;
      el.style.transform = `translate(${dx * 10}px, ${dy * 8}px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });

  /* ================= Cursor ring ================= */
  const ring = document.createElement('div');
  ring.className = 'cursor-ring';
  ring.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  ring.appendChild(label);
  document.body.appendChild(ring);
  let cx = innerWidth / 2, cy = innerHeight / 2, rx = cx, ry = cy;
  addEventListener('pointermove', (e) => { cx = e.clientX; cy = e.clientY; ring.classList.add('is-on'); }, { passive: true });
  document.addEventListener('pointerleave', () => ring.classList.remove('is-on'));
  (function follow() {
    rx += (cx - rx) * 0.2;
    ry += (cy - ry) * 0.2;
    ring.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
    requestAnimationFrame(follow);
  })();
  document.addEventListener('pointerover', (e) => {
    const labelled = e.target.closest('[data-cursor]');
    // The innermost labelled element wins (e.g. "Play" inside a "View" card).
    const text = labelled?.dataset.cursor || '';
    label.textContent = text;
    ring.classList.toggle('has-label', !!text);
    ring.classList.toggle('is-hover', !text && !!e.target.closest('a, button, .chip'));
  });
})();
