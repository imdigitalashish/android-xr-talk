// You Draw It: Bet on Einstein. Draw a guess of how accuracy falls with context length, then reveal NoLiMa.
// Curve numbers come from ./data.js (NoLiMa README). Turn markers come from ../data/codex-sessions.json (measured).
import { NOLIMA, NOLIMA_LENGTHS, MCP_GITHUB_TOKENS } from './data.js';

if (window.self !== window.top) document.documentElement.classList.add('is-embedded');

const OCT = NOLIMA_LENGTHS.length - 1; // 1K → 128K = 7 doublings, evenly spaced on screen
const SPS = 20;                         // drawing samples per doubling
const N = OCT * SPS;
const LEN = NOLIMA_LENGTHS.map(n => `${n / 1000}K`);
const ORDER = ['gpt-4.1', 'gemini-2.0-flash', 'gpt-4o', 'claude-3.5-sonnet', 'llama-4-scout'];
const CLAIM_TOKENS = { '128K': 128e3, '200K': 200e3, '1M': 1e6, '10M': 1e7 };
// Illustrative one-click bets for the stage demo, not data: round 1 trusts the claim, round 2 is "burned once".
const CROWD = {
  'gpt-4.1': { end: 89.0, k: 1.5 },
  'gemini-2.0-flash': { end: 62.0, k: 1.25 },
  'gpt-4o': { end: 90.0, k: 1.5 },
  'claude-3.5-sonnet': { end: 76.0, k: 1.4 },
  'llama-4-scout': { end: 66.0, k: 1.4 },
};
const SEG = [
  { id: 'sys', label: 'System', color: '#71717a' },
  { id: 'tools', label: 'Tools', color: '#a1a1aa' },
  { id: 'mcp', label: 'MCP', color: '#ff6f61' },
  { id: 'mem', label: 'Memory', color: '#ffd45c' },
];
// Used only if data/codex-sessions.json can't be fetched (e.g. opened from file://); same medians as the JSON.
const FALLBACK = {
  sessions: 193,
  system_prompt_tokens: { median: 3257 },
  developer_messages_tokens: { median: 5820 },
  tool_definitions_tokens_derived: { median: 8166 },
  agents_md_tokens: { median: 560 },
  compactions: { count: 234, context_before_median: 219364, context_after_median: 23156 },
  growth_per_step: [],
};
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const $ = id => document.getElementById(id);
const app = $('app');
const plotEl = $('plot');
const svg = $('chart');
const layer = $('layer');
const notesEl = $('notes');

const byId = id => NOLIMA.find(m => m.id === id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lastK = m => { let k = m.scores.length - 1; while (m.scores[k] == null) k--; return k; };
const thr = m => m.base * 0.85;
const tOf = tokens => Math.log2(tokens / 1000);
const easeInOut = x => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
const easeOut = x => 1 - Math.pow(1 - x, 3);

function realAt(m, t) {
  const L = lastK(m);
  if (t < 0 || t > L + 1e-9) return null;
  const k = Math.min(Math.floor(t), L - 1);
  return m.scores[k] + (m.scores[k + 1] - m.scores[k]) * (t - k);
}
function crossT(m) {
  const th = thr(m);
  if (m.scores[0] < th) return 0;
  for (let k = 0; k < lastK(m); k++) {
    const a = m.scores[k], b = m.scores[k + 1];
    if (a >= th && b < th) return k + (a - th) / (a - b);
  }
  return null;
}
function userAt(t) {
  const j = t * SPS;
  if (j > state.head + 1e-9) return null;
  const j0 = Math.floor(j), j1 = Math.min(j0 + 1, state.head);
  return state.user[j0] + (state.user[j1] - state.user[j0]) * (j - j0);
}

function fmtK(n) {
  if (n < 1000) return `${(n / 1000).toFixed(2)}K`;
  if (n < 100000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return `${Math.round(n / 1000)}K`;
}
const pct = v => `${v.toFixed(1)}%`;
const pts = d => `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} pts`;
function fmtThr(v) {
  const c = Math.round(v * 100);
  return Math.abs(c - v * 100) < 1e-6 && c % 10 === 5 ? `${(c / 100).toFixed(2)}%` : `${v.toFixed(1)}%`;
}
const fullNum = claimed => CLAIM_TOKENS[claimed].toLocaleString('en-US');
function shareOf(m) {
  const s = (parseFloat(m.effective) * 1000) / CLAIM_TOKENS[m.claimed] * 100;
  if (s >= 1) return `${s.toFixed(1).replace(/\.0$/, '')}%`;
  return `${s >= 0.1 ? s.toFixed(1) : s.toFixed(2)}%`;
}

// ---------- Measured (Codex sessions) ----------
function derive(j) {
  const sys = j.system_prompt_tokens.median + j.developer_messages_tokens.median;
  const tools = j.tool_definitions_tokens_derived.median;
  const mem = j.agents_md_tokens.median;
  const mcp = MCP_GITHUB_TOKENS;
  const turn0 = sys + tools + mcp + mem;
  let run = 0;
  const growth = (j.growth_per_step || []).map(s => (run = Math.max(run, s.median_growth_since_first_call)));
  return {
    sessions: j.sessions, sys, tools, mcp, mem, turn0,
    compactions: j.compactions.count,
    before: j.compactions.context_before_median,
    after: j.compactions.context_after_median,
    hasTurns: growth.length > 0,
    // First turn whose median context reaches `tokens` (turn t = after t model calls).
    turnAt(tokens) {
      if (tokens <= turn0) return 0;
      const i = growth.findIndex(g => turn0 + g >= tokens);
      return i < 0 ? null : i + 1;
    },
  };
}
let measured = derive(FALLBACK);

// ---------- State ----------
const state = {
  model: byId('gpt-4.1'),
  phase: 'draw', // draw | revealing | revealed
  user: new Float64Array(N + 1).fill(NaN),
  head: 0,
  p: 0,
  crossed: false,
  tickK: 0,
  showT0: false,
  showCompact: false,
  drawing: false,
  last: null,
  hoverK: null,
};
state.user[0] = state.model.scores[0];
let geo = null;
let anim = 0;
let raf = 0;

// ---------- Sound (Web Audio, no files) ----------
const audio = { ctx: null, out: null, muted: false };
try { audio.muted = localStorage.getItem('dz-muted') === '1'; } catch { /* storage blocked */ }
function ac() {
  if (audio.muted) return null;
  if (!audio.ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    audio.ctx = new C();
    const lp = audio.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 4200;
    audio.out = audio.ctx.createGain();
    audio.out.gain.value = 0.9;
    audio.out.connect(lp).connect(audio.ctx.destination);
  }
  if (audio.ctx.state === 'suspended') audio.ctx.resume();
  return audio.ctx;
}
function blip(freq, { type = 'triangle', dur = 0.1, gain = 0.07, delay = 0, to = 0 } = {}) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + 0.005 + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.out);
  o.start(t);
  o.stop(t + dur + 0.03);
}
const sfx = {
  tick: v => { const f = 240 + v * 6.2; blip(f, { dur: 0.09, gain: 0.075 }); blip(f * 2, { type: 'sine', dur: 0.05, gain: 0.02 }); },
  womp: () => { blip(330, { type: 'sawtooth', to: 110, dur: 0.6, gain: 0.045 }); blip(165, { type: 'sine', to: 70, dur: 0.6, gain: 0.08 }); },
  end: bad => {
    if (bad) { blip(196, { dur: 0.2, gain: 0.07 }); blip(185, { dur: 0.55, gain: 0.07, delay: 0.22, to: 150 }); }
    else blip(880, { type: 'sine', dur: 0.25, gain: 0.05 });
  },
  click: () => blip(1400, { type: 'sine', dur: 0.04, gain: 0.03 }),
  drop: () => { blip(520, { type: 'sine', to: 200, dur: 0.35, gain: 0.06 }); blip(90, { type: 'sine', dur: 0.4, gain: 0.09, delay: 0.05 }); },
};

// ---------- Static chart (rebuilt on resize / model change) ----------
function turnMarks() {
  const out = [{ tokens: 1000, label: 'Fresh chat', short: 'Fresh', cls: 'fresh', pri: 0 }];
  out.push({ tokens: measured.turn0, label: 'Turn 0 (before typing!)', short: 'Turn 0', cls: 't0', pri: 1 });
  if (measured.hasTurns) {
    for (const [tok, pri] of [[128000, 2], [80000, 3]]) {
      const n = measured.turnAt(tok);
      if (n != null) out.push({ tokens: tok, label: `≈ Turn ${n}`, short: `≈T${n}`, cls: '', pri });
    }
  }
  return out;
}

function renderStatic() {
  const W = plotEl.clientWidth, H = plotEl.clientHeight;
  if (!W || !H) return;
  const sm = W < 700;
  const m = sm ? { l: 40, r: 22, t: 50, b: 42 } : { l: 66, r: 112, t: 84, b: 62 };
  const pw = Math.max(60, W - m.l - m.r), ph = Math.max(60, H - m.t - m.b);
  const X = t => m.l + (t / OCT) * pw;
  const Y = v => m.t + (1 - v / 100) * ph;
  const fs = sm ? 10.5 : 14;
  geo = { W, H, sm, m, pw, ph, X, Y, fs };
  app.classList.toggle('sm', sm);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

  const model = state.model, L = lastK(model), th = thr(model), start = model.scores[0];
  const y0 = Y(0), x7 = X(OCT);
  let s = `<defs>
    <linearGradient id="g-band" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffd45c" stop-opacity="0.17"/>
      <stop offset="0.5" stop-color="#ff9a5c" stop-opacity="0.12"/>
      <stop offset="1" stop-color="#ff6f61" stop-opacity="0.22"/>
    </linearGradient>
    <clipPath id="clip-plot"><rect x="${m.l}" y="${m.t - 4}" width="${pw}" height="${ph + 8}"/></clipPath>
    <marker id="mk-blue" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="${sm ? 6 : 7}" markerHeight="${sm ? 6 : 7}" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#60a5fa"/></marker>
  </defs>`;

  // Grid + y axis
  for (let v = 0; v <= 100; v += 10) {
    const y = Y(v);
    s += `<line class="grid-line${v % 20 === 0 ? ' major' : ''}" x1="${m.l}" x2="${x7}" y1="${y}" y2="${y}"/>`;
    if (v % 20 === 0) s += `<text class="axis-text" x="${m.l - (sm ? 6 : 12)}" y="${y + fs * 0.36}" text-anchor="end" font-size="${fs}">${v}%</text>`;
  }
  // x axis: evenly spaced doublings
  const effK = NOLIMA_LENGTHS.indexOf(parseFloat(model.effective) * 1000);
  for (let k = 0; k <= OCT; k++) {
    const x = X(k);
    s += `<line class="grid-line major" x1="${x}" x2="${x}" y1="${m.t}" y2="${y0}"/>`;
    const ly = y0 + (sm ? 16 : 25);
    const cw = fs * (LEN[k].length * 0.62 + 1.4), chh = fs * 1.6;
    s += `<g class="x-tick" id="xt-${k}">`;
    if (k === effK) s += `<rect class="eff-chip" x="${x - cw / 2}" y="${ly - fs * 1.12}" width="${cw}" height="${chh}" rx="${chh / 2}"/>`;
    s += `<text class="axis-text x" x="${x}" y="${ly}" text-anchor="middle" font-size="${fs}">${LEN[k]}</text>`;
    if (k === effK) s += `<text class="eff-note" x="${x}" y="${ly + fs * 1.45}" text-anchor="middle" font-size="${fs * 0.82}">effective</text>`;
    s += '</g>';
  }
  s += `<line class="axis-line" x1="${m.l}" x2="${x7}" y1="${y0}" y2="${y0}"/>`;
  s += `<line class="axis-line" x1="${m.l}" x2="${m.l}" y1="${m.t}" y2="${y0}"/>`;
  s += `<text class="axis-title" x="${x7}" y="${y0 + (sm ? 32 : 50)}" text-anchor="end" font-size="${fs * 0.86}">${sm ? 'tokens · log scale' : 'context length · tokens · log scale'}</text>`;

  // Top axis: real Codex turn equivalents
  const capFs = sm ? 9.5 : 12.5;
  s += `<text class="top-caption" x="${sm ? 2 : m.l}" y="${sm ? 11 : 18}" font-size="${capFs}">` +
    (sm ? `<tspan class="hl">Curve:</tspan> NoLiMa (ICML ’25) · <tspan class="hl">Turns:</tspan> my ${measured.sessions} Codex sessions`
      : `<tspan class="hl">Curve:</tspan> NoLiMa (ICML 2025) · <tspan class="hl">Turn markers:</tspan> my ${measured.sessions} Codex CLI sessions`) + '</text>';
  const tFs = sm ? 9.5 : 13;
  const placed = [];
  const marks = turnMarks().sort((a, b) => a.pri - b.pri);
  let topSvg = '';
  for (const mk of marks) {
    const t = tOf(mk.tokens);
    if (t < -1e-9 || t > OCT + 1e-9) continue;
    const x = X(t);
    const label = sm ? mk.short : mk.label;
    const w = label.length * tFs * (sm ? 0.56 : 0.54);
    const anchor = t < 0.01 ? 'start' : t > OCT - 0.01 ? 'end' : 'middle';
    const x1 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    const box = [x1 - 6, x1 + w + 6];
    if (placed.some(b => box[0] < b[1] && box[1] > b[0])) continue;
    placed.push(box);
    const ty = m.t - (sm ? 14 : 20);
    topSvg += `<g class="turn-mark ${mk.cls}">`;
    if (mk.cls !== 'fresh') topSvg += `<line class="turn-guide" x1="${x}" x2="${x}" y1="${m.t}" y2="${y0}"/>`;
    topSvg += `<line class="turn-tick" x1="${x}" x2="${x}" y1="${m.t - (sm ? 9 : 13)}" y2="${m.t}"/>`;
    topSvg += `<text class="turn-text" x="${x}" y="${ty}" text-anchor="${anchor}" font-size="${tFs}">${label}</text></g>`;
  }
  s += topSvg;

  // Dumb Zone threshold + band
  const yT = Y(th);
  s += `<rect class="band-hint" x="${m.l}" y="${yT}" width="${pw}" height="${y0 - yT}"/>`;
  s += `<rect id="band" class="band" x="${x7}" y="${yT}" width="0" height="${y0 - yT}"/>`;
  s += `<line class="thr-line" x1="${m.l}" x2="${x7}" y1="${yT}" y2="${yT}"/>`;
  s += `<text class="thr-label" id="thr-label" x="${x7}" y="${yT - (sm ? 6 : 9)}" text-anchor="end" font-size="${fs * 0.86}">${sm ? '' : 'Dumb Zone line · '}85% of base = ${fmtThr(th)}</text>`;
  s += `<text class="band-label" x="${x7 - (sm ? 8 : 16)}" y="${y0 - (sm ? 22 : 36)}" text-anchor="end" font-size="${sm ? 12 : 20}">DUMB ZONE</text>`;
  s += `<text class="band-sub" x="${x7 - (sm ? 8 : 16)}" y="${y0 - (sm ? 9 : 15)}" text-anchor="end" font-size="${sm ? 9 : 12.5}">Mr. Bean territory</text>`;

  // Dynamic layers
  s += '<g id="g-gap" clip-path="url(#clip-plot)"></g><g id="g-cmp"></g><g id="g-t0"></g>';
  s += '<path id="p-real" class="real-path" d=""/>';
  s += '<g id="g-real">';
  for (let k = 0; k <= L; k++) {
    const ok = model.scores[k] >= th ? 'ok' : 'bad';
    s += `<circle class="real-dot ${ok}" id="rd-${k}" cx="${X(k)}" cy="${Y(model.scores[k])}" r="${sm ? 4.5 : 6.5}"/>`;
    if (k > 0) s += `<text class="real-val ${ok}" id="rv-${k}" x="${X(k)}" y="${Y(model.scores[k])}" text-anchor="middle" font-size="${sm ? 10 : 14}">${pct(model.scores[k])}</text>`;
  }
  s += '</g>';
  s += '<path id="p-user" class="user-path" d=""/><g id="g-user"></g>';
  s += `<text id="user-head" class="user-head" font-size="${sm ? 11 : 15}"></text>`;
  s += '<g id="g-hover"></g>';
  s += `<line id="anchor-link" class="anchor-link" x1="${X(0)}" x2="${X(0)}" y1="${Y(start)}" y2="${Y(start)}"/>`;
  s += `<circle class="anchor-pulse" cx="${X(0)}" cy="${Y(start)}" r="9"/>`;
  s += `<circle class="anchor-dot" cx="${X(0)}" cy="${Y(start)}" r="${sm ? 5.5 : 7.5}"/>`;
  svg.innerHTML = s;

  // HTML layer
  const claimFull = fullNum(model.claimed);
  layer.innerHTML = `
    <div class="anchor" id="anchor">
      <div class="anchor-row"><div class="badge einstein"><svg viewBox="0 0 48 48"><use href="#ico-einstein"/></svg></div>
      <div class="anchor-txt"><b>Einstein</b><span>1K · ${pct(start)}</span></div></div>
      <div class="claim-pill" id="claim-pill"><i class="cp-dot"></i><span class="cp-claim">Claims <b>${claimFull}</b> tokens</span><span class="cp-eff">Effective ${model.effective}</span></div>
    </div>
    <div class="prompt" id="prompt"><i class="hand"></i>${sm ? 'Drag your finger across to draw →' : 'Drag across the graph to draw where accuracy goes →'}</div>
    <div class="gap-label pos hide" id="gap-pos"><b>Your optimism</b><span></span></div>
    <div class="gap-label neg hide" id="gap-neg"><b>Even more skeptical than reality!</b><span></span></div>
    <div class="head hide" id="head"><div class="badge"><svg class="ico-e" viewBox="0 0 48 48"><use href="#ico-einstein"/></svg><svg class="ico-b" viewBox="0 0 48 48"><use href="#ico-bean"/></svg></div><span class="head-name">Einstein</span></div>
    <div class="tip" id="tip" style="display:none"></div>`;
  const anchor = $('anchor');
  const bs = sm ? 34 : 46;
  const pill = $('claim-pill');
  pill.classList.add('busted');
  const aw = anchor.offsetWidth, ah = anchor.offsetHeight;
  pill.classList.remove('busted');
  // Sit just right of the y axis, under the real curve across the card's width, and clear of the Dumb Zone line.
  const left = X(0) + (sm ? 6 : 10);
  const tR = Math.min(L, ((left + aw + 12 - m.l) / pw) * OCT);
  let yMax = Y(start);
  for (let t = 0; t <= tR + 1e-9; t += 0.05) yMax = Math.max(yMax, Y(realAt(model, t)));
  let top = yMax + (sm ? 16 : 34);
  if (top < yT + 10 && top + bs > yT - 10) top = yT + 12;
  top = clamp(top, Y(start) + (sm ? 12 : 16), y0 - ah - 8);
  anchor.style.left = `${left}px`;
  anchor.style.top = `${top}px`;
  geo.anchorBox = { x: left, y: top, w: aw, h: ah };
  const link = $('anchor-link');
  link.setAttribute('y1', Y(start) + (sm ? 7 : 10));
  link.setAttribute('x2', left + bs / 2);
  link.setAttribute('y2', top);
  const prompt = $('prompt');
  prompt.style.left = `${X(sm ? 3.5 : 3.6)}px`;
  prompt.style.top = `${Y(sm ? 40 : 50)}px`;
}

// ---------- Dynamic render ----------
function gapPolys(ts, model) {
  const polys = [];
  let cur = null;
  let prev = null;
  for (const t of ts) {
    const u = userAt(t), r = realAt(model, t);
    if (u == null || r == null) continue;
    const d = u - r;
    const sgn = Math.abs(d) < 1e-9 ? 0 : Math.sign(d);
    if (cur && sgn !== 0 && cur.s !== 0 && sgn !== cur.s) {
      const f = prev.d / (prev.d - d);
      const tc = prev.t + (t - prev.t) * f, vc = prev.r + (r - prev.r) * f;
      cur.top.push([tc, vc]); cur.bot.push([tc, vc]);
      polys.push(cur);
      cur = { s: sgn, top: [[tc, vc]], bot: [[tc, vc]] };
    }
    if (!cur) cur = { s: sgn, top: [], bot: [] };
    if (cur.s === 0 && sgn !== 0) cur.s = sgn;
    cur.top.push([t, u]); cur.bot.push([t, r]);
    prev = { t, d, r };
  }
  if (cur && cur.top.length > 1) polys.push(cur);
  return polys.filter(p => p.s !== 0 && p.top.length > 1);
}

function gapStats(upTo) {
  const model = state.model, L = lastK(model);
  const gaps = [];
  let lk = null;
  for (let k = 1; k <= L; k++) {
    if (k > upTo + 1e-6 || k * SPS > state.head) continue;
    gaps.push(state.user[k * SPS] - model.scores[k]);
    lk = k;
  }
  if (!gaps.length) return null;
  return { k: lk, last: gaps[gaps.length - 1], avg: gaps.reduce((a, b) => a + b, 0) / gaps.length };
}

function render() {
  if (!geo) return;
  const { X, Y, m, pw, sm, fs } = geo;
  const model = state.model, L = lastK(model), th = thr(model);
  const revealed = state.phase !== 'draw';
  const p = revealed ? Math.min(state.p, L) : 0;
  app.classList.toggle('has-guess', state.head > 0);

  // Your guess
  let d = '';
  if (state.head > 0) for (let j = 0; j <= state.head; j++) d += `${j ? 'L' : 'M'}${X(j / SPS).toFixed(1)} ${Y(state.user[j]).toFixed(1)}`;
  $('p-user').setAttribute('d', d);
  let ud = '';
  for (let k = 1; k <= OCT; k++) if (k * SPS <= state.head) ud += `<circle class="user-dot" cx="${X(k)}" cy="${Y(state.user[k * SPS])}" r="${sm ? 3 : 4.2}"/>`;
  $('g-user').innerHTML = ud;
  const uh = $('user-head');
  if (state.head > 0) {
    const t = state.head / SPS, v = state.user[state.head];
    uh.textContent = `${Math.round(v)}%`;
    if (sm) { uh.setAttribute('x', clamp(X(t), m.l + 12, X(OCT) - 4)); uh.setAttribute('y', Y(v) - 10); uh.setAttribute('text-anchor', t > OCT - 0.3 ? 'end' : 'middle'); }
    else { uh.setAttribute('x', X(t) + 14); uh.setAttribute('y', Y(v) + fs * 0.36); uh.setAttribute('text-anchor', 'start'); }
  } else uh.textContent = '';

  // Reality
  let rd = '';
  if (revealed) {
    for (let k = 0; k <= Math.floor(p + 1e-9); k++) rd += `${k ? 'L' : 'M'}${X(k)} ${Y(model.scores[k])}`;
    if (p % 1 > 1e-6) rd += `L${X(p)} ${Y(realAt(model, p))}`;
  }
  $('p-real').setAttribute('d', rd);
  for (let k = 0; k <= L; k++) {
    const on = revealed && k <= p + 1e-6;
    const dot = $(`rd-${k}`);
    if (dot) dot.classList.toggle('on', on);
    const lab = $(`rv-${k}`);
    if (!lab) continue;
    lab.classList.toggle('on', on && (!sm || k === L));
    const r = model.scores[k], u = userAt(k);
    const above = u != null && u < r - 0.5;
    lab.setAttribute('y', above ? Y(r) - (sm ? 9 : 13) : Y(r) + (sm ? 17 : 25));
  }

  // Gap shading between your line and reality
  let gs = '';
  const gapPos = $('gap-pos'), gapNeg = $('gap-neg');
  let showPos = false, showNeg = false;
  const stats = revealed ? gapStats(p) : null;
  if (revealed && state.head > 0) {
    const tEnd = Math.min(p, state.head / SPS);
    const ts = [];
    for (let j = 0; j / SPS <= tEnd + 1e-9; j++) ts.push(j / SPS);
    if (tEnd - ts[ts.length - 1] > 1e-6) ts.push(tEnd);
    for (const poly of gapPolys(ts, model)) {
      const pts2 = [...poly.top, ...poly.bot.slice().reverse()].map(([t, v]) => `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
      gs += `<polygon class="${poly.s > 0 ? 'gap-pos' : 'gap-neg'}" points="${pts2}"/>`;
    }
    // Label each region where it is tallest (kept inside the plot).
    const minPx = sm ? 34 : 50;
    const best = { pos: null, neg: null };
    const thrBox = $('thr-label').getBBox();
    const lw = sm ? 120 : 220, lh = sm ? 34 : 46;
    for (const t of ts) {
      const x = X(t);
      if (x < m.l + (sm ? 60 : 110) || x > m.l + pw - (sm ? 60 : 110)) continue;
      const u = userAt(t), r = realAt(model, t);
      if (u == null || r == null) continue;
      const mid = (Y(r) + Y(u)) / 2;
      if (!sm && x + lw / 2 > thrBox.x - 6 && mid + lh / 2 > thrBox.y - 4 && mid - lh / 2 < thrBox.y + thrBox.height + 4) continue;
      const px = Y(r) - Y(u);
      if (px > 0 && (!best.pos || px > best.pos.px)) best.pos = { t, px, y: (Y(r) + Y(u)) / 2 };
      if (px < 0 && (!best.neg || -px > best.neg.px)) best.neg = { t, px: -px, y: (Y(r) + Y(u)) / 2 };
    }
    const lastTxt = stats ? `${pts(stats.last)} at ${LEN[stats.k]}` : '';
    if (best.pos && best.pos.px >= minPx) {
      showPos = true;
      gapPos.style.left = `${X(best.pos.t)}px`;
      gapPos.style.top = `${best.pos.y}px`;
      gapPos.querySelector('span').textContent = stats && stats.last > 0 ? lastTxt : '';
    }
    if (best.neg && best.neg.px >= minPx) {
      showNeg = true;
      gapNeg.style.left = `${X(best.neg.t)}px`;
      gapNeg.style.top = `${best.neg.y}px`;
      gapNeg.querySelector('span').textContent = stats && stats.last < 0 ? lastTxt : '';
    }
  }
  $('g-gap').innerHTML = gs;
  gapPos.classList.toggle('hide', !showPos);
  gapNeg.classList.toggle('hide', !showNeg);
  svg.classList.toggle('hide-thr', sm && (showPos || showNeg));

  // Dumb Zone band lights up once reality crosses below 85% of base
  const tc = crossT(model);
  const bandOn = revealed && tc != null && p >= tc - 1e-9;
  const band = $('band');
  if (tc != null) { band.setAttribute('x', X(tc)); band.setAttribute('width', Math.max(0, X(OCT) - X(tc))); }
  band.classList.toggle('on', bandOn);
  svg.classList.toggle('band-on', bandOn);
  const effK = NOLIMA_LENGTHS.indexOf(parseFloat(model.effective) * 1000);
  const xt = $(`xt-${effK}`);
  if (xt) xt.classList.toggle('eff', bandOn);
  $('claim-pill').classList.toggle('busted', bandOn);

  // Einstein → Mr. Bean marker rides the head of the real curve
  const head = $('head');
  if (revealed) {
    const v = realAt(model, p);
    const bean = v < th;
    head.classList.toggle('hide', sm && state.showCompact && state.phase === 'revealed');
    head.classList.toggle('is-bean', bean);
    head.querySelector('.head-name').textContent = bean ? 'Mr. Bean' : 'Einstein';
    if (sm) { head.style.left = `${X(p) - 30}px`; head.style.top = `${Y(v) + 26}px`; }
    else { head.style.left = `${X(p) + 52}px`; head.style.top = `${Y(v)}px`; }
  } else head.classList.add('hide');

  $('prompt').classList.toggle('hide', revealed || state.head > 0);
  const ab = geo.anchorBox;
  let crossesAnchor = false;
  if (ab) {
    for (let j = 1; j <= state.head && !crossesAnchor; j++) {
      const x = X(j / SPS), y = Y(state.user[j]);
      crossesAnchor = x > ab.x - 4 && x < ab.x + ab.w + 4 && y > ab.y - 4 && y < ab.y + ab.h + 4;
    }
  }
  $('anchor').classList.toggle('dim', crossesAnchor);
  renderHover();
}

function renderHover() {
  if (!geo) return;
  const g = $('g-hover'), tip = $('tip');
  if (!g || !tip) return;
  if (state.hoverK == null || state.phase !== 'revealed') { g.innerHTML = ''; tip.style.display = 'none'; return; }
  const { X, Y, m, pw } = geo;
  const k = state.hoverK, x = X(k), model = state.model;
  g.innerHTML = `<line class="hover-line" x1="${x}" x2="${x}" y1="${m.t}" y2="${Y(0)}"/>`;
  const r = k <= lastK(model) ? model.scores[k] : null;
  const u = userAt(k);
  const parts = [`<span class="r">${LEN[k]}</span>`];
  const tokens = NOLIMA_LENGTHS[k];
  if (measured.hasTurns && tokens > measured.turn0) { const n = measured.turnAt(tokens); if (n != null) parts[0] += ` <span>≈ Turn ${n}</span>`; }
  parts.push(r != null ? `Reality <span class="r">${pct(r)}</span>` : 'not tested by NoLiMa');
  if (u != null) parts.push(`You <span class="y">${pct(u)}</span>`);
  if (u != null && r != null) parts.push(`<span class="${u - r >= 0 ? 'p' : 'n'}">${pts(u - r)}</span>`);
  tip.innerHTML = parts.join(' · ');
  tip.style.display = 'block';
  tip.style.left = `${clamp(x, m.l + 150, m.l + pw - 150)}px`;
  tip.style.top = `${m.t + 8}px`;
}

// ---------- Stage overlays: Turn 0 and /compact ----------
function t0Svg() {
  const { X, Y, m, sm, fs } = geo;
  const model = state.model, th = thr(model);
  const t0 = tOf(measured.turn0), x = X(t0), r0 = realAt(model, t0);
  const yTop = m.t - (sm ? 10 : 14), yBot = Y(0);
  let s = `<line class="t0-glow fade-in" x1="${x}" x2="${x}" y1="${yTop}" y2="${yBot}"/>`;
  s += `<line class="t0-line t0-draw" pathLength="1" style="--len:1" x1="${x}" x2="${x}" y1="${yTop}" y2="${yBot}"/>`;
  if (r0 != null) {
    s += `<circle class="t0-ring" cx="${x}" cy="${Y(r0)}" r="11"/><circle class="t0-hit fade-in" cx="${x}" cy="${Y(r0)}" r="${sm ? 5 : 7}"/>`;
    if (!sm) s += `<text class="t0-val fade-in" x="${x - 12}" y="${Y(r0) + 27}" text-anchor="end" font-size="15">${pct(r0)}</text>`;
  }
  if (!sm) {
    const label = fmtK(measured.turn0), w = label.length * fs * 0.66 + 18, h = fs * 1.6, ly = yBot + 25;
    s += `<g class="t0-pill fade-in"><rect x="${x - w / 2}" y="${ly - fs * 1.12}" width="${w}" height="${h}" rx="${h / 2}"/><text x="${x}" y="${ly}" text-anchor="middle" font-size="${fs}">${label}</text></g>`;
  }
  return s;
}

function cmpGeom() {
  const { X, Y, ph } = geo;
  const model = state.model, L = lastK(model);
  const tC = tOf(measured.after), tM = tOf(measured.after + measured.mcp);
  const rC = realAt(model, tC), rM = realAt(model, tM), rE = model.scores[L];
  const sx = X(L) - 4, sy = Y(rE) + 12, ex = X(tC) + 8, ey = Y(rC) + 12;
  const cx = (sx + ex) / 2, cy = Math.min(Y(3), Math.max(sy, ey) + ph * 0.32);
  return { tC, tM, rC, rM, rE, L, sx, sy, ex, ey, cx, cy };
}

function cmpSvg() {
  const { X, Y, sm } = geo;
  const model = state.model, start = model.scores[0];
  const g = cmpGeom();
  let s = `<path class="cmp-arrow t0-draw" pathLength="1" style="--len:1" marker-end="url(#mk-blue)" d="M${g.sx} ${g.sy}Q${g.cx} ${g.cy} ${g.ex} ${g.ey}"/>`;
  const mx = 0.25 * g.sx + 0.5 * g.cx + 0.25 * g.ex, my = 0.25 * g.sy + 0.5 * g.cy + 0.25 * g.ey;
  if (!sm) s += `<text class="cmp-text fade-in" x="${mx}" y="${my + 22}" text-anchor="middle" font-size="14">/compact</text>`;
  s += `<circle class="cmp-fresh fade-in" cx="${X(0)}" cy="${Y(start)}" r="${sm ? 10 : 14}"/>`;
  if (g.rM != null) {
    s += `<circle class="cmp-ghost fade-in" cx="${X(g.tM)}" cy="${Y(g.rM)}" r="${sm ? 4.5 : 6.5}"/>`;
  }
  if (g.rC != null) {
    s += `<circle class="cmp-dot fade-in" cx="${X(g.tC)}" cy="${Y(g.rC)}" r="${sm ? 5 : 7}"/>`;
    if (!sm) s += `<text class="cmp-text fade-in" x="${X(g.tC) - 10}" y="${Y(g.rC) + 27}" text-anchor="end" font-size="14">${fmtK(measured.after)}</text>`;
  }
  return s;
}

function calloutT0() {
  const model = state.model, th = thr(model);
  const t0 = tOf(measured.turn0), r0 = realAt(model, t0);
  const vals = { sys: measured.sys, tools: measured.tools, mcp: measured.mcp, mem: measured.mem };
  const el = document.createElement('div');
  el.className = 'callout t0';
  const title = r0 == null
    ? `Before you type “hi”, you’re past NoLiMa’s last test (${pct(model.scores[lastK(model)])} at ${LEN[lastK(model)]}).`
    : r0 < th ? 'Before you type “hi”, you’re <em>already in the Dumb Zone</em>.' : `Before you type “hi”, you’ve already spent ${fmtK(measured.turn0)} tokens.`;
  el.innerHTML = `
    <span class="co-kicker">Turn 0 · ${fmtK(measured.turn0)} tokens</span>
    <span class="co-title">${title}</span>
    <div class="co-bar">${SEG.map(sg => `<i style="flex:${vals[sg.id]};background:${sg.color}"></i>`).join('')}</div>
    <div class="co-legend">${SEG.map(sg => `<span><i style="background:${sg.color}"></i>${sg.label} <b>${fmtK(vals[sg.id])}</b></span>`).join('')}</div>
    <span class="co-foot">${r0 != null ? `${model.name} at ${fmtK(measured.turn0)}: <b>${pct(r0)}</b> (base ${pct(model.base)}). ` : ''}Medians of my ${measured.sessions} Codex CLI sessions · MCP = GitHub, 35 tools (Anthropic).</span>`;
  return el;
}

function calloutCmp() {
  const model = state.model, th = thr(model), start = model.scores[0];
  const g = cmpGeom();
  const zone = v => (v == null ? '' : v >= th ? 'good' : th - v < 1 ? 'edge' : 'bad');
  const status = g.rC == null ? '' : g.rC >= th ? 'back above the line' : th - g.rC < 1 ? 'right on the line' : 'still in the Dumb Zone';
  const el = document.createElement('div');
  el.className = 'callout cmp';
  el.innerHTML = `
    <span class="co-kicker">/compact · ${measured.compactions} real compactions</span>
    <span class="co-title">Lands ${status}. Fresh, focused chats win.</span>
    <div class="co-rows">
      <div><span>Before /compact</span><b class="bad">${fmtK(measured.before)} · off chart</b></div>
      <div><span><i class="cmp-dot-i"></i>After, no MCP</span><b class="${zone(g.rC)}">${fmtK(measured.after)} · ${g.rC != null ? pct(g.rC) : '—'}</b></div>
      <div><span><i class="ghost-dot"></i>+26K MCP loaded</span><b class="${zone(g.rM)}">≈${fmtK(measured.after + measured.mcp)} · ${g.rM != null ? pct(g.rM) : 'not tested'}</b></div>
      <div><span>Fresh chat</span><b class="good">1K · ${pct(start)} · Einstein</b></div>
    </div>
    <span class="co-foot">Medians: ${fmtK(measured.before)} before and ${fmtK(measured.after)} after compaction in my Codex logs, which had no MCP loaded. Same model, same curve.</span>`;
  return el;
}

function obstacles() {
  const { X, Y, m } = geo;
  const model = state.model, L = lastK(model);
  const pts = [];
  for (let t = 0; t <= L + 1e-9; t += 0.04) pts.push([X(t), Y(realAt(model, Math.min(t, L)))]);
  for (let j = 0; j <= state.head; j++) pts.push([X(j / SPS), Y(state.user[j])]);
  if (state.showT0) {
    const x = X(tOf(measured.turn0));
    for (let y = m.t; y <= Y(0); y += 8) pts.push([x, y]);
  }
  if (state.showCompact) {
    const g = cmpGeom();
    for (let i = 0; i <= 48; i++) {
      const u = i / 48;
      pts.push([(1 - u) ** 2 * g.sx + 2 * u * (1 - u) * g.cx + u * u * g.ex, (1 - u) ** 2 * g.sy + 2 * u * (1 - u) * g.cy + u * u * g.ey]);
    }
  }
  const rects = [];
  const base = layer.getBoundingClientRect();
  for (const id of ['anchor', 'head', 'gap-pos', 'gap-neg']) {
    const el = $(id);
    if (!el || el.classList.contains('hide')) continue;
    const r = el.getBoundingClientRect();
    rects.push({ x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height });
  }
  for (const el of svg.querySelectorAll('.real-val.on, #g-t0 text, #g-t0 circle, #g-cmp text, #g-cmp circle, .band-label, .band-sub, .thr-label')) {
    const b = el.getBBox();
    if (b.width) rects.push({ x: b.x, y: b.y, w: b.width, h: b.height });
  }
  return { pts, rects };
}

// Grid search for the spot nearest `pref` that covers the fewest curve points and no labels.
function place(el, pref, obs) {
  const { m, pw, Y } = geo;
  const w = el.offsetWidth, h = el.offsetHeight, pad = 8;
  const xMin = m.l + 10, xMax = Math.max(xMin, m.l + pw - w - 6);
  const yMin = m.t + 10, yMax = Math.max(yMin, Y(0) - h - 10);
  let best = null;
  for (let x = xMin; x <= xMax + 0.1; x += 16) {
    for (let y = yMin; y <= yMax + 0.1; y += 12) {
      let hits = 0, over = 0;
      for (const [px, py] of obs.pts) if (px > x - pad && px < x + w + pad && py > y - pad && py < y + h + pad) hits++;
      for (const r of obs.rects) if (x < r.x + r.w + pad && x + w + pad > r.x && y < r.y + r.h + pad && y + h + pad > r.y) over += r.card ? 100 : 1;
      const score = hits * 12 + over * 1000 + Math.hypot(x + w / 2 - pref[0], y + h / 2 - pref[1]) / 40;
      if (!best || score < best.score) best = { x, y, score };
    }
  }
  el.style.left = `${best.x}px`;
  el.style.top = `${best.y}px`;
  obs.rects.push({ x: best.x, y: best.y, w, h, card: true });
}

function renderOverlays() {
  if (!geo) return;
  const on = state.phase === 'revealed';
  svg.classList.toggle('t0-on', on && state.showT0);
  $('g-t0').innerHTML = on && state.showT0 ? t0Svg() : '';
  $('g-cmp').innerHTML = on && state.showCompact ? cmpSvg() : '';
  layer.querySelectorAll('.callout').forEach(n => n.remove());
  notesEl.innerHTML = '';
  const cards = [];
  if (on && state.showT0) cards.push(['t0', calloutT0()]);
  if (on && state.showCompact) cards.push(['cmp', calloutCmp()]);
  if (!cards.length) return;
  if (geo.sm) { cards.forEach(([, el]) => notesEl.appendChild(el)); return; }
  const { X, Y } = geo;
  cards.forEach(([, el]) => { el.classList.toggle('mini', geo.W < 1150); layer.appendChild(el); });
  const obs = obstacles();
  const xT0 = X(tOf(measured.turn0));
  for (const [kind, el] of cards) place(el, kind === 't0' ? [xT0 - 200, Y(22)] : [X(1.6), Y(22)], obs);
}

// ---------- UI text + controls ----------
function setText(id, txt) { const el = $(id); if (el && el.textContent !== txt) el.textContent = txt; }

function updateUI() {
  const model = state.model, L = lastK(model), th = thr(model), start = model.scores[0];
  const ph = state.phase, revealed = ph !== 'draw';
  const round = model.id === 'gpt-4.1' ? '1' : model.id === 'gemini-2.0-flash' ? '2' : 'bonus';
  app.dataset.phase = ph;
  app.dataset.round = round;
  const endLen = LEN[L];

  setText('round-tag', round === 'bonus' ? 'Bonus model' : `Round ${round}`);
  const claimFull = fullNum(model.claimed);
  setText('question', round === '1'
    ? `${model.name} claims ${claimFull} tokens. Will it stay Einstein all the way to 128K?`
    : round === '2'
      ? `${model.name} also claims ${claimFull} tokens. Burned once, so bet lower?`
      : `${model.name} claims ${claimFull} tokens. Where does it land by ${endLen}?`);

  const sub = $('sub');
  let subHtml;
  if (ph === 'revealed') {
    const tested = L < OCT ? ` NoLiMa stopped at ${endLen} for this model.` : '';
    subHtml = `Reality: <b>${pct(start)}</b> → <span class="bad">${pct(model.scores[L])}</span> at ${endLen}. Effective length <span class="bad">${model.effective}</span>, ${shareOf(model)} of the ${model.claimed} claim.${tested}`;
  } else if (ph === 'revealing') subHtml = 'Revealing the measured NoLiMa curve…';
  else if (round === '2') subHtml = `Starts at <b>${pct(start)}</b>. You’ve seen round 1. Adjust your guess more pessimistically, then reveal.`;
  else subHtml = `Draw your bet from Einstein’s start point (<b>1K · ${pct(start)}</b>). Then reveal the measured curve.`;
  if (sub.innerHTML !== subHtml) sub.innerHTML = subHtml;

  // Stat cards
  setText('stat-model', model.name);
  setText('stat-base', `Base ${pct(model.base)} · Dumb Zone line ${fmtThr(th)}`);
  setText('stat-claim', claimFull);
  const tc = crossT(model);
  const crossed = revealed && tc != null && state.p >= tc - 1e-9;
  $('stat-claim').closest('.stat-card').classList.toggle('busted', crossed);
  setText('stat-eff', crossed ? model.effective : '?');
  $('stat-eff').classList.toggle('on', crossed);

  setText('k-you', `Your guess @ ${endLen}`);
  const youV = state.head >= L * SPS ? state.user[L * SPS] : null;
  setText('stat-you', youV != null ? pct(youV) : state.head > 0 ? `…${LEN[Math.floor(state.head / SPS)]}` : '—');
  const pr = Math.min(state.p, L);
  const realLive = revealed ? realAt(model, pr) : null;
  setText('k-real', ph === 'revealing' ? `Reality @ ${fmtK(1000 * 2 ** pr)}` : `Reality @ ${endLen}`);
  setText('stat-real', realLive != null ? pct(realLive) : '?');
  $('stat-real').classList.toggle('bad', realLive != null && realLive < th);

  // Verdict
  const vd = $('verdict');
  let tone = 'idle', title, line;
  if (!revealed) {
    if (state.head === 0) { title = 'Waiting for your bet'; line = 'Drag across the graph, or fill the typical crowd guess.'; }
    else if (state.head < N) { title = 'Keep going → 128K'; line = `Your line reaches ${LEN[Math.floor(state.head / SPS)]}. Draw to the right edge, then reveal.`; }
    else { title = 'Bet locked in'; line = `You say ${pct(state.user[L * SPS])} at ${endLen}. Hit Reveal Reality (Space).`; }
  } else {
    const st = gapStats(state.p);
    if (!st) { title = state.head ? 'Reality so far' : 'No bet drawn'; line = `${pct(start)} → ${pct(realLive)} at ${fmtK(1000 * 2 ** pr)}.`; }
    else if (st.avg > 0.5) { tone = 'pos'; title = 'Your optimism'; line = `Optimism gap at ${LEN[st.k]}: ${pts(st.last)} · Avg gap: ${pts(st.avg)}`; }
    else if (st.avg < -0.5) { tone = 'neg'; title = 'Even more skeptical than reality!'; line = `Gap at ${LEN[st.k]}: ${pts(st.last)} · Avg gap: ${pts(st.avg)}`; }
    else { tone = 'even'; title = 'Calibrated. You bet on reality.'; line = `Gap at ${LEN[st.k]}: ${pts(st.last)} · Avg gap: ${pts(st.avg)}`; }
  }
  vd.dataset.tone = tone;
  setText('verdict-title', title);
  setText('verdict-line', line);

  // Buttons
  const btnReveal = $('btn-reveal');
  const revealLabel = ph === 'revealing' ? 'Skip to the end' : ph === 'revealed' ? 'Replay reveal' : 'Reveal Reality';
  if (btnReveal.firstChild.textContent !== `${revealLabel} `) btnReveal.firstChild.textContent = `${revealLabel} `;
  btnReveal.classList.toggle('ready', ph === 'draw' && state.head >= N);
  for (const [id, key] of [['btn-t0', 'showT0'], ['btn-compact', 'showCompact']]) {
    const b = $(id);
    b.disabled = ph !== 'revealed';
    b.setAttribute('aria-pressed', String(ph === 'revealed' && state[key]));
  }
  setText('t0-tokens', `(${fmtK(measured.turn0)})`);
  const btnRound = $('btn-round');
  const toR1 = model.id === 'gemini-2.0-flash';
  const roundHtml = toR1 ? 'Back to Round 1: GPT-4.1 <kbd>1</kbd>' : 'Round 2: Gemini 2.0 Flash <span aria-hidden="true">→</span> <kbd>2</kbd>';
  if (btnRound.dataset.html !== roundHtml) { btnRound.innerHTML = roundHtml; btnRound.dataset.html = roundHtml; }
  btnRound.classList.toggle('ready', !toR1 && ph === 'revealed');

  // Steps
  const steps = { draw: '', reveal: '', round2: '' };
  if (round === '2') {
    steps.draw = 'done'; steps.reveal = 'done'; steps.round2 = ph === 'revealed' ? 'done' : 'now';
  } else if (ph === 'draw') steps.draw = 'now';
  else if (ph === 'revealing') { steps.draw = 'done'; steps.reveal = 'now'; }
  else { steps.draw = 'done'; steps.reveal = 'done'; steps.round2 = 'now'; }
  for (const li of $('steps').children) li.className = steps[li.dataset.step];

  for (const tab of $('tabs').querySelectorAll('.tab')) tab.setAttribute('aria-selected', String(tab.dataset.id === model.id));
  const snd = $('btn-sound');
  snd.setAttribute('aria-pressed', String(!audio.muted));
  snd.title = audio.muted ? 'Sound off (M)' : 'Sound on (M)';
  setText('foot-sessions', String(measured.sessions));
}

function scheduleRender() {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; render(); updateUI(); });
}

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

// ---------- Actions ----------
function cancelAnim() { if (anim) cancelAnimationFrame(anim); anim = 0; }

function resetGuess() {
  state.user.fill(NaN);
  state.user[0] = state.model.scores[0];
  state.head = 0;
}

function resetState() {
  cancelAnim();
  state.phase = 'draw';
  state.p = 0;
  state.crossed = false;
  state.showT0 = false;
  state.showCompact = false;
  state.hoverK = null;
  state.drawing = false;
  resetGuess();
}

function clearAll() {
  resetState();
  render();
  renderOverlays();
  updateUI();
}

function setModel(id) {
  const m = byId(id);
  if (!m) return;
  state.model = m;
  resetState();
  renderStatic();
  render();
  renderOverlays();
  updateUI();
}

function fillCrowd() {
  if (state.phase !== 'draw') clearAll();
  cancelAnim();
  const model = state.model, c = CROWD[model.id], s0 = model.scores[0];
  const target = j => s0 - (s0 - c.end) * Math.pow(j / N, c.k);
  resetGuess();
  const t0 = performance.now(), dur = REDUCED ? 1 : 700;
  const step = now => {
    const f = Math.min(1, (now - t0) / dur);
    const to = Math.round(easeOut(f) * N);
    for (let j = state.head + 1; j <= to; j++) state.user[j] = target(j);
    state.head = Math.max(state.head, to);
    render();
    updateUI();
    anim = f < 1 ? requestAnimationFrame(step) : 0;
  };
  anim = requestAnimationFrame(step);
}

function finishReveal() {
  cancelAnim();
  const model = state.model, L = lastK(model);
  state.p = L;
  state.tickK = L;
  state.crossed = true;
  state.phase = 'revealed';
  render();
  renderOverlays();
  updateUI();
  sfx.end(model.scores[L] < thr(model));
}

function reveal() {
  if (state.phase === 'revealing') { finishReveal(); return; }
  cancelAnim();
  ac();
  const model = state.model, L = lastK(model), tc = crossT(model);
  state.phase = 'revealing';
  state.p = 0;
  state.tickK = 0;
  state.crossed = false;
  state.showT0 = false;
  state.showCompact = false;
  state.hoverK = null;
  renderOverlays();
  const seg = REDUCED ? 40 : 560;
  const t0 = performance.now() + 180;
  const step = now => {
    const raw = Math.max(0, now - t0) / seg;
    const k = Math.floor(raw);
    const p = k >= L ? L : k + easeInOut(raw - k);
    state.p = p;
    while (state.tickK < Math.min(L, Math.floor(p + 1e-9))) { state.tickK++; sfx.tick(model.scores[state.tickK]); }
    if (!state.crossed && tc != null && p >= tc) { state.crossed = true; sfx.womp(); }
    if (p >= L) { finishReveal(); return; }
    render();
    updateUI();
    anim = requestAnimationFrame(step);
  };
  render();
  updateUI();
  anim = requestAnimationFrame(step);
}

function toggleOverlay(key) {
  if (state.phase !== 'revealed') { toast(state.phase === 'revealing' ? 'One sec, still revealing…' : 'Reveal reality first (Space)'); return; }
  state[key] = !state[key];
  if (state[key]) (key === 'showT0' ? sfx.drop : sfx.click)();
  render();
  renderOverlays();
  updateUI();
}

function toggleMute() {
  audio.muted = !audio.muted;
  try { localStorage.setItem('dz-muted', audio.muted ? '1' : '0'); } catch { /* storage blocked */ }
  if (!audio.muted) sfx.click();
  updateUI();
  toast(audio.muted ? 'Sound off' : 'Sound on');
}

// ---------- Drawing ----------
function toData(e) {
  const r = svg.getBoundingClientRect();
  const { m, pw, ph, W, H } = geo;
  const x = (e.clientX - r.left) * (W / r.width), y = (e.clientY - r.top) * (H / r.height);
  return { t: clamp(((x - m.l) / pw) * OCT, 0, OCT), v: clamp((1 - (y - m.t) / ph) * 100, 0, 100) };
}

// Record the stroke at every sample it passes, bridging any gap so the guess stays one continuous line.
function paint(t1, v1, t2, v2) {
  const j1 = Math.round(t1 * SPS), j2 = Math.round(t2 * SPS);
  const lo = Math.min(j1, j2), hi = Math.max(j1, j2);
  const at = j => (j1 === j2 ? v2 : v1 + (v2 - v1) * ((j - j1) / (j2 - j1)));
  if (lo > state.head + 1) {
    const hj = state.head, hv = state.user[hj], tv = at(lo);
    for (let j = hj + 1; j < lo; j++) state.user[j] = hv + (tv - hv) * ((j - hj) / (lo - hj));
  }
  for (let j = Math.max(1, lo); j <= hi; j++) state.user[j] = at(j);
  state.head = Math.max(state.head, hi);
}

function hoverFrom(e) {
  if (state.phase !== 'revealed' || !geo) return;
  const k = Math.round(toData(e).t);
  if (k !== state.hoverK) { state.hoverK = k; renderHover(); }
}

svg.addEventListener('pointerdown', e => {
  if (!geo || (e.pointerType === 'mouse' && e.button !== 0)) return;
  ac();
  if (state.phase !== 'draw') {
    if (state.phase === 'revealed') hoverFrom(e);
    else toast('Revealing…');
    return;
  }
  e.preventDefault();
  cancelAnim();
  try { svg.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
  state.drawing = true;
  const d = toData(e);
  paint(d.t, d.v, d.t, d.v);
  state.last = d;
  scheduleRender();
});
svg.addEventListener('pointermove', e => {
  if (state.drawing) {
    const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) {
      const d = toData(ev);
      paint(state.last.t, state.last.v, d.t, d.v);
      state.last = d;
    }
    scheduleRender();
  } else if (e.pointerType === 'mouse') hoverFrom(e);
});
const endStroke = e => {
  if (!state.drawing) return;
  state.drawing = false;
  try { svg.releasePointerCapture(e.pointerId); } catch { /* already released */ }
  scheduleRender();
};
svg.addEventListener('pointerup', endStroke);
svg.addEventListener('pointercancel', endStroke);
svg.addEventListener('pointerleave', () => { if (!state.drawing && state.hoverK != null) { state.hoverK = null; renderHover(); } });

// ---------- Wiring ----------
function buildTabs() {
  $('tabs').innerHTML = ORDER.map((id, i) => {
    const m = byId(id);
    const tag = id === 'gpt-4.1' ? 'Round 1' : id === 'gemini-2.0-flash' ? 'Round 2' : 'Bonus';
    const sep = i === 2 ? '<span class="tab-sep" aria-hidden="true"></span>' : '';
    return `${sep}<button class="tab" type="button" role="tab" data-id="${id}" aria-selected="false"><span class="tn"><kbd>${i + 1}</kbd>${m.name}</span><span class="ts">${tag} · claims <b>${m.claimed}</b></span></button>`;
  }).join('');
  $('tabs').addEventListener('click', e => {
    const tab = e.target.closest('.tab');
    if (tab) { ac(); setModel(tab.dataset.id); }
  });
}

$('btn-reveal').addEventListener('click', reveal);
$('btn-crowd').addEventListener('click', () => { ac(); fillCrowd(); });
$('btn-clear').addEventListener('click', clearAll);
$('btn-t0').addEventListener('click', () => toggleOverlay('showT0'));
$('btn-compact').addEventListener('click', () => toggleOverlay('showCompact'));
$('btn-round').addEventListener('click', () => { ac(); setModel(state.model.id === 'gemini-2.0-flash' ? 'gpt-4.1' : 'gemini-2.0-flash'); });
$('btn-sound').addEventListener('click', toggleMute);

window.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  const isSpace = e.code === 'Space' || e.key === ' ';
  if (isSpace && e.target.closest && e.target.closest('button')) e.target.blur();
  let handled = true;
  if (isSpace) { ac(); reveal(); }
  else if (k === 'r') clearAll();
  else if (k === 'f') { ac(); fillCrowd(); }
  else if (k === 't') toggleOverlay('showT0');
  else if (k === 'c') toggleOverlay('showCompact');
  else if (k === 'm') toggleMute();
  else if (k === 'escape') setModel('gpt-4.1');
  else if (/^[1-5]$/.test(k)) { ac(); setModel(ORDER[Number(k) - 1]); }
  else handled = false;
  if (handled) e.preventDefault();
});

new ResizeObserver(() => {
  renderStatic();
  render();
  renderOverlays();
}).observe(plotEl);

buildTabs();
renderStatic();
render();
updateUI();

fetch('data/codex-sessions.json')
  .then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
  .then(j => { measured = derive(j); })
  .catch(err => console.warn('Using built-in Codex medians:', err.message))
  .finally(() => { renderStatic(); render(); renderOverlays(); updateUI(); });
