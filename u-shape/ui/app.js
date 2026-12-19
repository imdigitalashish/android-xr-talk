(() => {
  'use strict';

  const EMBEDDED = window.self !== window.top;
  if (EMBEDDED) document.body.classList.add('is-embedded');

  const $ = id => document.getElementById(id);
  const canvas = $('stage');
  const ctx = canvas.getContext('2d');
  const headlineEl = $('headline');
  const bigEl = $('big');
  const bigNum = $('big-num');
  const askEl = $('ask');
  const dotsEl = $('dots');
  const rootStyle = document.documentElement.style;
  const css = getComputedStyle(document.documentElement);
  const SANS = css.getPropertyValue('--sans').trim() || 'system-ui, sans-serif';
  const MONO = css.getPropertyValue('--mono').trim() || 'monospace';

  const COL = {
    bg: '#09090b', fg: '#f4f4f5', muted: '#a1a1aa', faint: '#71717a',
    blue: '#60a5fa', green: '#6fcf97', amber: '#ffd45c', red: '#ff6f61'
  };
  const BLOCK = {
    sink: { fill: '#27272a', stroke: '#a1a1aa', line: '#5b5b63' },
    you: { fill: '#1e3a5f', stroke: '#60a5fa', line: '#3d6da6' },
    doc: { fill: '#3b2e13', stroke: '#ffd45c', line: '#8a7330' }
  };
  const BAR = { fill: '#60a5fa', stroke: '#93c5fd' };
  const PILLAR = { fill: '#3f3f46', stroke: '#a1a1aa' };
  const FACT_TUB = { fill: '#3a1714', stroke: '#ff6f61', text: '#ffd3ce' };
  const FACT_BAR = { fill: '#ff6f61', stroke: '#ffb4ac', text: '#1a0806' };

  // Built-in copy of the measured numbers, replaced by data/*.json on load.
  //   slices: per-token attention in 20 equal slices of tokens 1..T-1, ÷ fair share (1/T)
  //   needle: attention per needle token at each depth, ÷ fair share
  const DATA = {
    T: 1941,
    doc: [38, 1912],
    sink: 0.35742,
    slices: [1.62, 0.27, 0.08, 0.15, 0.2, 0.11, 0.28, 0.1, 0.13, 0.11, 0.09, 0.08, 0.22, 0.17, 0.11, 0.29, 0.16, 0.16, 0.36, 8.15],
    depths: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1],
    needle: [2.22, 0.69, 0.73, 0.97, 0.77, 0.51, 0.71, 0.63, 0.83, 1.03, 3.79],
    once: [10, 8, 8, 10, 8, 8, 8, 10, 10, 10, 10],
    twice: [9, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10],
    n: 10
  };
  const NSLICE = 20;
  const NCOL = NSLICE + 1; // column 0 is token 0

  const STEPS = [
    'Your prompt',
    'Where the model looks',
    'Where the model looks',
    'Same fact, new place',
    'Same fact, new place',
    'Same fact, new place',
    'Ask twice'
  ];
  const LAST = STEPS.length - 1;

  // ---------- math ----------
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
  const easeInOutSine = t => -(Math.cos(Math.PI * t) - 1) / 2;
  const easeOutBounce = t => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  };
  const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => {
    const x = hexRgb(a), y = hexRgb(b);
    return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], t))).join(',')})`;
  };
  const rng = (seed => () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  })(20261010);

  // Monotone cubic through the measured points: no overshoot, no fitted shape.
  function monotone(xs, ys) {
    const n = xs.length;
    const d = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    return x => {
      let i = 0;
      while (i < n - 2 && x > xs[i + 1]) i++;
      const h = xs[i + 1] - xs[i], t = clamp((x - xs[i]) / h), t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i]
        + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
    };
  }
  let curve = monotone(DATA.depths, DATA.needle);
  const nearestDepth = d => {
    let best = 0;
    DATA.depths.forEach((v, i) => { if (Math.abs(v - d) < Math.abs(DATA.depths[best] - d)) best = i; });
    return best;
  };

  // ---------- data ----------
  function slicesFrom(nn, count) {
    const T = nn.tokens, per = new Float64Array(T);
    per[0] = nn.sink;
    for (let t = 1; t < nn.doc_span[0]; t++) per[t] = nn.prefix_rest_per_token;
    const fill = (edges, vals) => vals.forEach((v, i) => { for (let t = edges[i]; t < edges[i + 1]; t++) per[t] = v; });
    fill(nn.bin_edges, nn.bins);
    fill(nn.tail_edges, nn.tail_bins);
    const out = [];
    for (let k = 0; k < count; k++) {
      const s = 1 + Math.round(k * (T - 1) / count), e = 1 + Math.round((k + 1) * (T - 1) / count);
      let sum = 0;
      for (let t = s; t < e; t++) sum += per[t];
      out.push(sum / (e - s) / nn.uniform);
    }
    return out;
  }

  async function loadData() {
    const get = url => fetch(url).then(r => (r.ok ? r.json() : Promise.reject(new Error(`${url}: HTTP ${r.status}`))));
    try {
      const [att, rec] = await Promise.all([get('data/attention.json'), get('data/recall.json')]);
      const run = att.runs['lookalikes-after'];
      const nn = run.no_needle;
      DATA.T = nn.tokens;
      DATA.doc = nn.doc_span.slice();
      DATA.sink = nn.sink;
      DATA.slices = slicesFrom(nn, NSLICE);
      DATA.depths = run.by_depth.map(b => b.depth);
      DATA.needle = run.by_depth.map(b => (b.needle_mass / (b.needle_span[1] - b.needle_span[0])) / b.uniform);
      const pts = c => rec.conditions[c].by_length['8192'].points;
      DATA.once = pts('lookalikes-after').map(p => p.correct);
      DATA.twice = pts('lookalikes-both').map(p => p.correct);
      DATA.n = pts('lookalikes-after')[0].n;
    } catch (err) {
      console.warn('U-shape: using the built-in copy of the measured numbers.', err && err.message);
    }
    curve = monotone(DATA.depths, DATA.needle);
    lastIdx = -1;
    layout();
    buildAsk();
  }

  // ---------- layout ----------
  const L = {};
  let W = 0, H = 0;

  function layout() {
    W = window.innerWidth;
    H = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const phone = W < 720;
    L.phone = phone;
    let u, padX, topY, bigTop;
    if (phone) {
      u = 1;
      padX = 16;
      topY = 22;
      L.px0 = 46;
      L.px1 = W - 26;
      L.pyTop = Math.min(200, Math.max(150, H * 0.235));
      L.pyBase = H - 160;
      bigTop = L.pyTop - 108;
    } else {
      u = Math.min(W / 1920, H / 1036);
      padX = Math.max(20, (W - 1632 * u) / 2);
      topY = 44 * u;
      L.px0 = padX + 70 * u;
      L.px1 = W - padX;
      L.pyTop = 200 * u;
      L.pyBase = H - 170 * u;
      bigTop = 186 * u;
    }
    L.u = u;
    L.plotH = L.pyBase - L.pyTop;
    L.colW = (L.px1 - L.px0) / NCOL;
    L.bw = L.colW * 0.8;
    L.bh = phone ? Math.min(26, L.colW * 1.6) : Math.min(50 * u, L.colW * 0.62);
    L.gap = phone ? 3 : 7 * u;
    L.floorPad = phone ? 3 : 6 * u;
    L.factW = phone ? Math.max(L.bw, 32) : L.bw * 1.08;
    L.factH = phone ? 18 : L.bh;
    L.tubH = stackH(4) + (phone ? 56 : 100 * u);
    L.tubL = L.px0 - (phone ? 8 : 18 * u);
    L.tubR = L.px1 + (phone ? 8 : 18 * u);
    L.lift = Math.max(0, (L.plotH - L.tubH) * 0.42);
    L.dropDist = L.tubH + (phone ? 90 : 160 * u);
    L.k2 = (L.plotH - L.factH - (phone ? 10 : 16 * u)) / Math.max(...DATA.slices);
    L.k3 = (L.plotH * 0.84) / Math.max(...DATA.needle);
    L.pillarTop = L.pyTop - (phone ? 26 : 40 * u);
    L.minBar = phone ? 2 : 3;
    L.fs = (desk, ph) => (phone ? ph : desk * u);

    rootStyle.setProperty('--u', String(phone ? 1 : u));
    rootStyle.setProperty('--pad-x', `${padX}px`);
    rootStyle.setProperty('--top-y', `${topY}px`);
    rootStyle.setProperty('--big-top', `${bigTop}px`);
    rootStyle.setProperty('--plot-l', `${L.px0}px`);
    rootStyle.setProperty('--plot-r', `${L.px1}px`);
    rootStyle.setProperty('--plot-top', `${L.pyTop}px`);
    rootStyle.setProperty('--plot-base', `${L.pyBase}px`);
    factBottom = null;
  }
  const stackH = n => L.floorPad + n * (L.bh + L.gap) - L.gap;

  // Depth of the fact in the document → x. Beat 2 maps via its token position in the
  // whole prompt (columns); beat 3 spreads document depth 0–100% over the plot.
  const tokFrac = d => (DATA.doc[0] + d * (DATA.doc[1] - DATA.doc[0]) - 1) / (DATA.T - 1);
  const x2 = d => L.px0 + L.colW * (1 + NSLICE * tokFrac(d));
  const x3 = d => L.px0 + d * (L.px1 - L.px0);
  const xD = (d, e) => lerp(x2(d), x3(d), e);
  const depthAtX = (x, e) => clamp((x - xD(0, e)) / (xD(1, e) - xD(0, e)));
  const colOfX = x => clamp(Math.floor((x - L.px0) / L.colW), 1, NSLICE);
  const colLeft = c => L.px0 + c * L.colW;
  const barH = c => (c === 0 ? L.pyBase - L.pillarTop : Math.max(L.minBar, DATA.slices[c - 1] * L.k2));

  // ---------- blocks ----------
  let blocks = [];
  const fact = { col: 11, order: 0, rot0: 0.2 };
  let pourCount = 0;

  function buildBlocks() {
    blocks = [];
    fact.col = colOfX(x2(0.5));
    let order = 0;
    for (let c = 0; c < NCOL; c++) {
      const n = c === 0 ? 1 : 3;
      for (let k = 0; k < n; k++) {
        const kind = c === 0 ? 'sink' : (c === 1 && k === 0) || (c === NSLICE && k === n - 1) ? 'you' : 'doc';
        blocks.push({
          c, k, n, kind, order: order++,
          rot0: (rng() - 0.5) * 0.5,
          rest: (rng() - 0.5) * 0.07,
          jx: (rng() - 0.5) * 0.1,
          l1: 0.42 + rng() * 0.34,
          l2: rng() < 0.55 ? 0.2 + rng() * 0.3 : 0
        });
      }
      if (c === fact.col) fact.order = order++;
    }
    pourCount = order;
  }

  let pourStart = 0;
  const DROP_GAP = 0.03, DROP_DUR = 0.55, DROP_DELAY = 0.35;
  function drop(order, now) {
    const tau = (now - pourStart) / 1000 - (DROP_DELAY + order * DROP_GAP);
    if (tau <= 0) return { off: -L.dropDist, rot: 1, alpha: 0 };
    const p = Math.min(1, tau / DROP_DUR);
    return { off: -(1 - easeOutBounce(p)) * L.dropDist, rot: 1 - easeOutCubic(p), alpha: Math.min(1, tau / 0.06) };
  }

  // ---------- state ----------
  const anim = { tip: 0, needle: 0, ask: 0 };
  const target = { tip: 0, needle: 0, ask: 0 };
  const SPEED = { tip: 1 / 1.6, needle: 1 / 1.1, ask: 1 / 0.5 };
  let step = 0;
  let factD = 0.5, factVel = 0, factTw = null, factBottom = null;
  let pinD = 0, pinTw = null, trailFloor = 0;
  let drag = null;
  let touched = false;
  let lastIdx = -1;

  const tween = (from, to, dur, ease) => ({ from, to, t0: performance.now(), dur: Math.max(1, dur * 1000), ease });
  const tweenAt = (tw, now) => {
    const p = clamp((now - tw.t0) / tw.dur);
    return { v: lerp(tw.from, tw.to, tw.ease(p)), done: p >= 1 };
  };

  function goTo(i) {
    i = clamp(Math.round(i), 0, LAST);
    const prev = step;
    const jump = Math.abs(i - prev) > 1;
    step = i;
    target.tip = i >= 1 ? 1 : 0;
    target.needle = i >= 3 ? 1 : 0;
    target.ask = i === LAST ? 1 : 0;

    if (i <= 2) {
      const goal = i === 2 ? 1 : 0.5;
      factVel = 0;
      if (jump) { factD = goal; factTw = null; }
      else if (Math.abs(goal - factD) > 1e-3) factTw = tween(factD, goal, i === 2 ? 1.25 : 0.9, easeInOut);
    }
    if (i >= 3) {
      const goal = i === 3 ? 0 : i === 4 ? 0.5 : 1;
      if (jump) {
        pinD = goal; trailFloor = goal; pinTw = null;
      } else {
        if (prev < 3) { pinD = 0; trailFloor = 0; }
        const back = goal < pinD;
        if (back) trailFloor = goal;
        if (Math.abs(goal - pinD) > 1e-3) {
          pinTw = tween(pinD, goal, 0.45 + 2.5 * Math.abs(goal - pinD), easeInOutSine);
          pinTw.back = back;
        }
      }
    }
    setHeadline(STEPS[i]);
    syncDots();
    askEl.classList.toggle('show', i === LAST);
  }

  function replay() {
    pourStart = performance.now();
    anim.tip = anim.needle = anim.ask = 0;
    factD = 0.5; factTw = null; factVel = 0; factBottom = null;
    pinD = 0; pinTw = null; trailFloor = 0;
    step = 0;
    goTo(0);
  }

  function setHeadline(text) {
    if (headlineEl.textContent === text) return;
    headlineEl.classList.add('swap');
    clearTimeout(setHeadline.t);
    setHeadline.t = setTimeout(() => {
      headlineEl.textContent = text;
      headlineEl.classList.remove('swap');
    }, 170);
  }

  function syncDots() {
    [...dotsEl.children].forEach((b, idx) => {
      b.classList.toggle('on', idx === step);
      b.setAttribute('aria-current', idx === step ? 'step' : 'false');
    });
  }

  function navParent(dir) {
    if (!EMBEDDED) return;
    try { if (window.frameElement) window.frameElement.blur(); window.parent.focus(); } catch (_) { /* cross-origin */ }
    window.parent.postMessage({ type: 'deck-nav', dir }, '*');
  }
  const next = () => (step < LAST ? goTo(step + 1) : navParent('next'));
  const prev = () => (step > 0 ? goTo(step - 1) : navParent('prev'));

  // ---------- update ----------
  const canDrag = () => step >= 1 && step <= 5 && anim.tip > 0.9 && anim.ask < 0.1;

  function update(dt, now) {
    for (const k of Object.keys(anim)) {
      const d = target[k] - anim[k], s = SPEED[k] * dt;
      anim[k] = Math.abs(d) <= s ? target[k] : anim[k] + Math.sign(d) * s;
    }
    const eN = easeInOut(anim.needle);

    if (drag && drag.mode === 'fact') {
      factD += (drag.goal - factD) * (1 - Math.exp(-dt * 26));
    } else if (factTw) {
      const r = tweenAt(factTw, now);
      factD = r.v;
      if (r.done) factTw = null;
    } else if (Math.abs(factVel) > 0.004) {
      factD += factVel * dt;
      factVel *= Math.exp(-3.4 * dt);
      if (factD <= 0 || factD >= 1) { factD = clamp(factD); factVel = 0; }
    }

    if (drag && drag.mode === 'pin') {
      pinD += (drag.goal - pinD) * (1 - Math.exp(-dt * 26));
      trailFloor = Math.max(trailFloor, pinD);
    } else if (pinTw) {
      const r = tweenAt(pinTw, now);
      pinD = r.v;
      if (!pinTw.back) trailFloor = Math.max(trailFloor, pinD);
      if (r.done) { pinTw = null; trailFloor = Math.max(trailFloor, pinD); }
    }

    // The fact sits on whatever column is under it.
    const fx = factX(eN);
    const goalBottom = colTop(colOfX(fx));
    if (factBottom == null) factBottom = goalBottom;
    factBottom += (goalBottom - factBottom) * (1 - Math.exp(-dt * 16));

    const idx = nearestDepth(pinD);
    if (idx !== lastIdx) {
      lastIdx = idx;
      const v = DATA.needle[idx];
      bigNum.textContent = `${v.toFixed(2)}×`;
      bigNum.classList.toggle('hi', v >= 1);
      bigNum.classList.remove('pop');
      void bigNum.offsetWidth;
      bigNum.classList.add('pop');
    }
    bigEl.classList.toggle('show', anim.needle > 0.6 && anim.ask < 0.4);
    document.body.classList.toggle('can-drag', canDrag());
  }

  function colProg(c) {
    const delay = c === 0 ? 0.26 : 0.22 * ((c - 1) / (NSLICE - 1));
    return easeInOut(clamp((anim.tip - 0.3 - delay) / 0.44));
  }
  const wallProg = () => easeInOut(clamp(anim.tip / 0.34));
  const liftNow = () => L.lift * (1 - wallProg());
  function colTop(c) {
    const n = c === 0 ? 1 : 3;
    return lerp(L.pyBase - liftNow() - stackH(n), L.pyBase - barH(c), colProg(c));
  }
  const factBlend = () => easeInOut(clamp((anim.tip - 0.25) / 0.6));
  const factX = eN => lerp(colLeft(fact.col) + L.colW / 2, xD(factD, eN), factBlend());

  // ---------- draw ----------
  function roundRect(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  const font = (weight, size, fam = SANS) => `${weight} ${size}px ${fam}`;

  function draw(now) {
    ctx.clearRect(0, 0, W, H);
    const u = L.u;
    const A = 1 - easeInOut(anim.ask);
    if (A <= 0.002) return;
    const eN = easeInOut(anim.needle);
    const wallP = wallProg();
    const lift = liftNow();
    const tipE = smooth(0.45, 1, anim.tip);
    const barsA = 1 - smooth(0, 0.6, anim.needle);
    const lineA = smooth(0.45, 1, anim.needle);
    const kNow = lerp(L.k2, L.k3, eN);
    const yV = v => L.pyBase - v * kNow;

    drawTub(wallP, lift, A);
    drawGrid(tipE, eN, barsA, yV, A);

    // Word blocks → bars
    for (const b of blocks) {
      const e = colProg(b.c);
      const dr = drop(b.order, now);
      const x = colLeft(b.c) + (L.colW - L.bw) / 2 + b.jx * L.colW * (1 - e);
      const fromB = L.pyBase - lift - L.floorPad - b.k * (L.bh + L.gap) + dr.off;
      const Hc = barH(b.c);
      const toB = L.pyBase - Hc * b.k / b.n;
      const toH = Hc / b.n;
      const h = lerp(L.bh, toH, e);
      const y = lerp(fromB, toB, e) - h;
      const pal = BLOCK[b.kind];
      const end = b.c === 0 ? PILLAR : BAR;
      const alpha = A * dr.alpha * barsA;
      if (alpha <= 0.003) continue;
      const solo = smooth(0.82, 1, e);
      ctx.save();
      ctx.globalAlpha = alpha * (1 - solo);
      ctx.translate(x + L.bw / 2, y + h / 2);
      ctx.rotate((b.rot0 * dr.rot + b.rest) * (1 - e));
      roundRect(-L.bw / 2, -h / 2, L.bw, h, lerp(L.phone ? 3 : 8 * u, 2, e));
      ctx.fillStyle = mix(pal.fill, end.fill, e);
      ctx.fill();
      ctx.lineWidth = L.phone ? 1 : 1.5;
      ctx.strokeStyle = mix(pal.stroke, end.stroke, e);
      ctx.stroke();
      if (!L.phone && e < 0.5) {
        ctx.globalAlpha = alpha * (1 - e * 2) * 0.9;
        ctx.fillStyle = pal.line;
        const lh = Math.max(3, h * 0.11), lx = -L.bw / 2 + L.bw * 0.16;
        roundRect(lx, b.l2 ? -h * 0.2 - lh / 2 : -lh / 2, L.bw * b.l1, lh, lh / 2);
        ctx.fill();
        if (b.l2) { roundRect(lx, h * 0.2 - lh / 2, L.bw * b.l2, lh, lh / 2); ctx.fill(); }
      }
      ctx.restore();
    }
    // Whole bars, drawn once each column has finished turning into one.
    for (let c = 0; c < NCOL; c++) {
      const e = colProg(c);
      const solo = smooth(0.82, 1, e);
      if (solo <= 0) continue;
      const Hc = barH(c) * e + (1 - e) * stackH(c === 0 ? 1 : 3);
      const x = colLeft(c) + (L.colW - L.bw) / 2;
      ctx.save();
      ctx.globalAlpha = A * barsA * solo;
      roundRect(x, L.pyBase - Hc, L.bw, Hc, 2);
      ctx.fillStyle = c === 0 ? PILLAR.fill : BAR.fill;
      ctx.fill();
      ctx.restore();
    }
    drawPillarMarks(barsA, A);
    drawFact(now, eN, barsA, A);
    drawAxisLabels(wallP, lift, A);
    drawNeedle(eN, lineA, yV, A);
  }

  function drawTub(wallP, lift, A) {
    const u = L.u;
    const yF = L.pyBase - lift;
    const xl = L.tubL, xr = L.tubR, h = L.tubH;
    const r = (L.phone ? 10 : 16 * u) * (1 - clamp(wallP * 3));
    const wallA = 1 - smooth(0.55, 1, wallP);
    ctx.save();
    if (wallA > 0) {
      ctx.globalAlpha = A * wallA;
      ctx.beginPath();
      ctx.moveTo(xl, yF - h);
      ctx.lineTo(xl, yF - r);
      ctx.quadraticCurveTo(xl, yF, xl + r, yF);
      ctx.lineTo(xr - r, yF);
      ctx.quadraticCurveTo(xr, yF, xr, yF - r);
      ctx.lineTo(xr, yF - h);
      ctx.closePath();
      ctx.fillStyle = '#0b0b0f';
      ctx.fill();
    }
    // Floor → x axis
    ctx.globalAlpha = A;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = L.phone ? 2 : 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lerp(xl + r, L.px0 - 2, wallP), yF);
    ctx.lineTo(lerp(xr - r, L.px1 + 2, wallP), yF);
    ctx.stroke();
    // Walls fold outward until the tub lies flat.
    if (wallA > 0) {
      ctx.globalAlpha = A * wallA;
      const th = wallP * Math.PI / 2, len = h - r;
      ctx.beginPath();
      ctx.moveTo(xl - Math.sin(th) * len, yF - r - Math.cos(th) * len);
      ctx.lineTo(xl, yF - r);
      ctx.quadraticCurveTo(xl, yF, xl + r, yF);
      ctx.moveTo(xr - r, yF);
      ctx.quadraticCurveTo(xr, yF, xr, yF - r);
      ctx.lineTo(xr + Math.sin(th) * len, yF - r - Math.cos(th) * len);
      ctx.stroke();
      if (wallP < 0.05) {
        const lip = L.phone ? 6 : 10 * u;
        ctx.beginPath();
        ctx.moveTo(xl - lip, yF - h); ctx.lineTo(xl + 2, yF - h);
        ctx.moveTo(xr - 2, yF - h); ctx.lineTo(xr + lip, yF - h);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawGrid(tipE, eN, barsA, yV, A) {
    if (tipE <= 0) return;
    const u = L.u;
    const fsz = L.fs(18, 10);
    ctx.save();
    ctx.font = font(500, fsz, MONO);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const tick = (v, label, a, full) => {
      if (a <= 0.01) return;
      const y = yV(v);
      if (y < L.pyTop - 30 * u) return;
      ctx.globalAlpha = A * a;
      ctx.strokeStyle = full ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(L.px0 - (full ? 0 : 6 * u), y); ctx.lineTo(full ? L.px1 : L.px0 + 6 * u, y); ctx.stroke();
      ctx.fillStyle = COL.faint;
      ctx.fillText(label, L.px0 - (L.phone ? 8 : 16 * u), y);
    };
    tick(4, '4×', tipE * (1 - eN), true);
    tick(8, '8×', tipE * (1 - eN), true);
    tick(2, '2×', tipE * eN);
    tick(3, '3×', tipE * eN);
    tick(4, '4×', tipE * eN);
    ctx.globalAlpha = A * tipE;
    ctx.fillStyle = COL.faint;
    ctx.fillText('0', L.px0 - (L.phone ? 8 : 16 * u), L.pyBase);

    // 1× fair share
    const y1 = yV(1);
    ctx.globalAlpha = A * tipE;
    ctx.strokeStyle = 'rgba(244, 244, 245, 0.42)';
    ctx.lineWidth = L.phone ? 1.5 : 2;
    ctx.setLineDash(L.phone ? [5, 5] : [10 * u, 9 * u]);
    ctx.beginPath(); ctx.moveTo(L.px0, y1); ctx.lineTo(L.px1, y1); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = font(600, L.fs(22, 12), MONO);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(244, 244, 245, 0.7)';
    ctx.fillText('1× fair share', (L.px0 + L.px1) / 2, y1 - (L.phone ? 7 : 14 * u));
    ctx.restore();
  }

  function drawPillarMarks(barsA, A) {
    const e = colProg(0);
    const a = A * barsA * smooth(0.7, 1, e);
    if (a <= 0.01) return;
    const u = L.u;
    const x = colLeft(0) + (L.colW - L.bw) / 2;
    const top = L.pyBase - (barH(0) * e + (1 - e) * stackH(1));
    ctx.save();
    ctx.globalAlpha = a;
    // Axis break: the real pillar is ~700× fair share, far off the top.
    const yb = top + (L.phone ? 14 : 24 * u), bh = L.phone ? 5 : 9 * u, sl = L.phone ? 4 : 8 * u;
    ctx.fillStyle = COL.bg;
    ctx.beginPath();
    ctx.moveTo(x - 4, yb + sl); ctx.lineTo(x + L.bw + 4, yb - sl);
    ctx.lineTo(x + L.bw + 4, yb - sl + bh); ctx.lineTo(x - 4, yb + sl + bh);
    ctx.closePath(); ctx.fill();
    const g = ctx.createLinearGradient(0, top - 1, 0, top + (L.phone ? 10 : 18 * u));
    g.addColorStop(0, 'rgba(9, 9, 11, 1)');
    g.addColorStop(1, 'rgba(9, 9, 11, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 2, top - 1, L.bw + 4, L.phone ? 11 : 19 * u);
    // Label
    ctx.font = font(600, L.fs(21, 11), MONO);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COL.muted;
    ctx.fillText(`token 0 · ${(DATA.sink * 100).toFixed(1)}% · sink`, x + L.bw + (L.phone ? 7 : 16 * u), top + (L.phone ? 6 : 10 * u));
    ctx.restore();
  }

  function drawFact(now, eN, barsA, A) {
    const dr = drop(fact.order, now);
    const a = A * dr.alpha * (1 - smooth(0, 0.5, anim.needle));
    if (a <= 0.003) return;
    const u = L.u;
    const eF = factBlend();
    const cx = factX(eN);
    const w = L.phone ? L.factW : lerp(L.bw, L.factW, eF), h = L.factH;
    const bottom = factBottom + dr.off;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(cx, bottom - h / 2);
    ctx.rotate(fact.rot0 * dr.rot);
    if (eF > 0.5) {
      ctx.shadowColor = 'rgba(255, 111, 97, 0.45)';
      ctx.shadowBlur = L.phone ? 10 : 22 * u;
    }
    roundRect(-w / 2, -h / 2, w, h, L.phone ? 4 : 8 * u);
    ctx.fillStyle = mix(FACT_TUB.fill, FACT_BAR.fill, eF);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = L.phone ? 1.2 : 2;
    ctx.strokeStyle = mix(FACT_TUB.stroke, FACT_BAR.stroke, eF);
    ctx.stroke();
    ctx.fillStyle = mix(FACT_TUB.text, FACT_BAR.text, eF);
    ctx.font = font(700, L.phone ? 10 : Math.round(h * 0.42), SANS);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('fact', 0, 1);
    // Drag hint
    if (canDrag() && anim.needle < 0.05 && !drag) {
      const pulse = touched ? 0.35 : 0.45 + 0.35 * Math.sin(now / 260);
      ctx.globalAlpha = a * pulse;
      ctx.fillStyle = COL.red;
      ctx.font = font(700, L.phone ? 16 : 34 * u, SANS);
      const off = w / 2 + (L.phone ? 8 : 18 * u);
      ctx.fillText('‹', -off, 0);
      ctx.fillText('›', off, 0);
    }
    ctx.restore();
  }

  function drawAxisLabels(wallP, lift, A) {
    const u = L.u;
    const y = L.pyBase - lift + (L.phone ? 24 : 44 * u);
    ctx.save();
    ctx.globalAlpha = A;
    ctx.font = font(500, L.fs(24, 13), SANS);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COL.muted;
    ctx.textAlign = 'left';
    ctx.fillText('start', L.px0, y);
    const sw = ctx.measureText('start').width;
    ctx.textAlign = 'right';
    ctx.fillText('end', L.px1, y);
    const ew = ctx.measureText('end').width;
    const arrowA = 1 - smooth(0, 0.6, wallP);
    if (arrowA > 0) {
      const gap = L.phone ? 10 : 20 * u;
      const xa = L.px0 + sw + gap, xb = L.px1 - ew - gap, ah = L.phone ? 5 : 9 * u;
      ctx.globalAlpha = A * arrowA * 0.4;
      ctx.strokeStyle = COL.muted;
      ctx.lineWidth = L.phone ? 1.2 : 2;
      ctx.beginPath();
      ctx.moveTo(xa, y); ctx.lineTo(xb, y);
      ctx.moveTo(xb - ah, y - ah); ctx.lineTo(xb, y); ctx.lineTo(xb - ah, y + ah);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawNeedle(eN, lineA, yV, A) {
    if (lineA <= 0.003) return;
    const u = L.u;
    const trailMax = Math.max(trailFloor, pinD);
    ctx.save();
    ctx.globalAlpha = A * lineA;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (trailMax > 0.002) {
      ctx.strokeStyle = COL.amber;
      ctx.lineWidth = L.phone ? 5 : 11 * u;
      ctx.beginPath();
      const N = Math.max(2, Math.ceil(trailMax * 220));
      for (let i = 0; i <= N; i++) {
        const d = (i / N) * trailMax;
        const x = xD(d, eN), y = yV(curve(d));
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Measured points
    ctx.lineWidth = L.phone ? 2 : 3.5 * u;
    ctx.strokeStyle = COL.amber;
    ctx.fillStyle = COL.bg;
    DATA.depths.forEach((d, i) => {
      if (d > trailMax + 1e-6) return;
      ctx.beginPath();
      ctx.arc(xD(d, eN), yV(DATA.needle[i]), L.phone ? 3.5 : 7 * u, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    });
    // Pin
    const px = xD(pinD, eN), py = yV(curve(pinD));
    ctx.strokeStyle = 'rgba(255, 111, 97, 0.35)';
    ctx.lineWidth = L.phone ? 1.2 : 2;
    ctx.setLineDash(L.phone ? [3, 4] : [6 * u, 7 * u]);
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, L.pyBase); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(px, py, L.phone ? 8 : 15 * u, 0, Math.PI * 2);
    ctx.fillStyle = COL.red;
    ctx.fill();
    ctx.lineWidth = L.phone ? 3 : 5 * u;
    ctx.strokeStyle = COL.bg;
    ctx.stroke();
    ctx.font = font(400, L.phone ? 28 : 54 * u, SANS);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('📌', px + (L.phone ? 6 : 12 * u), py - (L.phone ? 10 : 20 * u));
    ctx.restore();
  }

  // ---------- ask twice ----------
  function buildAsk() {
    const mid = nearestDepth(0.5);
    const fillDoc = (el, row) => {
      el.textContent = '';
      row.forEach((c, i) => {
        const dot = document.createElement('i');
        if (c < DATA.n) dot.className = 'miss';
        dot.title = `${Math.round(DATA.depths[i] * 100)}%: ${c}/${DATA.n}`;
        el.appendChild(dot);
      });
      const pin = document.createElement('span');
      pin.className = 'pin';
      pin.textContent = '📌';
      el.appendChild(pin);
    };
    fillDoc($('doc-once'), DATA.once);
    fillDoc($('doc-twice'), DATA.twice);
    $('score-once').textContent = `${DATA.once[mid]}/${DATA.n}`;
    $('score-twice').textContent = `${DATA.twice[mid]}/${DATA.n}`;
    $('ask-note').textContent = `fact at ${Math.round(DATA.depths[mid] * 100)}% · in my test`;
  }

  // ---------- input ----------
  function pointerGoal(x) {
    return depthAtX(x, easeInOut(anim.needle));
  }
  canvas.addEventListener('pointerdown', e => {
    if (!canDrag()) return;
    const u = L.u;
    if (e.clientY < L.pyTop - 140 * u || e.clientY > L.pyBase + 80 * u) return;
    e.preventDefault();
    touched = true;
    const mode = anim.needle > 0.5 ? 'pin' : 'fact';
    const goal = pointerGoal(e.clientX);
    drag = { mode, id: e.pointerId, goal, t: e.timeStamp, v: 0 };
    if (mode === 'fact') { factTw = null; factVel = 0; } else { pinTw = null; }
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    document.body.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const goal = pointerGoal(e.clientX);
    const dt = Math.max(8, e.timeStamp - drag.t) / 1000;
    drag.v = 0.65 * ((goal - drag.goal) / dt) + 0.35 * drag.v;
    drag.goal = goal;
    drag.t = e.timeStamp;
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.mode === 'fact') {
      const fresh = e.timeStamp - drag.t < 90;
      factVel = fresh ? clamp(drag.v, -3.5, 3.5) : 0;
      factD = drag.goal;
    } else {
      const goal = DATA.depths[nearestDepth(drag.goal)];
      pinTw = tween(pinD, goal, 0.28, easeOutCubic);
      trailFloor = Math.max(trailFloor, drag.goal);
    }
    drag = null;
    document.body.classList.remove('dragging');
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    let handled = true;
    if (k === 'ArrowRight' || k === ' ' || k === 'Spacebar' || k === 'PageDown' || k === 'ArrowDown') next();
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'ArrowUp') prev();
    else if (k === 'Home') replay();
    else if (k === 'End') goTo(LAST);
    else if (k === 'r' || k === 'R') replay();
    else if (k === 'Escape') { if (EMBEDDED) navParent('next'); else handled = false; }
    else handled = false;
    if (handled) {
      e.preventDefault();
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    }
  });

  STEPS.forEach((_, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', `Beat ${i + 1} of ${STEPS.length}`);
    b.addEventListener('click', () => { goTo(i); b.blur(); });
    dotsEl.appendChild(b);
  });
  $('btn-next').addEventListener('click', e => { next(); e.currentTarget.blur(); });
  $('btn-prev').addEventListener('click', e => { prev(); e.currentTarget.blur(); });

  // ---------- run ----------
  let lastTs = 0;
  function frame(ts) {
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 1 / 60;
    lastTs = ts;
    update(dt, performance.now());
    draw(performance.now());
    requestAnimationFrame(frame);
  }

  layout();
  buildBlocks();
  buildAsk();
  syncDots();
  window.addEventListener('resize', layout);
  pourStart = performance.now();
  requestAnimationFrame(frame);
  loadData();

  // For scripted checks: window.__ushape.go(n)
  window.__ushape = { go: goTo, replay, get step() { return step; }, get fact() { return factD; }, get pin() { return pinD; } };
})();
