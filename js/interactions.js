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
     Letters near the cursor thin out (variable-font weight axis) and pick up
     the accent. Lighter weights are narrower, so the fitted name can never overflow. */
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
        s.style.fontVariationSettings = `'opsz' 144, 'wght' ${Math.round(900 - t * 560)}`;
        s.style.color = t > 0.05 ? `color-mix(in srgb, var(--accent) ${Math.round(t * 100)}%, var(--text))` : '';
      });
    }
    const hero = document.querySelector('.hero');
    hero.addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; if (!raf) raf = requestAnimationFrame(paint); });
    hero.addEventListener('pointerleave', () => { mx = my = -9999; if (!raf) raf = requestAnimationFrame(paint); });
  })();

  /* ================= Hero dot field (pointer + touch) ================= */
  (function dotField() {
    const hero = document.querySelector('.tile-hero') || document.querySelector('.hero');
    if (!hero) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'hero-field';
    canvas.setAttribute('aria-hidden', 'true');
    hero.prepend(canvas);
    const ctx = canvas.getContext('2d');
    const small = innerWidth < 700;
    const rootStyle = getComputedStyle(document.documentElement);
    const HOT = rootStyle.getPropertyValue('--accent-rgb').trim() || '200,54,29';
    const INK = rootStyle.getPropertyValue('--ink-rgb').trim() || '22,20,18';
    const GAP = small ? 24 : 28, R = small ? 110 : 170;
    let w = 0, h = 0, dots = [], px = -9999, py = -9999, ex = -9999, ey = -9999, running = true;
    function resize() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = hero.clientWidth; h = hero.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dots = [];
      for (let y = GAP / 2; y < h; y += GAP) for (let x = GAP / 2; x < w; x += GAP) dots.push(x, y);
    }
    resize();
    addEventListener('resize', resize);
    const setPt = (cx, cy) => { const r = hero.getBoundingClientRect(); px = cx - r.left; py = cy - r.top; };
    const clear = () => { px = py = -9999; };
    hero.addEventListener('pointermove', (e) => setPt(e.clientX, e.clientY));
    hero.addEventListener('pointerleave', clear);
    hero.addEventListener('touchstart', (e) => setPt(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
    hero.addEventListener('touchmove', (e) => setPt(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
    hero.addEventListener('touchend', clear, { passive: true });
    new IntersectionObserver(([en]) => { running = en.isIntersecting; }).observe(hero);
    function frame(t) {
      requestAnimationFrame(frame);
      if (!running) return;
      if (px < -9000) { ex = px; ey = py; }
      else if (ex < -9000) { ex = px; ey = py; }
      else { ex += (px - ex) * 0.18; ey += (py - ey) * 0.18; }
      ctx.clearRect(0, 0, w, h);
      const time = t / 1000;
      for (let i = 0; i < dots.length; i += 2) {
        let x = dots[i], y = dots[i + 1];
        const dx = x - ex, dy = y - ey, d = Math.hypot(dx, dy);
        const k = d < R ? 1 - d / R : 0;
        if (k) { const push = k * k * 26; x += (dx / (d || 1)) * push; y += (dy / (d || 1)) * push; }
        const wave = 0.5 + 0.5 * Math.sin(time * 1.1 + dots[i] * 0.012 + dots[i + 1] * 0.018);
        const a = 0.07 + wave * 0.07 + k * 0.75;
        ctx.fillStyle = k > 0.05 ? `rgba(${HOT},${a})` : `rgba(${INK},${a * 0.9})`;
        ctx.beginPath();
        ctx.arc(x, y, 0.9 + k * 1.8, 0, 6.2832);
        ctx.fill();
      }
    }
    requestAnimationFrame(frame);
  })();

  /* ================= About statement lights up as you read ================= */
  (function readScrub() {
    const el = document.querySelector('.about-statement');
    if (!el) return;
    const words = el.textContent.trim().split(/\s+/);
    el.textContent = '';
    const spans = words.map((wd, i) => {
      const s = document.createElement('span');
      s.className = 'sw';
      s.textContent = wd;
      el.appendChild(s);
      if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
      return s;
    });
    let ticking = false;
    function update() {
      ticking = false;
      const r = el.getBoundingClientRect();
      const p = clamp((innerHeight * 0.88 - r.top) / (innerHeight * 0.5 + r.height * 0.5), 0, 1);
      const lit = Math.round(p * spans.length);
      spans.forEach((s, i) => s.classList.toggle('is-lit', i < lit));
    }
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  })();

  /* ================= Contact headline: letters jump on hover / tap ================= */
  (function bouncyTitle() {
    const el = document.querySelector('.contact-title');
    if (!el) return;
    const labelSrc = el.cloneNode(true);
    labelSrc.querySelectorAll('br').forEach((b) => b.replaceWith(' '));
    el.setAttribute('aria-label', labelSrc.textContent.replace(/\s+/g, ' ').trim());
    const frag = document.createDocumentFragment();
    [...el.childNodes].forEach((node) => {
      if (node.nodeType !== 3) { frag.appendChild(node.cloneNode(true)); return; }
      node.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
        const word = document.createElement('span');
        word.className = 'ct-word';
        word.setAttribute('aria-hidden', 'true');
        [...part].forEach((c) => {
          const ch = document.createElement('span');
          ch.className = 'ct-char';
          ch.textContent = c;
          word.appendChild(ch);
        });
        frag.appendChild(word);
      });
    });
    el.textContent = '';
    el.appendChild(frag);
    const pop = (ch) => {
      if (!ch || !ch.classList || !ch.classList.contains('ct-char') || ch.classList.contains('is-pop')) return;
      ch.classList.add('is-pop');
      ch.addEventListener('animationend', () => ch.classList.remove('is-pop'), { once: true });
    };
    el.addEventListener('pointerover', (e) => pop(e.target));
    el.addEventListener('touchmove', (e) => {
      const t = e.touches[0];
      pop(document.elementFromPoint(t.clientX, t.clientY));
    }, { passive: true });
  })();

  /* ================= Live section label next to the logo ================= */
  (function sectionLabel() {
    const mark = document.querySelector('.nav-mark');
    if (!mark) return;
    const tag = document.createElement('span');
    tag.className = 'nav-section hud';
    tag.setAttribute('aria-hidden', 'true');
    mark.after(tag);
    const show = (text) => {
      if (tag.dataset.text === text) return;
      tag.dataset.text = text;
      tag.classList.remove('is-in');
      void tag.offsetWidth;
      tag.textContent = text ? '/ ' + text : '';
      if (text) tag.classList.add('is-in');
    };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        if (en.target.id === 'top') { show(''); return; }
        const raw = en.target.querySelector('.hud')?.textContent || '';
        show(raw.replace(/\s*—\s*/, ' ').trim());
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('section[id]').forEach((s) => io.observe(s));
  })();

  /* ================= Click / tap sparks ================= */
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const N = 8;
    for (let i = 0; i < N; i++) {
      const s = document.createElement('i');
      s.className = 'spark';
      s.style.left = e.clientX + 'px';
      s.style.top = e.clientY + 'px';
      document.body.appendChild(s);
      const ang = (i / N) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 26 + Math.random() * 22;
      s.animate([
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(ang) * dist}px), calc(-50% + ${Math.sin(ang) * dist}px)) scale(.2)`, opacity: 0 },
      ], { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)' }).onfinish = () => s.remove();
    }
  }, { passive: true });

  /* ================= Experience timeline fills as you scroll ================= */
  (function timeline() {
    const list = document.querySelector('.exp-list');
    if (!list) return;
    const rail = document.createElement('span');
    rail.className = 'exp-rail';
    rail.setAttribute('aria-hidden', 'true');
    rail.innerHTML = '<i></i>';
    list.prepend(rail);
    const fill = rail.firstChild;
    const rows = [...list.querySelectorAll('.exp-row')];
    let ticking = false;
    function update() {
      ticking = false;
      const r = list.getBoundingClientRect();
      const line = innerHeight * 0.6;
      const p = clamp((line - r.top) / r.height, 0, 1);
      fill.style.transform = `scaleY(${p})`;
      rows.forEach((row) => row.classList.toggle('is-passed', row.getBoundingClientRect().top + 30 < line));
    }
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    addEventListener('resize', update);
    update();
  })();

  /* ================= Skill details type themselves out ================= */
  (function typewriter() {
    const out = document.getElementById('skillDetailText');
    if (!out) return;
    // Observer callbacks run after the fact, so ignore any text we wrote ourselves.
    let written = out.textContent, timer = 0;
    const write = (t) => { written = t; out.textContent = t; };
    new MutationObserver(() => {
      if (out.textContent === written) return;
      const full = out.textContent;
      clearInterval(timer);
      let i = 0;
      write('');
      out.classList.add('is-typing');
      timer = setInterval(() => {
        i = Math.min(full.length, i + 2);
        write(full.slice(0, i));
        if (i >= full.length) { clearInterval(timer); out.classList.remove('is-typing'); }
      }, 14);
    }).observe(out, { childList: true, characterData: true, subtree: true });
  })();

  /* ================= Project visuals drift (parallax) ================= */
  (function parallax() {
    const layers = [...document.querySelectorAll('.work-card .wc-visual svg, .work-card .wc-shots')];
    if (!layers.length) return;
    let ticking = false;
    function update() {
      ticking = false;
      layers.forEach((el) => {
        const r = el.parentElement.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) return;
        const off = (r.top + r.height / 2 - innerHeight / 2) * -0.07;
        el.style.transform = `translate3d(0, ${off.toFixed(1)}px, 0)`;
      });
    }
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  })();

  /* ================= Back-to-top progress ring ================= */
  (function topRing() {
    const btn = document.getElementById('toTop');
    if (!btn) return;
    btn.insertAdjacentHTML('beforeend', '<svg class="to-top-ring" aria-hidden="true"><rect x="1" y="1" rx="6" pathLength="100"></rect></svg>');
    const rect = btn.querySelector('rect');
    const size = () => {
      rect.setAttribute('width', Math.max(0, btn.offsetWidth - 2));
      rect.setAttribute('height', Math.max(0, btn.offsetHeight - 2));
    };
    size();
    addEventListener('resize', size);
    addEventListener('scroll', () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      rect.style.strokeDashoffset = String(100 - (max > 0 ? (scrollY / max) * 100 : 0));
      if (!rect.getAttribute('width') || rect.getAttribute('width') === '0') size();
    }, { passive: true });
  })();

  /* ================= Copy email + toast ================= */
  (function copyEmail() {
    const mail = document.querySelector('.contact-mail');
    if (!mail) return;
    const address = mail.getAttribute('href').replace('mailto:', '');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-line copy-mail';
    btn.innerHTML = 'Copy email <i aria-hidden="true">⧉</i>';
    const actions = document.querySelector('.contact-actions');
    (actions || mail.parentElement).appendChild(btn);
    const toast = document.createElement('div');
    toast.className = 'toast hud';
    toast.setAttribute('role', 'status');
    document.body.appendChild(toast);
    let t = 0;
    const say = (msg) => {
      toast.textContent = msg;
      toast.classList.add('is-on');
      clearTimeout(t);
      t = setTimeout(() => toast.classList.remove('is-on'), 2200);
    };
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(address);
        say('Copied ' + address);
      } catch {
        say('Email: ' + address);
      }
    });
  })();

  /* ================= Project filters ================= */
  const FILTERS = [
    { label: 'All', cats: null },
    { label: 'Computer vision', cats: ['cv', 'edge'] },
    { label: 'Machine learning', cats: ['cv', 'nlp', 'edge'] },
    { label: 'Healthcare', cats: ['health'] },
    { label: 'Apps & games', cats: ['app', 'game'] },
  ];
  let applyFilter = () => {};
  (function projectFilters() {
    const grid = document.querySelector('.work-grid');
    if (!grid) return;
    const cards = [...grid.querySelectorAll('.work-card')];
    const bar = document.createElement('div');
    bar.className = 'filter-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Filter projects');
    const btns = FILTERS.map((f) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'filter-btn';
      const n = f.cats ? cards.filter((c) => f.cats.includes(c.dataset.cat)).length : cards.length;
      b.innerHTML = `${f.label} <span>${n}</span>`;
      b.addEventListener('click', () => applyFilter(f.label));
      bar.appendChild(b);
      return b;
    });
    grid.before(bar);
    applyFilter = (label) => {
      const f = FILTERS.find((x) => x.label === label) || FILTERS[0];
      btns.forEach((b, i) => b.setAttribute('aria-pressed', String(FILTERS[i] === f)));
      cards.forEach((c) => {
        const on = !f.cats || f.cats.includes(c.dataset.cat);
        c.classList.toggle('is-dim', !on);
        c.querySelectorAll('button, a').forEach((el) => { el.tabIndex = on ? 0 : -1; });
      });
    };
    applyFilter('All');
  })();

  /* ================= Focus tags jump to related content ================= */
  (function focusLinks() {
    const ROUTES = {
      'computer vision': { filter: 'Computer vision' },
      'generative ai': { target: '.gen-block' },
      'digital marketing': { target: '.cap-row:last-child' },
      'data engineering': { chip: 'Pandas' },
    };
    const go = (el) => { el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    document.querySelectorAll('.focus-list li').forEach((li) => {
      const key = li.textContent.trim().toLowerCase();
      li.setAttribute('role', 'button');
      li.tabIndex = 0;
      const run = () => {
        const r = ROUTES[key] || { chip: li.textContent.trim() };
        if (r.filter) { applyFilter(r.filter); go(document.getElementById('work')); return; }
        if (r.target) { const t = document.querySelector(r.target); go(t); t?.classList.add('is-flash'); setTimeout(() => t?.classList.remove('is-flash'), 1400); return; }
        const chip = [...document.querySelectorAll('.chip')].find((c) => c.textContent.trim().toLowerCase().includes(r.chip.toLowerCase()));
        if (chip) { go(chip.closest('.toolkit')); setTimeout(() => chip.click(), 450); }
      };
      li.addEventListener('click', run);
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } });
    });
  })();

  /* ================= Keyboard shortcuts ================= */
  (function shortcuts() {
    const MAP = { 1: '#work', 2: '#about', 3: '#capabilities', 4: '#experience', 5: '#contact' };
    const panel = document.createElement('div');
    panel.className = 'kbd-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Keyboard shortcuts');
    panel.hidden = true;
    panel.innerHTML = '<p class="hud">Keyboard shortcuts</p><ul>' +
      '<li><kbd>1</kbd>–<kbd>5</kbd> Jump to a section</li>' +
      '<li><kbd>T</kbd> Back to top</li>' +
      '<li><kbd>G</kbd> Play Kallanum Policeum</li>' +
      '<li><kbd>?</kbd> Show / hide this panel</li></ul>';
    document.body.appendChild(panel);
    const hint = document.querySelector('.side-status');
    if (hint) hint.insertAdjacentHTML('beforeend', '<p class="hud kbd-hint">Press <kbd>?</kbd> for shortcuts</p>');
    const busy = () => document.body.classList.contains('no-scroll');
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
      if (e.key === '?') { panel.hidden = !panel.hidden; return; }
      if (e.key === 'Escape' && !panel.hidden) { panel.hidden = true; return; }
      if (busy()) return;
      const k = e.key.toLowerCase();
      if (MAP[k]) document.querySelector(MAP[k])?.scrollIntoView({ behavior: 'smooth' });
      else if (k === 't') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (k === 'g') window.open('https://kallanum-policeum.pages.dev/', '_blank', 'noopener');
    });
  })();

  /* ================= Big section titles drift with scroll ================= */
  (function titleDrift() {
    const titles = [...document.querySelectorAll('.section-title')];
    let ticking = false;
    function update() {
      ticking = false;
      titles.forEach((t, i) => {
        const r = t.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) return;
        const off = (r.top + r.height / 2 - innerHeight / 2) * (i % 2 ? 0.12 : -0.12);
        t.style.transform = `translate3d(${off.toFixed(1)}px,0,0)`;
      });
    }
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  })();

  if (!finePointer) return;

  /* ================= Tiles glow toward the cursor ================= */
  document.querySelectorAll('.bento .tile, .about-cols .tile, .gen-grid .tile, .contact-card').forEach((tile) => {
    const tilt = tile.closest('.bento') && !tile.classList.contains('tile-hero');
    tile.addEventListener('pointermove', (e) => {
      const r = tile.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      tile.style.setProperty('--mx', `${px * 100}%`);
      tile.style.setProperty('--my', `${py * 100}%`);
      tile.classList.add('is-glow');
      if (tilt) tile.style.transform = `perspective(900px) rotateX(${(0.5 - py) * 5}deg) rotateY(${(px - 0.5) * 6}deg)`;
    });
    tile.addEventListener('pointerleave', () => { tile.classList.remove('is-glow'); if (tilt) tile.style.transform = ''; });
  });

  /* Section titles re-scramble on hover */
  document.querySelectorAll('.section-title').forEach((t) => t.addEventListener('mouseenter', () => decode(t, 600)));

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
