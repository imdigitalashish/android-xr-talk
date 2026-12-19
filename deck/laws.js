(() => {
  const slide = document.querySelector('[data-convergence]');
  const { svg, rc, arrow } = Kit.sketch(slide);
  const center = rc.rectangle(669, 464, 582, 177, Kit.O(601, {
    stroke: Kit.YEL, strokeWidth: 6, fill: '#241e0c', fillStyle: 'solid'
  }));
  center.style.filter = 'drop-shadow(0 0 18px #ffd45c57)';
  svg.append(center);
  const strokes = [], tips = [];
  slide.querySelectorAll('.domain').forEach((label, i) => {
    const row = i % 3;
    const x = i < 3 ? 359 : 1561;
    const y = 319 + row * 233;
    const sign = i < 3 ? 1 : -1;
    label.style.left = `${x}px`;
    label.style.top = `${y}px`;
    svg.append(rc.rectangle(x - 225, y - 73, 450, 146, Kit.O(610 + i)));
    const group = document.createElementNS(svg.namespaceURI, 'g');
    svg.append(group);
    const diagonal = row !== 1;
    arrow(group, x + sign * 239, y, 960 - sign * (diagonal ? 200 : 312),
      552 + (row - 1) * 109, 630 + i * 20, { bend: 0, color: Kit.YEL, width: 6 });
    const [shaft, ...head] = group.children;
    strokes.push(...shaft.querySelectorAll('path'));
    tips.push(...head);
  });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const timeline = gsap.timeline({ paused: true })
    .fromTo(strokes, { drawSVG: '0%' }, { drawSVG: '100%', duration: .72, ease: 'power2.inOut' })
    .fromTo(tips, { opacity: 0 }, { opacity: 1, duration: .16 }, '-=.12');
  function enter() {
    if (Reveal.getCurrentSlide() !== slide || reduced.matches || Reveal.isOverview()) {
      timeline.progress(1).pause();
    } else {
      timeline.restart();
    }
  }
  Reveal.on('ready', enter);
  Reveal.on('slidechanged', enter);
  Reveal.on('overviewshown', enter);
  if (Reveal.isReady()) enter();
})();

// The chart cancels pointerdown while drawing, so keyboard focus can stay in Reveal.
window.addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey || Reveal.isOverview() || Reveal.isPaused()) return;
  const slide = Reveal.getCurrentSlide();
  if (slide?.dataset.embed !== '../dumb-zone/' || !/^[1-5ftcrm ]$/i.test(event.key)) return;
  const frame = slide.querySelector('.embed-frame');
  if (!frame.contentDocument?.getElementById('app')) return;
  event.preventDefault();
  event.stopPropagation();
  frame.contentWindow.dispatchEvent(new KeyboardEvent('keydown', {
    key: event.key, code: event.code, cancelable: true
  }));
}, true);

// Return the clicker to Reveal before the outgoing frame navigates to about:blank.
Reveal.on('slidechanged', ({previousSlide}) => {
  if (previousSlide?.querySelector('iframe.embed-frame') === document.activeElement) {
    document.activeElement.blur();
    window.focus();
  }
});

// Lazy-load embedded interactive demo iframes + unload off-screen iframes so phones never OOM.
(() => {
  const embeds = [...document.querySelectorAll('section.embed-slide')];
  const loadSlide = sec => {
    if (!sec || !sec.classList.contains('embed-slide')) return;
    const iframe = sec.querySelector('iframe.embed-frame');
    const status = sec.querySelector('.embed-status');
    const url = sec.dataset.embed;
    if (!iframe || !url || iframe.dataset.loaded === '1') return;
    iframe.dataset.loaded = '1';
    iframe.addEventListener('load', () => {
      if (iframe.dataset.loaded === '1' && status) status.classList.add('hidden');
      // Demos that hand ←/→ back via deck-nav take keyboard focus so the clicker drives them at once.
      if (iframe.dataset.loaded === '1' && 'focus' in sec.dataset && Reveal.getCurrentSlide() === sec) {
        try { iframe.contentWindow.focus(); } catch (_) {}
      }
    }, { once: true });
    iframe.src = url;
  };
  const unloadSlide = sec => {
    const iframe = sec.querySelector('iframe.embed-frame');
    const status = sec.querySelector('.embed-status');
    if (!iframe || iframe.dataset.loaded !== '1') return;
    iframe.dataset.loaded = '0';
    iframe.src = 'about:blank';
    if (status) status.classList.remove('hidden');
  };
  const syncEmbeds = () => {
    const cur = Reveal.getCurrentSlide();
    embeds.forEach(sec => {
      if (sec === cur) loadSlide(sec);
      else unloadSlide(sec);
    });
  };
  embeds.forEach(sec => {
    sec.querySelectorAll('.embed-bar button[data-nav]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (btn.dataset.nav === 'prev') Reveal.prev();
        else Reveal.next();
      });
    });
  });
  window.addEventListener('message', e => {
    if (!e.data || e.data.type !== 'deck-nav') return;
    if (e.data.dir === 'prev') Reveal.prev();
    else if (e.data.dir === 'next') Reveal.next();
  });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const cur = Reveal.getCurrentSlide();
      if (cur && cur.classList.contains('embed-slide')) {
        window.focus();
      }
    }
  });
  Reveal.on('ready', syncEmbeds);
  Reveal.on('slidechanged', syncEmbeds);
})();

// Slide 8: Einstein → Mr. Bean setup sketch
(() => {
  const k = Kit.sketch(document.querySelector('[data-bean]'));
  k.layer('left').appendChild(k.rc.rectangle(190, 290, 600, 410, Kit.O(761, { stroke: Kit.GREEN, fill: 'rgba(111,207,151,0.08)', fillStyle: 'solid' })));
  k.arrow(k.layer('arrow'), 820, 495, 1100, 495, 762, { bend: 14, color: Kit.YEL, width: 5 });
  k.layer('right').appendChild(k.rc.rectangle(1130, 290, 600, 410, Kit.O(763, { stroke: Kit.RED, fill: 'rgba(255,111,97,0.08)', fillStyle: 'solid' })));
})();

// Slide 9: Law 2 — Clustering Law (GSAP + Rough.js)
(() => {
  const slide = document.querySelector('[data-cl]');
  const k = Kit.sketch(slide);
  const q = c => slide.querySelector(c);
  const C = [[700, 400], [960, 360], [1220, 400], [700, 660], [960, 700], [1220, 660]];
  const map = q('.cl-map');
  C.forEach(([x, y], i) => map.appendChild(k.rc.circle(x, y, 170,
    Kit.O(901 + i, { strokeWidth: 3, fill: Kit.MUTED, fillStyle: 'dots', hachureGap: 18, fillWeight: 3 }))));
  map.appendChild(k.rc.rectangle(150, 380, 370, 240, Kit.O(911)));
  const glow = (grp, idx, color, seed) => idx.forEach((i, n) => grp.appendChild(k.rc.circle(C[i][0], C[i][1], 196,
    { stroke: 'none', fill: color, fillStyle: 'solid', roughness: 1, seed: seed + n })));
  glow(q('.cl-hl1'), [2], 'rgba(111,207,151,0.4)', 921);
  glow(q('.cl-hl2'), [0, 1, 2, 3, 4, 5], 'rgba(255,111,97,0.4)', 931);
  const arrow = (grp, x1, y1, cx, cy, x2, y2, seed, color) => {
    grp.appendChild(k.rc.curve([[x1, y1], [cx, cy], [x2, y2]], Kit.O(seed, { stroke: color, strokeWidth: 3.5 })));
    const a = Math.atan2(y2 - cy, x2 - cx);
    for (const s of [-1, 1]) {
      const t = a + Math.PI + s * 0.45;
      grp.appendChild(k.rc.line(x2, y2, x2 + 26 * Math.cos(t), y2 + 26 * Math.sin(t), Kit.O(seed + 5 + s, { stroke: color, strokeWidth: 3.5 })));
    }
  };
  arrow(q('.cl-a1'), 525, 470, 900, 220, 1132, 390, 941, Kit.GREEN);
  const a2 = q('.cl-a2');
  [[612, 400, 570, 440], [873, 360, 720, 330], [1132, 400, 900, 250],
   [612, 660, 570, 600], [873, 700, 720, 730], [1132, 660, 900, 820]].forEach(([x, y, cx, cy], i) =>
    arrow(a2, 525, 500, cx, cy, x, y, 951 + i * 10, Kit.RED));

  const s1 = [q('.cl-hl1'), q('.cl-a1'), q('.cl-p1'), q('.cl-o1')];
  const s2 = [q('.cl-hl2'), q('.cl-a2'), q('.cl-p2'), q('.cl-o2')];
  gsap.set([...s1, ...s2, q('.cl-cap')], { autoAlpha: 0 });
  const tl = gsap.timeline({ paused: true })
    .addLabel('s0')
    .to(q('.cl-p1'), { autoAlpha: 1, duration: 0.25 })
    .to([q('.cl-a1'), q('.cl-hl1')], { autoAlpha: 1, duration: 0.4 })
    .to(q('.cl-o1'), { autoAlpha: 1, duration: 0.3 })
    .addLabel('s1')
    .to(s1, { autoAlpha: 0, duration: 0.2 })
    .to(q('.cl-p2'), { autoAlpha: 1, duration: 0.25 })
    .to([q('.cl-a2'), q('.cl-hl2')], { autoAlpha: 1, duration: 0.4 })
    .to(q('.cl-o2'), { autoAlpha: 1, duration: 0.3 })
    .addLabel('s2')
    .to(q('.cl-cap'), { autoAlpha: 1, duration: 0.35 })
    .addLabel('s3');
  Kit.steps(slide, tl);
})();

// Slide 12: Law 3 — U-Shaped Attention (GSAP + Rough.js)
(() => {
  const slide = document.querySelector('[data-u]');
  const k = Kit.sketch(slide);
  const q = c => slide.querySelector(c), qa = c => [...slide.querySelectorAll(c)];
  q('.u-axis').appendChild(k.rc.line(230, 620, 230, 250, Kit.O(1001)));
  for (let i = 0; i < 20; i++) q('.u-cells').appendChild(k.rc.rectangle(263 + i * 70, 650, 64, 80, Kit.O(1010 + i, { strokeWidth: 2.5 })));
  [0, 1, 2, 17, 18, 19].forEach((i, n) => q('.u-glow').appendChild(k.rc.rectangle(263 + i * 70, 650, 64, 80,
    { stroke: 'none', fill: 'rgba(255,212,92,0.45)', fillStyle: 'solid', roughness: 1, seed: 1040 + n })));
  const curve = q('.u-curve'), glow = q('.u-glow'), dim = q('.u-dim');
  gsap.set([glow, dim, q('.u-title'), q('.u-ylab'), q('.u-lost'), q('.u-cap'), ...qa('.u-rem')], { autoAlpha: 0 });
  gsap.set(curve, { drawSVG: '0%' });
  const tl = gsap.timeline({ paused: true })
    .addLabel('s0')
    .to(curve, { drawSVG: '100%', duration: 1.2, ease: 'power1.inOut' })
    .to(q('.u-ylab'), { autoAlpha: 1, duration: 0.3 }, '<0.3')
    .addLabel('s1')
    .to([glow, dim], { autoAlpha: 1, duration: 0.4 })
    .to([q('.u-lost'), ...qa('.u-rem')], { autoAlpha: 1, duration: 0.3 })
    .addLabel('s2')
    .to([q('.u-title'), q('.u-cap')], { autoAlpha: 1, duration: 0.35 })
    .addLabel('s3');
  Kit.steps(slide, tl);
})();
