(() => {
  if (window.self !== window.top) document.body.classList.add('is-embedded');

  const canvas = document.getElementById('tub-canvas');
  const stage = document.getElementById('tub-stage');
  const ctx = canvas.getContext('2d');
  const fillBadge = document.getElementById('fill-badge');
  const tokCountEl = document.getElementById('tok-count');
  const overflowBanner = document.getElementById('overflow-banner');
  const chatFeed = document.getElementById('chat-feed');
  const emptyState = document.getElementById('empty-state');
  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const btnSound = document.getElementById('btn-sound');
  const btnCompact = document.getElementById('btn-compact');
  const btnReset = document.getElementById('btn-reset');
  const btnNextTurn = document.getElementById('btn-next-turn');
  const quickChips = document.getElementById('quick-chips');
  const attachBar = document.getElementById('attach-bar');
  const turnPill = document.getElementById('turn-pill');
  const meterStrip = document.getElementById('meter-strip');
  const resentText = document.getElementById('resent-text');
  const mediaBreakdown = document.getElementById('media-breakdown');
  const segImg = document.getElementById('seg-img');
  const segDepth = document.getElementById('seg-depth');
  const segVid = document.getElementById('seg-vid');
  const segText = document.getElementById('seg-text');
  const segSum = document.getElementById('seg-sum');

  const MAX_TOKENS = 6400;
  const IMG_TOKENS = 258;
  const VID_FRAME_TOKENS = 300; // 1 fps video frame + audio slice (~1,500 tok per 5s clip)

  // Synthesized tactile Web Audio engine (zero external files, offline-ready)
  let audioCtx = null;
  let soundOn = true;
  let lastClackMs = 0;
  let warned60 = false;

  function ensureAudio() {
    if (!soundOn) return null;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch { return null; }
  }

  function playSend() {
    const ac = ensureAudio();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.055);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.07);
    osc.connect(g).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  function playLand(block, fillPct) {
    const now = performance.now();
    if (now - lastClackMs < 48) return;
    lastClackMs = now;
    const ac = ensureAudio();
    if (!ac) return;
    const t = ac.currentTime;
    const baseHz = block.kind === 'summary' ? 660
      : block.kind === 'video' ? 235
      : block.kind === 'image' || block.kind === 'depth' ? 295
      : block.kind === 'ai' ? 420
      : 470;
    const fillBoost = 1 + (Math.min(100, fillPct) / 100) * 0.52;
    const sizeJitter = 0.92 + Math.random() * 0.16;
    const freq = Math.min(1080, baseHz * fillBoost * sizeJitter);

    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = block.kind === 'summary' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.58, t + 0.07);
    g.gain.setValueAtTime(block.kind === 'video' ? 0.085 : 0.068, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.08);
    osc.connect(g).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.085);
  }

  function playCompact() {
    const ac = ensureAudio();
    if (!ac) return;
    const t = ac.currentTime;
    const dur = 0.28;
    const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const noise = ac.createBufferSource();
    noise.buffer = buf;
    const filt = ac.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1400, t);
    filt.frequency.exponentialRampToValueAtTime(340, t + dur);
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.08, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
    noise.connect(filt).connect(ng).connect(ac.destination);
    noise.start(t);
    noise.stop(t + dur);

    [587.33, 880].forEach((hz, idx) => {
      const st = t + 0.24 + idx * 0.09;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, st);
      g.gain.setValueAtTime(0.075, st);
      g.gain.exponentialRampToValueAtTime(0.0008, st + 0.24);
      osc.connect(g).connect(ac.destination);
      osc.start(st);
      osc.stop(st + 0.25);
    });
  }

  function playReset() {
    const ac = ensureAudio();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.16);
    g.gain.setValueAtTime(0.055, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.17);
    osc.connect(g).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  function playWarn() {
    const ac = ensureAudio();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, t);
    osc.frequency.exponentialRampToValueAtTime(125, t + 0.18);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    g.gain.setValueAtTime(0.055, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);
    osc.connect(lp).connect(g).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  function syncSoundBtn() {
    if (!btnSound) return;
    btnSound.textContent = soundOn ? '🔊 Sound' : '🔇 Muted';
    btnSound.classList.toggle('muted', !soundOn);
    btnSound.setAttribute('aria-pressed', String(soundOn));
  }
  syncSoundBtn();

  const KIND_COLORS = {
    image:   { fill: '#0e2438', stroke: '#38bdf8', text: '#e0f2fe', sub: '#7dd3fc', thumbBg: '#081726' },
    depth:   { fill: '#1e1638', stroke: '#a78bfa', text: '#ede9fe', sub: '#c4b5fd', thumbBg: '#120d24' },
    video:   { fill: '#2c210b', stroke: '#ffd45c', text: '#fef9c3', sub: '#ffd45c', thumbBg: '#1b1407' },
    user:    { fill: '#1b3152', stroke: '#60a5fa', text: '#eaf2ff', sub: '#93c5fd', thumbBg: '#10203a' },
    ai:      { fill: '#143126', stroke: '#6fcf97', text: '#e7fff1', sub: '#6fcf97', thumbBg: '#0c2019' },
    summary: { fill: '#0f3830', stroke: '#34d399', text: '#d1fae5', sub: '#6ee7b7', thumbBg: '#0a2520' }
  };

  // Core 1-tap XR glasses scenario presets
  const PRESETS = [
    {
      key: 'desk',
      userText: 'Snap photo of desk — what do I still need to pack?',
      isVideoTurn: false,
      attachments: [
        { kind: 'image', label: 'IMG frame_01', sub: 'desk POV', tokens: IMG_TOKENS },
        { kind: 'depth', label: 'IMG depth_01', sub: 'spatial map', tokens: IMG_TOKENS }
      ],
      tubMedia: [
        { kind: 'image', label: 'IMG frame_01', tokens: IMG_TOKENS },
        { kind: 'depth', label: 'IMG depth_01', tokens: IMG_TOKENS }
      ],
      userTextChips: ['pack?', 'desk'],
      replyText: 'I see your laptop, USB-C dongle, and XR glasses case. Grab your charger.',
      aiTextChips: ['laptop', 'dongle', 'grab charger']
    },
    {
      key: 'kitchen',
      userText: 'Look at kitchen + ask — did I leave the stove or kettle on?',
      isVideoTurn: false,
      attachments: [
        { kind: 'image', label: 'IMG view_02', sub: 'left eye', tokens: IMG_TOKENS },
        { kind: 'image', label: 'IMG view_03', sub: 'right eye', tokens: IMG_TOKENS },
        { kind: 'image', label: 'IMG stove_crop', sub: 'zoomed ROI', tokens: IMG_TOKENS },
        { kind: 'depth', label: 'IMG depth_02', sub: 'counter plane', tokens: IMG_TOKENS }
      ],
      tubMedia: [
        { kind: 'image', label: 'IMG view_02', tokens: IMG_TOKENS },
        { kind: 'image', label: 'IMG view_03', tokens: IMG_TOKENS },
        { kind: 'image', label: 'IMG stove_crop', tokens: IMG_TOKENS },
        { kind: 'depth', label: 'IMG depth_02', tokens: IMG_TOKENS }
      ],
      userTextChips: ['stove', 'on?'],
      replyText: 'All four burners are off and the kettle switch is down.',
      aiTextChips: ['burners off', 'kettle off']
    },
    {
      key: 'room5s',
      userText: 'Stream 5s room clip — where did I drop my keys?',
      isVideoTurn: true,
      attachments: [
        { kind: 'video', label: 'VID clip_5s', sub: '5 keyframes @ 1 fps', tokens: VID_FRAME_TOKENS * 5 },
        { kind: 'image', label: 'IMG key_zoom', sub: 'detected object', tokens: IMG_TOKENS }
      ],
      tubMedia: [
        { kind: 'video', label: 'VID clip_1s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID clip_2s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID clip_3s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID clip_4s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID clip_5s', tokens: VID_FRAME_TOKENS },
        { kind: 'image', label: 'IMG key_zoom', tokens: IMG_TOKENS }
      ],
      userTextChips: ['where', 'keys?'],
      replyText: 'Spotted your keys beside the couch cushion at 0:03 in the clip.',
      aiTextChips: ['keys', 'couch 0:03']
    },
    {
      key: 'walk10s',
      userText: 'Walk to next room (10s video) — read the studio whiteboard',
      isVideoTurn: true,
      attachments: [
        { kind: 'video', label: 'VID walk_10s', sub: '10 keyframes @ 1 fps', tokens: VID_FRAME_TOKENS * 10 },
        { kind: 'depth', label: 'IMG depth_03', sub: 'room mesh', tokens: IMG_TOKENS }
      ],
      tubMedia: [
        { kind: 'video', label: 'VID walk_01s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID walk_02s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID walk_03s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID walk_04s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID walk_05s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID walk_06s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID walk_07s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID walk_08s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID walk_09s', tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: 'VID walk_10s', tokens: VID_FRAME_TOKENS },
        { kind: 'depth', label: 'IMG depth_03', tokens: IMG_TOKENS }
      ],
      userTextChips: ['read', 'board'],
      replyText: 'Whiteboard lists 3 items left. Every past frame is still resent — window overflowing!',
      aiTextChips: ['3 items', 'overflow!']
    }
  ];

  const TEXT_ONLY_PRESET = {
    key: 'textonly',
    userText: 'What time is my Android XR talk?',
    isVideoTurn: false,
    attachments: [],
    tubMedia: [],
    userTextChips: ['time', 'XR talk?'],
    replyText: '2:30 PM on Main Stage. Notice how tiny text tokens are vs camera frames!',
    aiTextChips: ['2:30 PM', 'Main Stage', 'tiny!']
  };

  // State
  let W = 900, H = 680, dpr = 1;
  let tub = { x: 64, y: 74, w: 772, h: 580 };
  let blocks = [];
  let spawnQueue = [];
  let stepIndex = 0;
  let turnNumber = 0;
  let frameCounter = 4;
  let clipCounter = 2;
  let attachMode = 'image'; // 'image' | 'video' | 'text'
  let overflowCount = 0;
  let compactFlash = 0;
  let resentWave = 0;
  let resentTurnCount = 0;
  let pendingTimers = [];
  let pourCursor = 0;

  function clearPendingTimers() {
    for (const id of pendingTimers) clearTimeout(id);
    pendingTimers = [];
  }

  function schedule(fn, ms) {
    const id = setTimeout(() => {
      pendingTimers = pendingTimers.filter(t => t !== id);
      fn();
    }, ms);
    pendingTimers.push(id);
  }

  function getScaleFactor() {
    // Baseline tub is ~940 x 720 at 1920x1036
    const refArea = 940 * 720;
    const area = Math.max(120000, tub.w * tub.h);
    return Math.max(0.58, Math.min(1.18, Math.sqrt(area / refArea)));
  }

  function measureBlock(item) {
    const s = getScaleFactor();
    const cs = getComputedStyle(document.body);
    const monoFont = cs.getPropertyValue('--mono');
    const sansFont = cs.getPropertyValue('--sans');

    if (item.kind === 'video') {
      const h = Math.round(80 * s);
      const fontSize = Math.max(11, Math.round(13.5 * s));
      const pad = Math.max(6, Math.round(h * 0.11));
      const th = h - pad * 2;
      const tw = Math.round(th * 1.05);
      const gap = Math.max(7, Math.round(h * 0.1));
      ctx.font = `700 ${fontSize}px ${monoFont}`;
      const labelW = ctx.measureText(item.label).width;
      const w = Math.round(Math.min(tub.w * 0.38, Math.max(188 * s, pad * 2 + tw + gap + labelW + 8)));
      return { w, h, fontSize };
    }
    if (item.kind === 'image' || item.kind === 'depth') {
      const h = Math.round(74 * s);
      const fontSize = Math.max(11, Math.round(13 * s));
      const pad = Math.max(6, Math.round(h * 0.11));
      const th = h - pad * 2;
      const tw = Math.round(th * 1.05);
      const gap = Math.max(7, Math.round(h * 0.1));
      ctx.font = `700 ${fontSize}px ${monoFont}`;
      const labelW = ctx.measureText(item.label).width;
      const w = Math.round(Math.min(tub.w * 0.36, Math.max(174 * s, pad * 2 + tw + gap + labelW + 8)));
      return { w, h, fontSize };
    }
    if (item.kind === 'summary') {
      const fontSize = Math.max(11, Math.round(13 * s));
      ctx.font = `600 ${fontSize}px ${monoFont}`;
      const labelW = ctx.measureText(item.label).width;
      return {
        w: Math.round(Math.min(tub.w * 0.34, Math.max(146 * s, labelW + 28 * s))),
        h: Math.round(40 * s),
        fontSize
      };
    }
    // Compact text chip (visibly tiny next to image/video placeholder tiles!)
    const fontSize = Math.max(11, Math.round(13 * s));
    ctx.font = `600 ${fontSize}px ${sansFont}`;
    const tw = ctx.measureText(item.label).width;
    return {
      w: Math.round(Math.max(52 * s, Math.min(tub.w * 0.24, tw + 22 * s))),
      h: Math.round(30 * s),
      fontSize
    };
  }

  function resize() {
    const rect = stage.getBoundingClientRect();
    W = Math.max(280, Math.floor(rect.width));
    H = Math.max(260, Math.floor(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padX = Math.max(24, Math.min(62, W * 0.065));
    const topPad = Math.max(56, Math.min(76, H * 0.1));
    const botPad = 22;
    tub = {
      x: padX,
      y: topPad,
      w: W - padX * 2,
      h: H - topPad - botPad
    };
    for (const b of blocks) {
      const dims = measureBlock(b);
      b.w = dims.w;
      b.h = dims.h;
      b.fontSize = dims.fontSize;
      b.x = Math.max(tub.x + 8, Math.min(tub.x + tub.w - b.w - 8, b.x));
      b.y = Math.min(tub.y + tub.h - b.h - 8, b.y);
    }
  }

  function enqueueItems(items, delayMs = 0, stepMs = 58) {
    items.forEach((item, idx) => {
      spawnQueue.push({
        ...item,
        wait: delayMs + idx * stepMs
      });
    });
  }

  function spawnBlock(item) {
    const { w, h, fontSize } = measureBlock(item);
    const usableW = Math.max(40, tub.w - w - 32);
    const sweep = 0.08 + 0.84 * ((pourCursor * 0.6180339887) % 1);
    pourCursor++;
    const x = tub.x + 16 + sweep * usableW;
    const y = Math.max(6, tub.y - h - 10);
    // Gentle arc from left (XR glasses panel) into right tub
    const vx = 85 + (Math.random() - 0.35) * 180;
    const vy = 75 + Math.random() * 80;
    blocks.push({
      x, y, vx, vy, w, h, fontSize,
      rot: (Math.random() - 0.5) * 0.12,
      vrot: (Math.random() - 0.5) * 0.9,
      label: item.label,
      kind: item.kind,
      tokens: item.tokens,
      turn: item.turn,
      alpha: 1,
      scale: 1,
      fading: false,
      erasing: false,
      landed: false,
      age: 0
    });
  }

  function getStats() {
    let imgTok = 0, depthTok = 0, vidTok = 0, textTok = 0, sumTok = 0;
    let imgCnt = 0, depthCnt = 0, vidCnt = 0, textCnt = 0;
    for (const b of blocks) {
      if (b.fading || b.erasing) continue;
      if (b.kind === 'image') { imgTok += b.tokens; imgCnt++; }
      else if (b.kind === 'depth') { depthTok += b.tokens; depthCnt++; }
      else if (b.kind === 'video') { vidTok += b.tokens; vidCnt++; }
      else if (b.kind === 'summary') { sumTok += b.tokens; }
      else { textTok += b.tokens; textCnt++; }
    }
    for (const q of spawnQueue) {
      if (q.kind === 'image') { imgTok += q.tokens; imgCnt++; }
      else if (q.kind === 'depth') { depthTok += q.tokens; depthCnt++; }
      else if (q.kind === 'video') { vidTok += q.tokens; vidCnt++; }
      else if (q.kind === 'summary') { sumTok += q.tokens; }
      else { textTok += q.tokens; textCnt++; }
    }
    const totalTok = imgTok + depthTok + vidTok + textTok + sumTok;
    const pct = Math.min(100, Math.round((totalTok / MAX_TOKENS) * 100));
    return {
      imgTok, depthTok, vidTok, textTok, sumTok,
      imgCnt, depthCnt, vidCnt, textCnt,
      mediaFrames: imgCnt + depthCnt + vidCnt,
      totalTok, pct
    };
  }

  function fmtNum(n) {
    return n.toLocaleString('en-US');
  }

  function updateReadouts() {
    const s = getStats();
    fillBadge.textContent = `${s.pct}% full`;
    fillBadge.classList.toggle('warn', s.pct >= 40 && s.pct < 60);
    fillBadge.classList.toggle('danger', s.pct >= 60);

    turnPill.textContent = `Turn ${turnNumber}`;
    tokCountEl.textContent = `${fmtNum(s.totalTok)} / ${fmtNum(MAX_TOKENS)} tok · ${s.mediaFrames} frame${s.mediaFrames === 1 ? '' : 's'}`;
    mediaBreakdown.textContent = `${s.imgCnt} img · ${s.depthCnt} depth · ${s.vidCnt} vid · ${s.textCnt} text`;

    if (resentTurnCount > 1 && s.totalTok > 0) {
      resentText.innerHTML = `Resending Turns 1–${turnNumber}: <strong>${fmtNum(s.totalTok)}</strong> / ${fmtNum(MAX_TOKENS)} tok`;
    } else {
      resentText.innerHTML = `Resent every turn: <strong>${fmtNum(s.totalTok)}</strong> / ${fmtNum(MAX_TOKENS)} tok`;
    }

    // Meter bar segments (GPU-composited translateX + scaleX, zero layout thrash)
    const denom = Math.max(MAX_TOKENS, s.totalTok);
    const ratios = [
      [segImg, s.imgTok / denom],
      [segDepth, s.depthTok / denom],
      [segVid, s.vidTok / denom],
      [segText, s.textTok / denom],
      [segSum, s.sumTok / denom]
    ];
    let offsetPct = 0;
    for (const [el, ratio] of ratios) {
      const clamped = Math.max(0, Math.min(1, ratio));
      el.style.transform = `translateX(${offsetPct.toFixed(3)}%) scaleX(${clamped.toFixed(4)})`;
      offsetPct += clamped * 100;
    }

    overflowBanner.classList.toggle('show', s.pct >= 96 || overflowCount > 0);
  }

  function triggerResentPulse() {
    const activeCount = blocks.filter(b => !b.fading && !b.erasing).length;
    if (activeCount === 0) return;
    resentWave = 1.0;
    resentTurnCount = turnNumber;
    meterStrip.classList.add('pulse');
    schedule(() => meterStrip.classList.remove('pulse'), 520);
  }

  // Inline SVG thumbnails for chat bubbles (100% offline, crisp at any DPI)
  function makeThumbSvg(kind) {
    if (kind === 'video') {
      return `<svg class="media-thumb" viewBox="0 0 44 30" aria-hidden="true">
        <rect x="0.5" y="0.5" width="43" height="29" rx="5" fill="#1c1406" stroke="#ffd45c" stroke-opacity="0.7"/>
        <rect x="4" y="3" width="4" height="2.5" rx="0.8" fill="#ffd45c" fill-opacity="0.45"/>
        <rect x="12" y="3" width="4" height="2.5" rx="0.8" fill="#ffd45c" fill-opacity="0.45"/>
        <rect x="20" y="3" width="4" height="2.5" rx="0.8" fill="#ffd45c" fill-opacity="0.45"/>
        <rect x="28" y="3" width="4" height="2.5" rx="0.8" fill="#ffd45c" fill-opacity="0.45"/>
        <rect x="36" y="3" width="4" height="2.5" rx="0.8" fill="#ffd45c" fill-opacity="0.45"/>
        <rect x="4" y="24.5" width="4" height="2.5" rx="0.8" fill="#ffd45c" fill-opacity="0.45"/>
        <rect x="12" y="24.5" width="4" height="2.5" rx="0.8" fill="#ffd45c" fill-opacity="0.45"/>
        <rect x="20" y="24.5" width="4" height="2.5" rx="0.8" fill="#ffd45c" fill-opacity="0.45"/>
        <rect x="28" y="24.5" width="4" height="2.5" rx="0.8" fill="#ffd45c" fill-opacity="0.45"/>
        <rect x="36" y="24.5" width="4" height="2.5" rx="0.8" fill="#ffd45c" fill-opacity="0.45"/>
        <circle cx="9" cy="11" r="2.2" fill="#ff6f61"/>
        <polygon points="19,10 28,15 19,20" fill="#ffd45c"/>
      </svg>`;
    }
    if (kind === 'depth') {
      return `<svg class="media-thumb" viewBox="0 0 44 30" aria-hidden="true">
        <rect x="0.5" y="0.5" width="43" height="29" rx="5" fill="#150e29" stroke="#a78bfa" stroke-opacity="0.7"/>
        <path d="M6 23 L16 11 L28 11 L38 23 Z" fill="none" stroke="#a78bfa" stroke-width="1.3" stroke-opacity="0.7"/>
        <line x1="22" y1="7" x2="22" y2="23" stroke="#c4b5fd" stroke-width="1.1" stroke-dasharray="2 2"/>
        <line x1="11" y1="17" x2="33" y2="17" stroke="#c4b5fd" stroke-width="1.1" stroke-opacity="0.6"/>
        <circle cx="22" cy="15" r="3.2" fill="#a78bfa" fill-opacity="0.35" stroke="#ede9fe" stroke-width="1.2"/>
      </svg>`;
    }
    return `<svg class="media-thumb" viewBox="0 0 44 30" aria-hidden="true">
      <rect x="0.5" y="0.5" width="43" height="29" rx="5" fill="#081a2b" stroke="#38bdf8" stroke-opacity="0.7"/>
      <circle cx="13" cy="10" r="3" fill="#ffd45c"/>
      <path d="M4 25 L16 13 L25 21 L31 15 L40 25 Z" fill="#38bdf8" fill-opacity="0.4" stroke="#7dd3fc" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M5 9 V5 H9 M35 5 H39 V9" fill="none" stroke="#7dd3fc" stroke-width="1.2" stroke-opacity="0.7"/>
    </svg>`;
  }

  function appendChatBubble({ role, text, attachments = [], tokenAdded = 0, isVideoTurn = false, turnTag = 0 }) {
    if (emptyState) emptyState.style.display = 'none';
    const wrap = document.createElement('div');
    wrap.className = `msg ${role === 'ai' ? 'ai' : 'user'}${isVideoTurn ? ' video-turn' : ''}`;

    const roleEl = document.createElement('span');
    roleEl.className = 'msg-role';
    roleEl.textContent = role === 'ai'
      ? `XR Assistant · T${turnTag}`
      : `You · XR Glasses · T${turnTag}`;

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';

    if (attachments.length > 0) {
      const strip = document.createElement('div');
      strip.className = 'media-strip';
      attachments.forEach(att => {
        const card = document.createElement('div');
        card.className = `media-card kind-${att.kind}`;
        card.innerHTML = `
          ${makeThumbSvg(att.kind)}
          <div class="media-info">
            <span class="media-name">${att.label}</span>
            <span class="media-tok">${att.sub ? `${att.sub} · ` : ''}+${fmtNum(att.tokens)} tok</span>
          </div>
        `;
        strip.appendChild(card);
      });
      bubble.appendChild(strip);
    }

    const textEl = document.createElement('div');
    textEl.textContent = text;
    bubble.appendChild(textEl);

    const metaEl = document.createElement('span');
    metaEl.className = 'msg-meta';
    metaEl.textContent = tokenAdded > 0
      ? `+${fmtNum(tokenAdded)} tok poured into Context Window`
      : 'command';

    wrap.appendChild(roleEl);
    wrap.appendChild(bubble);
    wrap.appendChild(metaEl);
    chatFeed.appendChild(wrap);
    chatFeed.scrollTop = chatFeed.scrollHeight;
  }

  function appendSystemNote(text) {
    if (emptyState) emptyState.style.display = 'none';
    const note = document.createElement('div');
    note.className = 'msg system-note';
    note.textContent = text;
    chatFeed.appendChild(note);
    chatFeed.scrollTop = chatFeed.scrollHeight;
  }

  function tokenizeShort(text, maxChips = 4) {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const chips = [];
    for (let i = 0; i < words.length && chips.length < maxChips; i++) {
      chips.push(words[i].slice(0, 12));
    }
    return chips;
  }

  function runStructuredTurn(spec) {
    playSend();
    turnNumber++;
    triggerResentPulse();

    const textTokPerChip = 3;
    const mediaTokSum = spec.tubMedia.reduce((a, m) => a + m.tokens, 0);
    const userTextItems = spec.userTextChips.map(label => ({
      kind: 'user',
      label,
      tokens: textTokPerChip,
      turn: turnNumber
    }));
    const userTotalTok = mediaTokSum + userTextItems.reduce((a, i) => a + i.tokens, 0);

    appendChatBubble({
      role: 'user',
      text: spec.userText,
      attachments: spec.attachments,
      tokenAdded: userTotalTok,
      isVideoTurn: spec.isVideoTurn,
      turnTag: turnNumber
    });

    const mediaItems = spec.tubMedia.map(m => ({ ...m, turn: turnNumber }));
    enqueueItems([...mediaItems, ...userTextItems], 0, mediaItems.length >= 6 ? 48 : 72);

    const thisTurn = turnNumber;
    const replyDelay = Math.min(760, Math.max(280, mediaItems.length * 52 + 160));
    schedule(() => {
      const aiItems = spec.aiTextChips.map(label => ({
        kind: 'ai',
        label,
        tokens: 4,
        turn: thisTurn
      }));
      const aiTok = aiItems.reduce((a, i) => a + i.tokens, 0);
      appendChatBubble({
        role: 'ai',
        text: spec.replyText,
        attachments: [],
        tokenAdded: aiTok,
        isVideoTurn: false,
        turnTag: thisTurn
      });
      enqueueItems(aiItems, 0, 52);
    }, replyDelay);

    updateReadouts();
  }

  function makeExtraTurn() {
    const id = String(frameCounter++).padStart(2, '0');
    const cId = String(clipCounter++).padStart(2, '0');
    if (turnNumber % 2 === 0) {
      return {
        userText: `Capture XR view #${id} — identify nearby objects`,
        isVideoTurn: false,
        attachments: [
          { kind: 'image', label: `IMG frame_${id}`, sub: 'live camera', tokens: IMG_TOKENS },
          { kind: 'depth', label: `IMG depth_${id}`, sub: 'LiDAR mesh', tokens: IMG_TOKENS }
        ],
        tubMedia: [
          { kind: 'image', label: `IMG frame_${id}`, tokens: IMG_TOKENS },
          { kind: 'depth', label: `IMG depth_${id}`, tokens: IMG_TOKENS }
        ],
        userTextChips: ['identify', 'objects'],
        replyText: `Tagged 4 surfaces in frame_${id}. Previous frames are still inside the window.`,
        aiTextChips: ['4 surfaces', 'tagged']
      };
    }
    return {
      userText: `Stream 3s XR clip #${cId} — track what changed`,
      isVideoTurn: true,
      attachments: [
        { kind: 'video', label: `VID clip_${cId}`, sub: '3 keyframes @ 1 fps', tokens: VID_FRAME_TOKENS * 3 }
      ],
      tubMedia: [
        { kind: 'video', label: `VID c${cId}_1s`, tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: `VID c${cId}_2s`, tokens: VID_FRAME_TOKENS },
        { kind: 'video', label: `VID c${cId}_3s`, tokens: VID_FRAME_TOKENS }
      ],
      userTextChips: ['track', 'changes'],
      replyText: `Compared clip_${cId} against full resent history — 900 more video tokens added.`,
      aiTextChips: ['compared', '+900 tok']
    };
  }

  function triggerCustomMessage(text) {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (/^\/compact\b/i.test(trimmed)) {
      doCompact(true);
      return;
    }
    if (/^\/(clear|reset|new)\b/i.test(trimmed)) {
      doReset();
      return;
    }

    const id = String(frameCounter++).padStart(2, '0');
    const cId = String(clipCounter++).padStart(2, '0');
    let attachments = [];
    let tubMedia = [];
    let isVideoTurn = false;

    if (attachMode === 'video') {
      isVideoTurn = true;
      attachments = [
        { kind: 'video', label: `VID clip_${cId}`, sub: '5 keyframes @ 1 fps', tokens: VID_FRAME_TOKENS * 5 }
      ];
      tubMedia = [1, 2, 3, 4, 5].map(s => ({
        kind: 'video',
        label: `VID c${cId}_${s}s`,
        tokens: VID_FRAME_TOKENS
      }));
    } else if (attachMode === 'image') {
      attachments = [
        { kind: 'image', label: `IMG frame_${id}`, sub: 'XR camera POV', tokens: IMG_TOKENS }
      ];
      tubMedia = [
        { kind: 'image', label: `IMG frame_${id}`, tokens: IMG_TOKENS }
      ];
    }

    const replyText = attachMode === 'video'
      ? `Processed "${trimmed.slice(0, 32)}${trimmed.length > 32 ? '…' : ''}" with 5 video keyframes (+1,500 tok) plus all prior turns.`
      : attachMode === 'image'
        ? `Analyzed IMG frame_${id} (+258 tok) for "${trimmed.slice(0, 32)}${trimmed.length > 32 ? '…' : ''}".`
        : `Replied to "${trimmed.slice(0, 36)}${trimmed.length > 36 ? '…' : ''}" — pure text barely dents the context window.`;

    runStructuredTurn({
      userText: trimmed,
      isVideoTurn,
      attachments,
      tubMedia,
      userTextChips: tokenizeShort(trimmed, 3),
      replyText,
      aiTextChips: attachMode === 'video' ? ['analyzed', '5 frames'] : attachMode === 'image' ? ['analyzed', `frame_${id}`] : ['text reply', 'tiny']
    });
  }

  function triggerPresetByKey(key) {
    if (key === '/compact') {
      doCompact(true);
      return;
    }
    if (key === 'textonly') {
      runStructuredTurn(TEXT_ONLY_PRESET);
      return;
    }
    const preset = PRESETS.find(p => p.key === key);
    if (!preset) return;
    const idx = PRESETS.indexOf(preset);
    stepIndex = Math.max(stepIndex, idx + 1);
    runStructuredTurn(preset);
  }

  function stepNextTurn() {
    if (stepIndex < PRESETS.length) {
      const preset = PRESETS[stepIndex];
      stepIndex++;
      runStructuredTurn(preset);
    } else {
      runStructuredTurn(makeExtraTurn());
    }
  }

  function doCompact(showCommandBubble = true) {
    const active = blocks.filter(b => !b.fading && !b.erasing);
    if (!active.length && !spawnQueue.length) {
      appendSystemNote('Nothing to compact yet — snap a photo or stream a clip first.');
      return;
    }
    const beforeStats = getStats();
    clearPendingTimers();
    spawnQueue = [];
    overflowCount = 0;
    warned60 = false;
    compactFlash = 1;
    playCompact();

    if (showCommandBubble) {
      appendChatBubble({
        role: 'user',
        text: '/compact — drop raw video/image frames, keep compact scene summary',
        attachments: [],
        tokenAdded: 0,
        turnTag: turnNumber
      });
    }

    // Keep the 2 most recent frames/blocks; erase all older frames visibly
    const keepCount = active.length > 4 ? 2 : 0;
    const eraseCount = Math.max(0, active.length - keepCount);
    const toErase = active.slice(0, eraseCount);
    toErase.forEach((b, idx) => {
      b.erasing = true;
      b.eraseDelay = Math.min(0.2, idx * 0.006);
      b.vy = -(45 + Math.random() * 70);
      b.vx = (Math.random() - 0.5) * 100;
    });

    const summaryItems = [
      { kind: 'summary', label: 'SUM scene_graph', tokens: 64, turn: turnNumber },
      { kind: 'summary', label: 'SUM object_locs', tokens: 48, turn: turnNumber },
      { kind: 'summary', label: 'SUM task_state', tokens: 42, turn: turnNumber }
    ];
    enqueueItems(summaryItems, 240, 70);

    schedule(() => {
      const afterStats = getStats();
      appendSystemNote(
        `Compacted — evicted ${eraseCount} raw frames & tokens into 3 scene-graph summaries (${beforeStats.pct}% → ${afterStats.pct}%)`
      );
    }, 460);
    updateReadouts();
  }

  function doReset() {
    playReset();
    clearPendingTimers();
    spawnQueue = [];
    blocks = [];
    stepIndex = 0;
    turnNumber = 0;
    frameCounter = 4;
    clipCounter = 2;
    overflowCount = 0;
    warned60 = false;
    resentWave = 0;
    resentTurnCount = 0;
    pourCursor = 0;
    chatFeed.innerHTML = '';
    if (emptyState) {
      emptyState.style.display = '';
      chatFeed.appendChild(emptyState);
    }
    updateReadouts();
  }

  // Wire controls
  if (btnSound) {
    btnSound.addEventListener('click', () => {
      soundOn = !soundOn;
      syncSoundBtn();
      if (soundOn) playSend();
    });
  }

  btnNextTurn.addEventListener('click', stepNextTurn);
  btnCompact.addEventListener('click', () => doCompact(true));
  btnReset.addEventListener('click', doReset);

  quickChips.addEventListener('click', e => {
    const btn = e.target.closest('button[data-prompt]');
    if (!btn) return;
    triggerPresetByKey(btn.dataset.prompt);
  });

  attachBar.addEventListener('click', e => {
    const btn = e.target.closest('button[data-attach]');
    if (!btn) return;
    attachMode = btn.dataset.attach;
    attachBar.querySelectorAll('.attach-opt').forEach(opt => {
      const active = opt === btn;
      opt.classList.toggle('active', active);
      opt.setAttribute('aria-pressed', String(active));
    });
  });

  chatForm.addEventListener('submit', e => {
    e.preventDefault();
    const val = chatInput.value.trim();
    if (!val) return;
    chatInput.value = '';
    triggerCustomMessage(val);
  });

  window.addEventListener('keydown', e => {
    if (document.activeElement === chatInput) {
      if (e.key === 'Escape') chatInput.blur();
      return;
    }
    if (e.key === ' ' || e.key === 'ArrowRight') {
      if (stepIndex < PRESETS.length) {
        e.preventDefault();
        stepNextTurn();
      } else if (window.self !== window.top && e.key === 'ArrowRight') {
        window.parent.postMessage({ type: 'deck-nav', dir: 'next' }, '*');
      } else if (e.key === ' ') {
        e.preventDefault();
        stepNextTurn();
      }
    } else if (e.key === 'ArrowLeft' && window.self !== window.top) {
      window.parent.postMessage({ type: 'deck-nav', dir: 'prev' }, '*');
    } else if (e.key === 'c' || e.key === 'C') {
      doCompact(true);
    } else if (e.key === 'm' || e.key === 'M') {
      soundOn = !soundOn;
      syncSoundBtn();
      if (soundOn) playSend();
    } else if (e.key === 'r' || e.key === 'R') {
      doReset();
    } else if (e.key === 'Escape' && window.self !== window.top) {
      window.parent.postMessage({ type: 'deck-nav', dir: 'next' }, '*');
    }
  });

  // Physics loop (60fps, gravity + AABB separation)
  const GRAVITY = 1320;
  let lastTs = 0;

  function stepPhysics(dt) {
    if (spawnQueue.length) {
      const next = [];
      for (const item of spawnQueue) {
        item.wait -= dt * 1000;
        if (item.wait <= 0) spawnBlock(item);
        else next.push(item);
      }
      spawnQueue = next;
    }

    const leftWall = tub.x + 8;
    const rightWall = tub.x + tub.w - 8;
    const floor = tub.y + tub.h - 8;

    for (const b of blocks) {
      b.age += dt;
      if (b.erasing) {
        if (b.eraseDelay > 0) { b.eraseDelay -= dt; continue; }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.scale = Math.max(0.1, (b.scale || 1) - dt * 2.6);
        b.alpha -= dt * 3.1;
        continue;
      }
      if (b.fading) {
        b.alpha -= dt * 1.8;
        b.y += 24 * dt;
        continue;
      }
      b.vy += GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= Math.pow(0.28, dt);
      b.rot += b.vrot * dt;
      b.vrot *= Math.pow(0.08, dt);
      b.rot *= Math.pow(0.05, dt);

      if (b.x < leftWall) {
        b.x = leftWall;
        b.vx = Math.abs(b.vx) * 0.3;
      } else if (b.x + b.w > rightWall) {
        b.x = rightWall - b.w;
        b.vx = -Math.abs(b.vx) * 0.3;
      }
      if (b.y + b.h > floor) {
        b.y = floor - b.h;
        if (!b.landed && b.vy > 110) {
          b.landed = true;
          playLand(b, getStats().pct);
        }
        if (Math.abs(b.vy) < 42) b.vy = 0;
        else b.vy = -b.vy * 0.14;
        b.vx *= 0.82;
      }
    }

    const active = blocks.filter(b => !b.fading && !b.erasing);
    const pad = 5;
    for (let iter = 0; iter < 6; iter++) {
      for (let i = 0; i < active.length; i++) {
        const a = active[i];
        for (let j = i + 1; j < active.length; j++) {
          const b = active[j];
          const overlapX = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x);
          const overlapY = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y);
          if (overlapX > 0 && overlapY > 0) {
            if (overlapY <= overlapX) {
              const top = a.y < b.y ? a : b;
              const bot = a.y < b.y ? b : a;
              if (!top.landed && top.vy > 120) {
                top.landed = true;
                playLand(top, getStats().pct);
              }
              top.y -= overlapY * 0.86;
              bot.y += overlapY * 0.14;
              if (top.vy > 0) top.vy = bot.vy * 0.25;
              const dx = (top.x + top.w * 0.5) - (bot.x + bot.w * 0.5);
              if (Math.abs(dx) > Math.min(top.w, bot.w) * 0.15 && Math.abs(top.vx) < 95) {
                top.vx += (dx >= 0 ? 1 : -1) * 95 * dt;
              }
            } else {
              const push = overlapX * 0.54;
              if (a.x < b.x) {
                a.x -= push;
                b.x += push;
              } else {
                a.x += push;
                b.x -= push;
              }
              const avgVx = (a.vx + b.vx) * 0.35;
              a.vx = avgVx;
              b.vx = avgVx;
            }
            a.x = Math.max(leftWall, Math.min(rightWall - a.w, a.x));
            b.x = Math.max(leftWall, Math.min(rightWall - b.w, b.x));
            if (a.y + a.h > floor) a.y = floor - a.h;
            if (b.y + b.h > floor) b.y = floor - b.h;
          }
        }
      }
    }

    const stats = getStats();
    if (stats.pct >= 60 && !warned60) {
      warned60 = true;
      playWarn();
    }
    // Evict oldest frames when genuinely over capacity
    if (stats.totalTok > MAX_TOKENS + 280 && active.length > 8) {
      const oldest = active[0];
      if (oldest && !oldest.fading) {
        oldest.fading = true;
        overflowCount++;
      }
    }
    blocks = blocks.filter(b => b.alpha > 0.02);
    if (compactFlash > 0) compactFlash = Math.max(0, compactFlash - dt * 2.2);
    if (resentWave > 0) resentWave = Math.max(0, resentWave - dt * 1.45);
    updateReadouts();
  }

  function roundRectPath(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  // Draw crisp vector Image / Depth / Video placeholder tile on canvas
  function drawMediaTile(b, pal, monoFont, sansFont) {
    const hw = b.w / 2;
    const hh = b.h / 2;

    roundRectPath(-hw, -hh, b.w, b.h, 10);
    ctx.fillStyle = pal.fill;
    ctx.fill();
    ctx.strokeStyle = pal.stroke;
    ctx.lineWidth = b.kind === 'video' ? 1.8 : 1.5;
    ctx.stroke();

    // Inner thumbnail viewfinder on the left of the card
    const pad = Math.max(6, Math.round(b.h * 0.11));
    const th = b.h - pad * 2;
    const tw = Math.round(th * 1.05);
    const tx = -hw + pad;
    const ty = -hh + pad;

    roundRectPath(tx, ty, tw, th, 6);
    ctx.fillStyle = pal.thumbBg;
    ctx.fill();
    ctx.strokeStyle = pal.stroke;
    ctx.globalAlpha *= 0.55;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = Math.max(0, Math.min(1, b.alpha));

    if (b.kind === 'image') {
      // Sun + mountain peaks + viewfinder brackets
      ctx.fillStyle = '#ffd45c';
      ctx.beginPath();
      ctx.arc(tx + tw * 0.3, ty + th * 0.32, Math.max(2.5, th * 0.1), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(56, 189, 248, 0.38)';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(tx + 4, ty + th - 4);
      ctx.lineTo(tx + tw * 0.38, ty + th * 0.44);
      ctx.lineTo(tx + tw * 0.62, ty + th * 0.72);
      ctx.lineTo(tx + tw * 0.76, ty + th * 0.54);
      ctx.lineTo(tx + tw - 4, ty + th - 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (b.kind === 'depth') {
      // Perspective wireframe plane + center depth node
      ctx.strokeStyle = 'rgba(196, 181, 253, 0.75)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(tx + 5, ty + th - 5);
      ctx.lineTo(tx + tw * 0.32, ty + th * 0.28);
      ctx.lineTo(tx + tw * 0.68, ty + th * 0.28);
      ctx.lineTo(tx + tw - 5, ty + th - 5);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(tx + tw * 0.18, ty + th * 0.62);
      ctx.lineTo(tx + tw * 0.82, ty + th * 0.62);
      ctx.moveTo(tx + tw * 0.5, ty + th * 0.28);
      ctx.lineTo(tx + tw * 0.5, ty + th - 5);
      ctx.stroke();
      ctx.fillStyle = '#a78bfa';
      ctx.beginPath();
      ctx.arc(tx + tw * 0.5, ty + th * 0.55, Math.max(2.6, th * 0.09), 0, Math.PI * 2);
      ctx.fill();
    } else if (b.kind === 'video') {
      // Filmstrip sprockets + REC dot + play triangle
      ctx.fillStyle = 'rgba(255, 212, 92, 0.45)';
      const holeCount = 4;
      const holeGap = (tw - 10) / holeCount;
      for (let i = 0; i < holeCount; i++) {
        ctx.fillRect(tx + 5 + i * holeGap, ty + 3, Math.max(3, holeGap * 0.55), 2.5);
        ctx.fillRect(tx + 5 + i * holeGap, ty + th - 5.5, Math.max(3, holeGap * 0.55), 2.5);
      }
      ctx.fillStyle = '#ff6f61';
      ctx.beginPath();
      ctx.arc(tx + 9, ty + 11, 2.5, 0, Math.PI * 2);
      ctx.fill();

      const cx = tx + tw * 0.52;
      const cy = ty + th * 0.52;
      const pr = Math.max(5, th * 0.2);
      ctx.fillStyle = '#ffd45c';
      ctx.beginPath();
      ctx.moveTo(cx - pr * 0.6, cy - pr * 0.8);
      ctx.lineTo(cx + pr, cy);
      ctx.lineTo(cx - pr * 0.6, cy + pr * 0.8);
      ctx.closePath();
      ctx.fill();
    }

    // Text column on right of thumbnail
    const textX = tx + tw + Math.max(7, Math.round(b.h * 0.1));
    const maxTextW = Math.max(24, hw - pad - textX);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    // Label
    ctx.fillStyle = pal.text;
    ctx.font = `700 ${b.fontSize}px ${monoFont}`;
    ctx.fillText(b.label, textX, -hh + b.h * 0.35, maxTextW);

    // Token pill
    const subSize = Math.max(10, Math.round(b.fontSize * 0.82));
    ctx.fillStyle = pal.sub;
    ctx.font = `600 ${subSize}px ${monoFont}`;
    ctx.fillText(`${b.tokens} tok`, textX, -hh + b.h * 0.7, Math.max(20, maxTextW - 22));

    // Subtle turn stamp in bottom-right corner (shows Turn 1..N history!)
    if (b.turn) {
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(244, 244, 245, 0.45)';
      ctx.font = `600 ${Math.max(9.5, Math.round(subSize * 0.9))}px ${monoFont}`;
      ctx.fillText(`T${b.turn}`, hw - pad, -hh + b.h * 0.7);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const stats = getStats();
    const cs = getComputedStyle(document.body);
    const sansFont = cs.getPropertyValue('--sans');
    const monoFont = cs.getPropertyValue('--mono');

    // Pouring guide arrow from LEFT (XR Glasses) into top of RIGHT tub
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 212, 92, 0.25)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(8, tub.y - 26);
    ctx.quadraticCurveTo(tub.x + tub.w * 0.22, tub.y - 38, tub.x + tub.w * 0.32, tub.y - 4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255, 212, 92, 0.65)';
    ctx.font = `600 12.5px ${sansFont}`;
    ctx.textAlign = 'left';
    ctx.fillText('↘ frames & clips pouring from XR glasses', 16, tub.y - 33);
    ctx.restore();

    // Tub interior backdrop + zone tints
    const r = 16;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tub.x, tub.y);
    ctx.lineTo(tub.x, tub.y + tub.h - r);
    ctx.quadraticCurveTo(tub.x, tub.y + tub.h, tub.x + r, tub.y + tub.h);
    ctx.lineTo(tub.x + tub.w - r, tub.y + tub.h);
    ctx.quadraticCurveTo(tub.x + tub.w, tub.y + tub.h, tub.x + tub.w, tub.y + tub.h - r);
    ctx.lineTo(tub.x + tub.w, tub.y);
    ctx.closePath();
    ctx.fillStyle = '#0a0a0d';
    ctx.fill();
    ctx.clip();

    const y40 = tub.y + tub.h * 0.60;
    const y60 = tub.y + tub.h * 0.40;
    ctx.fillStyle = 'rgba(255, 111, 97, 0.055)';
    ctx.fillRect(tub.x, tub.y, tub.w, y60 - tub.y);
    ctx.fillStyle = 'rgba(255, 212, 92, 0.04)';
    ctx.fillRect(tub.x, y60, tub.w, y40 - y60);

    if (compactFlash > 0) {
      ctx.fillStyle = `rgba(52, 211, 153, ${(compactFlash * 0.15).toFixed(3)})`;
      ctx.fillRect(tub.x, tub.y, tub.w, tub.h);
    }

    const drawGuide = (y, label, color) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(tub.x + 12, y);
      ctx.lineTo(tub.x + tub.w - 12, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.font = `600 12.5px ${monoFont}`;
      ctx.textAlign = 'right';
      ctx.fillText(label, tub.x + tub.w - 16, y - 7);
      ctx.restore();
    };
    drawGuide(y40, '40% · getting crowded', 'rgba(255, 212, 92, 0.62)');
    drawGuide(y60, '60% · quality drops', 'rgba(255, 111, 97, 0.7)');

    if (!blocks.length && !spawnQueue.length) {
      ctx.fillStyle = 'rgba(161, 161, 170, 0.5)';
      ctx.font = `600 18px ${sansFont}`;
      ctx.textAlign = 'center';
      ctx.fillText('Empty multimodal context window', tub.x + tub.w / 2, tub.y + tub.h * 0.49);
      ctx.fillStyle = 'rgba(161, 161, 170, 0.34)';
      ctx.font = `500 13.5px ${monoFont}`;
      ctx.fillText('1 image ≈ 258 tok · 5s video ≈ 1,500 tok · text ≈ 10 tok', tub.x + tub.w / 2, tub.y + tub.h * 0.545);
    }
    ctx.restore();

    // Draw falling, stacked, and dissolving blocks
    for (const b of blocks) {
      const pal = b.erasing
        ? { fill: '#35181b', stroke: '#ff6f61', text: '#ffb4ac', sub: '#ff8a80', thumbBg: '#230e10' }
        : (KIND_COLORS[b.kind] || KIND_COLORS.user);
      const sc = b.scale || 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, b.alpha));
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.rotate(b.rot);
      ctx.scale(sc, sc);

      if (b.kind === 'image' || b.kind === 'depth' || b.kind === 'video') {
        drawMediaTile(b, pal, monoFont, sansFont);
      } else {
        roundRectPath(-b.w / 2, -b.h / 2, b.w, b.h, 7);
        ctx.fillStyle = pal.fill;
        ctx.fill();
        ctx.strokeStyle = pal.stroke;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = pal.text;
        ctx.font = `600 ${b.fontSize}px ${b.kind === 'summary' ? monoFont : sansFont}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label, 0, 0.5);
      }
      ctx.restore();
    }

    // Golden "resent history" scanline sweep over the tub when a new turn re-ingests all past turns
    if (resentWave > 0) {
      const progress = 1 - resentWave;
      const scanY = tub.y + progress * tub.h;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(tub.x, tub.y);
      ctx.lineTo(tub.x, tub.y + tub.h - r);
      ctx.quadraticCurveTo(tub.x, tub.y + tub.h, tub.x + r, tub.y + tub.h);
      ctx.lineTo(tub.x + tub.w - r, tub.y + tub.h);
      ctx.quadraticCurveTo(tub.x + tub.w, tub.y + tub.h, tub.x + tub.w, tub.y + tub.h - r);
      ctx.lineTo(tub.x + tub.w, tub.y);
      ctx.closePath();
      ctx.clip();

      const grad = ctx.createLinearGradient(0, scanY - 65, 0, scanY + 18);
      grad.addColorStop(0, 'rgba(255, 212, 92, 0)');
      grad.addColorStop(0.75, `rgba(255, 212, 92, ${(resentWave * 0.22).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 212, 92, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(tub.x, scanY - 65, tub.w, 85);

      ctx.strokeStyle = `rgba(255, 212, 92, ${(resentWave * 0.72).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tub.x + 8, scanY);
      ctx.lineTo(tub.x + tub.w - 8, scanY);
      ctx.stroke();
      ctx.restore();
    }

    // Open-top U-shaped glass tub walls
    ctx.save();
    ctx.strokeStyle = stats.pct >= 60
      ? 'rgba(255, 111, 97, 0.78)'
      : stats.pct >= 40
        ? 'rgba(255, 212, 92, 0.72)'
        : 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tub.x, tub.y);
    ctx.lineTo(tub.x, tub.y + tub.h - r);
    ctx.quadraticCurveTo(tub.x, tub.y + tub.h, tub.x + r, tub.y + tub.h);
    ctx.lineTo(tub.x + tub.w - r, tub.y + tub.h);
    ctx.quadraticCurveTo(tub.x + tub.w, tub.y + tub.h, tub.x + tub.w, tub.y + tub.h - r);
    ctx.lineTo(tub.x + tub.w, tub.y);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(tub.x - 10, tub.y);
    ctx.lineTo(tub.x + 2, tub.y);
    ctx.moveTo(tub.x + tub.w - 2, tub.y);
    ctx.lineTo(tub.x + tub.w + 10, tub.y);
    ctx.stroke();

    ctx.fillStyle = 'rgba(161, 161, 170, 0.6)';
    ctx.font = `600 12px ${monoFont}`;
    ctx.textAlign = 'left';
    ctx.fillText('100% LIMIT · 6,400 TOK', tub.x + 14, tub.y + 18);
    ctx.restore();
  }

  function loop(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.035, (ts - lastTs) / 1000);
    lastTs = ts;
    stepPhysics(dt);
    draw();
    requestAnimationFrame(loop);
  }

  resize();
  window.addEventListener('resize', resize);
  updateReadouts();
  requestAnimationFrame(loop);
})();
