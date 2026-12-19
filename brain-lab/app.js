import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const appEl = $('app');
const params = new URLSearchParams(location.search);
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|localhost|\[::1\])$/.test(location.hostname);
const DEFAULT_API = 'http://127.0.0.1:8790';
// Only talk to a local model when the page itself is local (avoids browser local-network prompts on GitHub Pages).
const API = params.get('api') || (location.port === '8790' && LOOPBACK ? location.origin : LOOPBACK ? DEFAULT_API : null);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Render on demand: an idle brain must not compete with the model for the GPU while it answers.
let dirty = true, lastRender = 0;
function markDirty() { dirty = true; }
const FOV = 34;
const MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace';
const SANS = 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
// Display-space (sRGB) colours, used as-is by the point shader and the slab canvas.
const rgb = (hex) => new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
const NEG = rgb('#4cb8ff');
const POS = rgb('#ff9a4a');

const minus = (s) => s.replace('-', '−');
const fmtVal = (v, d = 4) => minus(v.toFixed(d)).replace(/^0\.0+$/, '0.' + '0'.repeat(d));
const fmtMult = (m) => minus(String(+m.toFixed(3)));
const fmtInt = (n) => n.toLocaleString('en-US');
const ease = {
  out: (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k)),
  inOut: (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
};

// ---------------------------------------------------------------------------
// Data: every point is one real bf16 weight of Qwen3.5-0.8B (see tools/build_brain.py)
// ---------------------------------------------------------------------------
const [meta, buf, recorded] = await Promise.all([
  fetch('./data/brain.json').then((r) => r.json()),
  fetch('./data/brain.bin').then((r) => r.arrayBuffer()),
  fetch('./data/recorded.json').then((r) => r.json()),
]);
const N = meta.points;
const arr = (name, Ctor) => new Ctor(buf, meta.layout[name].offset, meta.layout[name].length);
const posQ = arr('pos', Int16Array);
const nrmQ = arr('nrm', Int8Array);
const shadeQ = arr('shade', Uint8Array);
const regionA = arr('region', Uint8Array);
const tensorA = arr('tensor', Uint8Array);
const flagsA = arr('flags', Uint8Array);
const rowA = arr('row', Uint32Array);
const colA = arr('col', Uint16Array);
const bitsA = arr('bits', Uint16Array);
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
const bf16 = (b) => ((u32[0] = b << 16), f32[0]);

const TOKEN_REGION = meta.token_region;
const anchors = meta.anchors.map((a) => ({ ...a, p: new THREE.Vector3(...a.pos), n: new THREE.Vector3(...a.normal) }));
const downStd = (L) => meta.tensors.find((t) => t.name === `layers.${L}.mlp.down_proj.weight`).std;
const shortTensor = (name) => name.replace(/^layers\.\d+\./, '').replace(/\.weight$/, '');

const position = new Float32Array(N * 3);
const normal = new Float32Array(N * 3);
const value = new Float32Array(N);
const invStd = new Float32Array(N);
const shade = new Float32Array(N);
const region = new Float32Array(N);
const flags = new Float32Array(N);
const delay = new Float32Array(N);
for (let i = 0; i < N; i++) {
  for (let k = 0; k < 3; k++) {
    position[i * 3 + k] = posQ[i * 3 + k] * meta.pos_scale;
    normal[i * 3 + k] = nrmQ[i * 3 + k] / 127;
  }
  value[i] = bf16(bitsA[i]);
  invStd[i] = 1 / meta.tensors[tensorA[i]].std;
  shade[i] = shadeQ[i] / 255;
  region[i] = regionA[i];
  flags[i] = flagsA[i];
  delay[i] = (regionA[i] / TOKEN_REGION) * 0.3 + Math.random() * 0.12;
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: params.get('aa') !== '0', alpha: false, powerPreference: 'high-performance' });
// 242k points at full Retina resolution saturate the GPU when zoomed; 1.5x looks the same on stage.
// ?dpr=N pins the resolution and turns off the automatic downgrade below.
const DPR_PINNED = params.has('dpr');
const DPR_MAX = Math.min(devicePixelRatio, +params.get('dpr') || 1.5);
const DPR_LEVELS = [...new Set([DPR_MAX, 1.25, 1, 0.8].filter((d) => d <= DPR_MAX))];
let dprLevel = 0;
renderer.setPixelRatio(DPR_LEVELS[0]);
renderer.setClearColor('#07090d');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 4000);
const HOME = { target: new THREE.Vector3(0, -6, 0), pos: new THREE.Vector3(0.36, 0.26, 0.9).normalize().multiplyScalar(420) };
camera.position.copy(HOME.pos);
const controls = new OrbitControls(camera, canvas);
controls.target.copy(HOME.target);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.zoomToCursor = true;
controls.minDistance = 4;
controls.maxDistance = 900;
controls.rotateSpeed = 0.7;
controls.addEventListener('change', markDirty);
controls.update();

// Matrix wall: the same points laid out as 25 flat weight matrices (24 layers + token table), facing the camera.
const grid = new Float32Array(N * 3);
const cellW = new Float32Array(N);
const WALL_NORMAL = HOME.pos.clone().sub(HOME.target).normalize();
{
  const f = HOME.target.clone().sub(HOME.pos).normalize();
  const r = new THREE.Vector3().crossVectors(f, camera.up).normalize();
  const u = new THREE.Vector3().crossVectors(r, f);
  const byRegion = Array.from({ length: TOKEN_REGION + 1 }, () => []);
  for (let i = 0; i < N; i++) byRegion[regionA[i]].push(i);
  const S = 30, GAP = 6, COLS = 5, ASPECT = 3.5; // cells shaped like a number: 7 glyphs wide, 1 tall
  byRegion.forEach((ids, s) => {
    ids.sort((a, b) => tensorA[a] - tensorA[b] || rowA[a] - rowA[b] || colA[a] - colA[b]);
    const kx = Math.max(1, Math.round(Math.sqrt(ids.length / ASPECT)));
    const cw = S / kx, ch = cw / ASPECT;
    const cx = ((s % COLS) - (COLS - 1) / 2) * (S + GAP);
    const cy = ((COLS - 1) / 2 - Math.floor(s / COLS)) * (S + GAP);
    ids.forEach((i, j) => {
      cellW[i] = cw;
      const x = cx + ((j % kx) + 0.5) * cw - S / 2;
      const y = cy + S / 2 - (Math.floor(j / kx) + 0.5) * ch;
      const p = HOME.target.clone().addScaledVector(r, x).addScaledVector(u, y);
      grid[i * 3] = p.x; grid[i * 3 + 1] = p.y; grid[i * 3 + 2] = p.z;
    });
  });
}

// Digit glyphs (0-9, minus, point) so zoomed-in points render their actual value.
function glyphTexture() {
  const cw = 48, chh = 96, chars = '0123456789−.';
  const c = document.createElement('canvas');
  c.width = cw * chars.length; c.height = chh;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.font = `600 78px ${MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...chars].forEach((ch, i) => g.fillText(ch, i * cw + cw / 2, chh / 2 + 4, cw - 4));
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
geometry.setAttribute('aGrid', new THREE.BufferAttribute(grid, 3));
geometry.setAttribute('aCellW', new THREE.BufferAttribute(cellW, 1));
geometry.setAttribute('aValue', new THREE.BufferAttribute(value, 1));
geometry.setAttribute('aInvStd', new THREE.BufferAttribute(invStd, 1));
geometry.setAttribute('aShade', new THREE.BufferAttribute(shade, 1));
geometry.setAttribute('aRegion', new THREE.BufferAttribute(region, 1));
geometry.setAttribute('aFlags', new THREE.BufferAttribute(flags, 1));
geometry.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1));
geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 500);

const gl = renderer.getContext();
const uniforms = {
  uScale: { value: 1 },
  uDpr: { value: 1 },
  uMaxSize: { value: Math.min(gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1], 180) },
  uDot: { value: 1.25 },
  uMorph: { value: REDUCED ? 1 : 0 },
  uTime: { value: 0 },
  uHover: { value: -1 },
  uSelect: { value: -1 },
  uEditLayer: { value: -1 },
  uEditMult: { value: 1 },
  uGlyphs: { value: glyphTexture() },
  uNeg: { value: NEG },
  uPos: { value: POS },
};

const glyphShader = /* glsl */ `
  float glyph(float slot, float v) {
    float places = abs(v) >= 99.9995 ? 2.0 : abs(v) >= 9.99995 ? 3.0 : 4.0;
    float N = floor(abs(v) * pow(10.0, places) + 0.5);
    if (slot < 0.5) return v < 0.0 ? 10.0 : -1.0;
    float point = 6.0 - places;
    if (slot == point) return 11.0;
    float exponent = slot < point ? 5.0 - slot : 6.0 - slot;
    return mod(floor(N / pow(10.0, exponent)), 10.0);
  }`;

const material = new THREE.ShaderMaterial({
  uniforms,
  alphaToCoverage: true,
  vertexShader: /* glsl */ `
    uniform float uScale, uDpr, uMaxSize, uDot, uMorph, uTime, uHover, uSelect, uEditLayer, uEditMult;
    uniform vec3 uNeg, uPos;
    attribute vec3 aGrid;
    attribute float aValue, aInvStd, aShade, aRegion, aFlags, aDelay, aCellW;
    varying vec3 vColor;
    varying float vDigits, vValue, vDotFrac, vBrain;
    void main() {
      float m = clamp((uMorph - aDelay) / 0.55, 0.0, 1.0);
      m = m * m * (3.0 - 2.0 * m);
      vec4 mv = modelViewMatrix * vec4(mix(aGrid, position, m), 1.0);
      gl_Position = projectionMatrix * mv;
      float dist = max(-mv.z, 1.0);

      bool target = mod(floor(aFlags * 0.5), 2.0) > 0.5;
      bool edited = target && abs(aRegion - uEditLayer) < 0.5;
      float v = edited ? aValue * uEditMult : aValue;
      vValue = v;

      float n = clamp(v * aInvStd / 2.2, -1.0, 1.0);
      vec3 mid = vec3(0.36, 0.40, 0.50);
      vec3 c = n < 0.0 ? mix(mid, uNeg, sqrt(-n)) : mix(mid, uPos, sqrt(n));

      vec3 nv = normalize(normalMatrix * normal);
      // Brain mode: dots on the far side of the surface are hidden anyway; skip them so they cost no pixels.
      if (m > 0.98 && dot(nv, normalize(-mv.xyz)) < -0.3) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 0.0;
        return;
      }
      float lam = 0.30 + 0.80 * max(dot(nv, normalize(vec3(-0.35, 0.6, 0.72))), 0.0);
      float rim = pow(1.0 - max(nv.z, 0.0), 3.0);
      float sulc = mix(0.42, 1.08, aShade);
      c *= mix(1.0, lam * sulc, m);
      c += m * rim * 0.10 * vec3(0.5, 0.7, 1.0);

      float hov = abs(aRegion - uHover) < 0.5 ? 1.0 : 0.0;
      float sel = abs(aRegion - uSelect) < 0.5 ? 1.0 : 0.0;
      c *= 1.0 + 0.5 * hov;
      if (target && (sel > 0.5 || edited)) {
        float pulse = 0.5 + 0.5 * sin(uTime * 3.2);
        c = c * (1.3 + 0.35 * pulse) + vec3(0.05);
      }
      vColor = c;

      // The cortex remains a shaded point surface at every scale. Matrix cells still magnify in place.
      vBrain = m;
      float labelPx = aCellW * uScale / dist;
      float zoom = m < 0.01 ? smoothstep(62.0, 98.0, labelPx / uDpr) : 0.0;
      vDigits = zoom;
      float dotPx = mix(aCellW * uScale / dist + 1.5 * uDpr, uDot * uScale / dist, m);
      dotPx = min(dotPx, mix(mix(26.0, 8.0, zoom), 14.0, m) * uDpr);
      float size = mix(dotPx, labelPx, zoom);
      gl_PointSize = clamp(size, 1.0, uMaxSize);
      vDotFrac = clamp(dotPx / max(size, 1.0), 0.0, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uGlyphs;
    varying vec3 vColor;
    varying float vDigits, vValue, vDotFrac, vBrain;
    ${glyphShader}
    void main() {
      vec2 pc = gl_PointCoord;
      float r = length(pc - 0.5);
      float sq = max(abs(pc.x - 0.5), abs(pc.y - 0.5));
      // matrices: square heatmap pixels; brain: round dots
      float dotA = vBrain < 0.5 ? step(sq, 0.5 * vDotFrac) : 1.0 - smoothstep(0.5 * vDotFrac - 0.06, 0.5 * vDotFrac, r);
      float alpha = dotA;
      vec3 col = vColor;
      if (vDigits > 0.001) {
        float slots = 7.0;
        float charH = (1.0 / slots) / 0.5;
        float y = (pc.y - 0.5) / charH + 0.5;
        float sx = pc.x * slots;
        float g = glyph(floor(sx), vValue);
        float a = 0.0;
        if (y > 0.0 && y < 1.0 && g >= 0.0) a = texture2D(uGlyphs, vec2((g + fract(sx)) / 12.0, 1.0 - y)).a;
        float chip = y > 0.05 && y < 0.95 && pc.x > 0.015 && pc.x < 0.985 ? 1.0 : 0.0;
        vec3 text = mix(vColor * 0.78 + 0.03, vec3(0.97), a);
        alpha = mix(dotA, max(chip, a), vDigits);
        col = mix(vColor, text, vDigits);
      }
      if (alpha < 0.04) discard;
      gl_FragColor = vec4(col, alpha);
    }`,
});
const points = new THREE.Points(geometry, material);
points.frustumCulled = false;
scene.add(points);

// Pick permanent anchors once, from the dataset's Poisson-spaced label flags.
const labelCandidates = [];
for (let i = 0; i < N; i += 4) {
  if (flagsA[i] & meta.flags.label) {
    const rank = (i / 4 * 0.618034) % 1;
    labelCandidates.push({ i, start: 26 + 87 * rank });
  }
}
const labelGeo = new THREE.BufferGeometry();
const labelBuffer = (n) => new THREE.BufferAttribute(new Float32Array(labelCandidates.length * n), n)
  .setUsage(THREE.DynamicDrawUsage);
const labelPositions = labelBuffer(3), labelInk = labelBuffer(4);
labelGeo.setAttribute('position', labelPositions);
labelGeo.setAttribute('aInk', labelInk);
labelGeo.setDrawRange(0, 0);
const labels = new THREE.Points(labelGeo, new THREE.ShaderMaterial({
  uniforms, transparent: true, depthWrite: false,
  vertexShader: /* glsl */ `
    uniform float uDpr, uMorph, uMaxSize, uEditLayer, uEditMult;
    attribute vec4 aInk;
    varying float vReveal, vValue;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vValue = aInk.y == uEditLayer ? aInk.x * uEditMult : aInk.x;
      vReveal = aInk.w * smoothstep(0.97, 1.0, uMorph);
      gl_Position = projectionMatrix * mv;
      // Lift only the depth, not the screen position: ink sits on this fold, behind nearer folds.
      vec4 lifted = projectionMatrix * (mv + vec4(0.0, 0.0, 0.7, 0.0));
      if (lifted.w > 1.0) gl_Position.z = lifted.z / lifted.w * gl_Position.w;
      gl_PointSize = min(aInk.z * uDpr, uMaxSize);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uGlyphs;
    uniform vec3 uNeg, uPos;
    varying float vReveal, vValue;
    ${glyphShader}
    void main() {
      vec2 p = gl_PointCoord;
      float y = (p.y - 0.5) * 3.5 + 0.5;
      if (y <= 0.0 || y >= 1.0) discard;
      float sx = p.x * 7.0;
      float g = glyph(floor(sx), vValue);
      float ink = g < 0.0 ? 0.0 : texture2D(uGlyphs, vec2((g + fract(sx)) / 12.0, 1.0 - y)).a;
      float backing = 0.75 * smoothstep(0.0, 0.09, min(y, 1.0 - y))
                           * smoothstep(0.0, 0.04, min(p.x, 1.0 - p.x));
      vec3 tint = mix(vValue < 0.0 ? uNeg : uPos, vec3(1.0), 0.68);
      gl_FragColor = vec4(mix(vec3(0.03, 0.04, 0.065), tint, ink), max(ink, backing) * vReveal);
    }`,
}));
labels.frustumCulled = false;
scene.add(labels);
await renderer.compileAsync(labels, camera, scene);

const labelView = new THREE.Matrix4(), labelProjection = new THREE.Matrix4();
const anchorPosition = new THREE.Vector3(), projected = new THREE.Vector3(), toEye = new THREE.Vector3(), nrm = new THREE.Vector3();
let labelScale = -1;
function updateVisibleLabels() {
  if (uniforms.uMorph.value <= 0.97) {
    labels.visible = false;
    labelScale = -1;
    return;
  }
  camera.updateMatrixWorld();
  const scale = uniforms.uScale.value / uniforms.uDpr.value;
  if (scale === labelScale && labelView.equals(camera.matrixWorldInverse) &&
      labelProjection.equals(camera.projectionMatrix)) return;
  labelScale = scale;
  labelView.copy(camera.matrixWorldInverse);
  labelProjection.copy(camera.projectionMatrix);
  const right = 2 * stageRight() / innerWidth - 1;
  let count = 0;
  for (const { i, start } of labelCandidates) {
    anchorPosition.fromArray(position, i * 3);
    projected.copy(anchorPosition).applyMatrix4(labelView);
    const depth = -projected.z;
    if (depth < camera.near || depth > camera.far) continue;
    const width = 5.2 * scale / depth;
    if (width <= start) continue;
    projected.applyMatrix4(labelProjection);
    const size = Math.min(width, 76), mx = size / innerWidth, my = size / (3.5 * innerHeight);
    if (projected.x < -1 - mx || projected.x > right + mx || Math.abs(projected.y) > 1 + my) continue;
    toEye.subVectors(camera.position, anchorPosition).normalize();
    const facing = nrm.fromArray(normal, i * 3).normalize().dot(toEye);
    const alpha = THREE.MathUtils.smoothstep(width, start, start + 35) * THREE.MathUtils.smoothstep(facing, 0.03, 0.65);
    if (alpha < 1 / 255) continue;
    labelPositions.setXYZ(count, anchorPosition.x, anchorPosition.y, anchorPosition.z);
    labelInk.setXYZW(count++, value[i], flagsA[i] & meta.flags.target ? regionA[i] : -2, size, alpha);
  }
  labels.visible = count > 0;
  labelGeo.setDrawRange(0, count);
  if (!count) return;
  for (const attr of [labelPositions, labelInk]) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count * attr.itemSize);
    attr.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// The raised block ("slab"): a real window of the selected layer's down_proj columns 2000-2999
// ---------------------------------------------------------------------------
const SLAB_PX = { w: 2048, h: 1152 };
const slabCanvas = Object.assign(document.createElement('canvas'), { width: SLAB_PX.w, height: SLAB_PX.h });
const sctx = slabCanvas.getContext('2d');
const slabTex = new THREE.CanvasTexture(slabCanvas);
slabTex.colorSpace = THREE.SRGBColorSpace;
slabTex.anisotropy = 8;
const slabMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(1, SLAB_PX.h / SLAB_PX.w),
  new THREE.MeshBasicMaterial({ map: slabTex, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
);
slabMesh.renderOrder = 10;
slabMesh.visible = false;
scene.add(slabMesh);
const tetherGeo = new THREE.BufferGeometry();
tetherGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
const tethers = new THREE.LineSegments(tetherGeo, new THREE.LineBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.45 }));
tethers.visible = false;
tethers.renderOrder = 5;
scene.add(tethers);

const slab = {
  open: false, layer: -1, k: 0, values: null, from: null, to: null, valueK: 1, live: false,
  start: { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 },
  end: { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 },
  savedView: null,
};
const ROWS = meta.slab.rows, COLS = meta.slab.cols;

function staticBlock(L) {
  return meta.slab.bits[L].map(bf16);
}

function drawSlab() {
  const g = sctx, W = SLAB_PX.w, H = SLAB_PX.h, L = slab.layer;
  const e = state.edit && state.edit.layer === L ? state.edit : null;
  const std = downStd(L);
  g.clearRect(0, 0, W, H);
  g.save();
  g.beginPath();
  g.roundRect(6, 6, W - 12, H - 12, 44);
  g.fillStyle = 'rgba(10, 13, 20, 0.95)';
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = e ? 'rgba(255, 179, 92, 0.85)' : 'rgba(125, 211, 252, 0.55)';
  g.stroke();
  g.clip();

  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.fillStyle = '#f4f6fa';
  g.font = `680 92px ${SANS}`;
  g.fillText(`Layer ${L}`, 92, 150);
  const lw = g.measureText(`Layer ${L}`).width;
  g.fillStyle = '#b4bccb';
  g.font = `500 54px ${SANS}`;
  g.fillText('  ·  neurons 2000–2999', 92 + lw, 150);
  g.textAlign = 'right';
  if (e) {
    g.font = `750 76px ${MONO}`;
    const txt = `× ${fmtMult(e.multiplier)}`;
    const tw = g.measureText(txt).width;
    g.fillStyle = 'rgba(255, 179, 92, 0.18)';
    g.beginPath();
    g.roundRect(W - 92 - tw - 36, 78, tw + 72, 100, 50);
    g.fill();
    g.fillStyle = '#ffc47e';
    g.fillText(txt, W - 92, 153);
  } else {
    g.fillStyle = '#8b95a7';
    g.font = `500 46px ${SANS}`;
    g.fillText('1,024 × 1,000 numbers', W - 92, 146);
  }

  const x0 = 200, y0 = 300, cw = (W - x0 - 60) / COLS, ch = (H - y0 - 110) / ROWS;
  g.font = `500 38px ${MONO}`;
  g.fillStyle = '#7d8798';
  g.textAlign = 'center';
  for (let c = 0; c < COLS; c++) g.fillText(String(meta.slab.c0 + c), x0 + c * cw + cw / 2, y0 - 30);
  g.textAlign = 'right';
  for (let r = 0; r < ROWS; r++) g.fillText(String(meta.slab.r0 + r), x0 - 34, y0 + r * ch + ch / 2 + 13);

  let fs = 62;
  g.font = `620 ${fs}px ${MONO}`;
  const widest = g.measureText('−0.0000').width;
  if (widest > cw - 34) fs = Math.floor((fs * (cw - 34)) / widest);
  g.font = `620 ${fs}px ${MONO}`;
  g.textAlign = 'center';
  const k = ease.out(slab.valueK);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      const v = slab.from[i] + (slab.to[i] - slab.from[i]) * k;
      const n = Math.max(-1, Math.min(1, v / std / 2.2));
      const tint = n < 0 ? NEG : POS;
      const a = 0.12 + 0.62 * Math.sqrt(Math.abs(n));
      g.fillStyle = `rgba(${(tint.x * 255) | 0}, ${(tint.y * 255) | 0}, ${(tint.z * 255) | 0}, ${a.toFixed(3)})`;
      g.beginPath();
      g.roundRect(x0 + c * cw + 7, y0 + r * ch + 7, cw - 14, ch - 14, 18);
      g.fill();
      g.fillStyle = Math.abs(n) > 0.75 ? '#0b0f16' : '#f4f6fa';
      g.fillText(fmtVal(v), x0 + c * cw + cw / 2, y0 + r * ch + ch / 2 + fs * 0.36);
    }
  }
  // the matrix keeps going: fade right and bottom edges
  let grad = g.createLinearGradient(W - 260, 0, W, 0);
  grad.addColorStop(0, 'rgba(10,13,20,0)');
  grad.addColorStop(1, 'rgba(10,13,20,0.92)');
  g.fillStyle = grad;
  g.fillRect(W - 260, y0 - 10, 260, H - y0);
  grad = g.createLinearGradient(0, H - 230, 0, H);
  grad.addColorStop(0, 'rgba(10,13,20,0)');
  grad.addColorStop(1, 'rgba(10,13,20,0.95)');
  g.fillStyle = grad;
  g.fillRect(0, H - 230, W, 230);

  g.textAlign = 'left';
  g.font = `560 38px ${SANS}`;
  g.fillStyle = slab.live ? '#9be7bd' : '#8b95a7';
  g.beginPath();
  g.arc(110, H - 62, 11, 0, Math.PI * 2);
  g.fill();
  const fileLabel = e && e.recorded ? `model file values × ${fmtMult(e.multiplier)} · offline preview` : 'read from the model file';
  g.fillText(slab.live ? 'read live from the running model' : fileLabel, 136, H - 49);
  g.restore();
  slabTex.needsUpdate = true;
  markDirty();
}

function setSlabValues(values, animate) {
  const current = slab.from && slab.to ? slab.from.map((f, i) => f + (slab.to[i] - f) * ease.out(slab.valueK)) : values;
  slab.from = animate ? current : values.slice();
  slab.to = values.slice();
  slab.valueK = animate ? 0 : 1;
  if (animate) tween('slab-values', 950, (k) => { slab.valueK = k; drawSlab(); }, (k) => k);
  else drawSlab();
}

async function loadBlock(L) {
  const e = state.edit && state.edit.layer === L ? state.edit.multiplier : 1;
  slab.live = false;
  setSlabValues(staticBlock(L).map((v) => v * e), false);
  if (conn.mode !== 'live') return;
  try {
    const r = await fetch(`${API}/api/block?layer=${L}`, { cache: 'no-store' });
    if (!r.ok) return;
    const b = await r.json();
    if (slab.layer !== L) return;
    slab.live = true;
    setSlabValues(b.values, false);
  } catch { /* keep the file values */ }
}

// Where the raised block sits: upper part of the current view, in front of the brain.
function slabEndPose(out) {
  const D = camera.position.distanceTo(controls.target) * 0.62;
  const visH = 2 * D * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const f = _f.set(0, 0, -1).applyQuaternion(camera.quaternion);
  const u = _u.set(0, 1, 0).applyQuaternion(camera.quaternion);
  out.p.copy(camera.position).addScaledVector(f, D).addScaledVector(u, visH * 0.14);
  out.q.copy(camera.quaternion);
  out.s = visH * 0.44 * (SLAB_PX.w / SLAB_PX.h);
}
const _f = new THREE.Vector3(), _u = new THREE.Vector3();

function openSlab(L) {
  if (state.morphing || uniforms.uMorph.value < 1) return;
  stopSway();
  if (!slab.open) slab.savedView = { pos: camera.position.clone(), target: controls.target.clone() };
  const a = anchors[L];
  slab.open = true;
  slab.layer = L;
  uniforms.uSelect.value = L;

  const dir = a.n.clone().add(new THREE.Vector3(0, 0.5, 0)).normalize();
  const target = a.p.clone().multiplyScalar(0.3).add(new THREE.Vector3(0, 52, 0));
  const camTo = target.clone().addScaledVector(dir, 470);
  flyTo(camTo, target, 1200);

  slab.start.p.copy(a.p);
  slab.start.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), a.n);
  slab.start.s = 6;
  slabMesh.visible = tethers.visible = true;
  slab.k = 0;
  tween('slab', 1250, (k) => { slab.k = k; }, ease.out);

  loadBlock(L);
  refreshApply();
  ui.slab.classList.remove('show');
  ui.slab.hidden = false;
}

function closeSlab() {
  if (!slab.open) return;
  slab.open = false;
  uniforms.uSelect.value = -1;
  ui.slab.classList.remove('show');
  tween('slab', 700, (k) => { slab.k = 1 - k; }, ease.inOut).then(() => {
    if (!slab.open) { slabMesh.visible = tethers.visible = false; ui.slab.hidden = true; }
  });
  if (slab.savedView) flyTo(slab.savedView.pos, slab.savedView.target, 1000);
}

const _v = new THREE.Vector3();
function updateSlab() {
  if (!slabMesh.visible) return;
  const k = slab.k;
  slabEndPose(slab.end);
  slabMesh.position.lerpVectors(slab.start.p, slab.end.p, k);
  slabMesh.quaternion.slerpQuaternions(slab.start.q, slab.end.q, k);
  ui.slab.classList.toggle('show', slab.open && k > 0.85);
  slabMesh.scale.setScalar(slab.start.s + (slab.end.s - slab.start.s) * k);
  slabMesh.material.opacity = Math.min(1, k * 2.2);
  slabMesh.updateMatrixWorld();

  const hw = 0.5, hh = 0.5 * SLAB_PX.h / SLAB_PX.w;
  const corners = [[-hw, hh], [hw, hh], [hw, -hh], [-hw, -hh]];
  const a = anchors[slab.layer];
  const pos = tetherGeo.attributes.position.array;
  corners.forEach(([x, y], i) => {
    _v.set(x, y, 0).applyMatrix4(slabMesh.matrixWorld);
    pos.set([a.p.x + x * 8, a.p.y + y * 8, a.p.z], i * 6);
    pos.set([_v.x, _v.y, _v.z], i * 6 + 3);
  });
  tetherGeo.attributes.position.needsUpdate = true;
  tethers.material.opacity = 0.45 * Math.min(1, k * 1.5);

  // multiplier control sits just above the block's top-right corner
  _v.set(hw, hh, 0).applyMatrix4(slabMesh.matrixWorld).project(camera);
  const x = (_v.x * 0.5 + 0.5) * innerWidth, y = (-_v.y * 0.5 + 0.5) * innerHeight;
  const box = ui.slab.getBoundingClientRect();
  const left = Math.max(12, Math.min(x - box.width, stageRight() - box.width - 16));
  ui.slab.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(12, y - box.height - 14))}px)`;
}

// ---------------------------------------------------------------------------
// Tweens + camera moves
// ---------------------------------------------------------------------------
const tweens = new Map();
function tween(key, ms, fn, curve = ease.out) {
  const prev = tweens.get(key);
  if (prev) prev.resolve();
  return new Promise((resolve) => tweens.set(key, { t0: performance.now(), ms: REDUCED ? 1 : ms, fn, curve, resolve }));
}
function runTweens(now) {
  for (const [key, t] of tweens) {
    const k = Math.min(1, (now - t.t0) / t.ms);
    t.fn(t.curve(k));
    if (k >= 1) { tweens.delete(key); t.resolve(); }
  }
}
function flyTo(pos, target, ms) {
  cancelWheelZoom();
  const p0 = camera.position.clone(), t0 = controls.target.clone();
  controls.enabled = false;
  return tween('camera', ms, (k) => {
    camera.position.lerpVectors(p0, pos, k);
    controls.target.lerpVectors(t0, target, k);
  }, ease.inOut).then(() => { if (!tweens.has('camera')) controls.enabled = true; });
}

// Gentle idle sway until the presenter touches the brain.
const sway = { on: !REDUCED, t0: performance.now(), base: new THREE.Spherical().setFromVector3(HOME.pos.clone().sub(HOME.target)) };
function stopSway() { sway.on = false; }
function updateSway(now) {
  if (!sway.on || tweens.has('camera')) return;
  const s = sway.base.clone();
  s.theta += 0.32 * Math.sin(((now - sway.t0) / 1000) * (Math.PI * 2 / 22));
  camera.position.setFromSpherical(s).add(controls.target);
}

// ---------------------------------------------------------------------------
// Layout: keep the brain centred in the space left of the chat panel
// ---------------------------------------------------------------------------
const chatEl = document.querySelector('.chat');
const chatLeft = () => chatEl.getBoundingClientRect().left;
const stageRight = () => Math.min(innerWidth, chatLeft());
let viewOff = -1;
function updateViewOffset(force) {
  const w = innerWidth, h = innerHeight;
  const off = Math.round(Math.max(0, (w - Math.min(w, chatLeft())) / 2));
  if (off === viewOff && !force) return false;
  viewOff = off;
  camera.setViewOffset(w, h, off, 0, w, h);
  camera.updateProjectionMatrix();
  return true;
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  updateViewOffset(true);
  const dpr = renderer.getPixelRatio();
  uniforms.uScale.value = (h * dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
  uniforms.uDpr.value = dpr;
  dirty = true;
}
addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------------------
// Hover + click on the brain (CPU pick against the real point positions)
// ---------------------------------------------------------------------------
const ui = {
  hover: $('hover'), pin: $('pin'), slab: $('slab-ui'), mult: $('mult'), apply: $('apply'), note: $('slab-note'),
  reset: $('reset'), morph: $('morph'), badge: $('brain-state'), badgeText: $('brain-state-text'),
};
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let pointer = null;
let pickQueued = false;

const inMatrix = () => uniforms.uMorph.value <= 0;
function pick(cx, cy) {
  const mv = uniforms.uMorph.value;
  if (state.morphing || (mv > 0 && mv < 1)) return -1;
  const P = mv >= 1 ? position : grid;
  ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const { origin: o, direction: d } = raycaster.ray;
  const tol = (7 * 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / innerHeight;
  // brain: front-most point near the ray; flat matrices: the cell closest to the ray
  let best = -1, bestScore = Infinity;
  for (let i = 0, j = 0; i < N; i++, j += 3) {
    const x = P[j] - o.x, y = P[j + 1] - o.y, z = P[j + 2] - o.z;
    const t = x * d.x + y * d.y + z * d.z;
    if (t <= 0) continue;
    const perp2 = x * x + y * y + z * z - t * t;
    const r = mv >= 1 ? tol * t : Math.max(tol * t, cellW[i] * 0.5);
    if (perp2 >= r * r) continue;
    const score = mv >= 1 ? t : perp2;
    if (score < bestScore) { best = i; bestScore = score; }
  }
  return best;
}

function flyHome() { return flyTo(HOME.pos, HOME.target, 1000); }
// Matrices: fly straight at a cell, close enough that its neighbours read as numbers.
function zoomToCell(i) {
  const p = new THREE.Vector3(grid[i * 3], grid[i * 3 + 1], grid[i * 3 + 2]);
  const d = (cellW[i] * uniforms.uScale.value) / (125 * uniforms.uDpr.value);
  flyTo(p.clone().addScaledVector(WALL_NORMAL, d), p, 1100);
}

function currentValue(i) {
  const e = state.edit;
  const edited = e && regionA[i] === e.layer && flagsA[i] & meta.flags.target;
  return { v: edited ? value[i] * e.multiplier : value[i], edited };
}

function showHover(i, cx, cy) {
  if (i < 0) {
    ui.hover.hidden = true;
    if (uniforms.uHover.value !== -1) markDirty();
    uniforms.uHover.value = -1;
    appEl.dataset.picking = '';
    return;
  }
  const L = regionA[i];
  const t = meta.tensors[tensorA[i]];
  const { v, edited } = currentValue(i);
  const sign = v < 0 ? 'neg' : 'pos';
  const was = edited ? ` <small>was ${fmtVal(value[i])}</small>` : '';
  let where, idx;
  if (L === TOKEN_REGION) {
    const tok = meta.tokens[rowA[i]] ?? '';
    where = `Token table · “${escapeHtml(tok)}”`;
    idx = `token ${fmtInt(rowA[i])} · dim ${colA[i]}`;
  } else {
    where = `Layer ${L} · ${shortTensor(t.name)}`;
    idx = `[${rowA[i]}, ${colA[i]}]`;
  }
  ui.hover.innerHTML = `<div class="val ${sign}">${fmtVal(v)}${was}</div><div class="where">${where}</div><div class="idx">${idx}</div>`;
  ui.hover.hidden = false;
  const bw = ui.hover.offsetWidth, bh = ui.hover.offsetHeight;
  const x = Math.min(cx + 22, stageRight() - bw - 12), y = Math.min(cy + 22, innerHeight - bh - 12);
  ui.hover.style.transform = `translate(${x}px, ${y}px)`;
  if (uniforms.uHover.value !== (L === TOKEN_REGION ? -1 : L)) markDirty();
  uniforms.uHover.value = L === TOKEN_REGION ? -1 : L;
  appEl.dataset.picking = L === TOKEN_REGION && !inMatrix() ? '' : 'region';
}

canvas.addEventListener('pointermove', (ev) => {
  pointer = { x: ev.clientX, y: ev.clientY };
  if (pickQueued || zoomGoal !== null) return;
  pickQueued = true;
  requestAnimationFrame(() => {
    pickQueued = false;
    if (pointer && zoomGoal === null) showHover(pick(pointer.x, pointer.y), pointer.x, pointer.y);
  });
});
canvas.addEventListener('pointerleave', () => { pointer = null; showHover(-1); });

// OrbitControls damps rotation/pan, but applies each wheel notch (including trackpad pinch) in one step.
// Accumulate that same multiplicative dolly and approach it along the cursor ray between input events.
const zoomCursor = new THREE.Vector2(), zoomForward = new THREE.Vector3();
let zoomGoal = null, zoomTime = 0, zoomSign = 0;
function cancelWheelZoom() { zoomGoal = null; }
controls.addEventListener('start', cancelWheelZoom);
canvas.addEventListener('wheel', (ev) => {
  if (!controls.enabled || !controls.enableZoom || controls.state !== -1 || slab.open ||
      state.morphing || uniforms.uMorph.value < 1 || !ev.deltaY) return;
  ev.preventDefault();
  ev.stopImmediatePropagation();
  stopSway();
  if (!ui.hover.hidden) showHover(-1);
  const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 100 : 1;
  const delta = THREE.MathUtils.clamp(ev.deltaY * unit * (ev.ctrlKey ? 10 : 1), -480, 480);
  const sign = Math.sign(delta);
  if (zoomGoal === null || sign !== zoomSign) {
    zoomGoal = controls.getDistance();
    zoomTime = performance.now();
  }
  zoomSign = sign;
  zoomGoal = THREE.MathUtils.clamp(zoomGoal * Math.pow(0.95, -delta * 0.01 * controls.zoomSpeed),
    controls.minDistance, controls.maxDistance);
  zoomCursor.set(ev.clientX / innerWidth * 2 - 1, 1 - ev.clientY / innerHeight * 2);
}, { capture: true, passive: false });

function advanceWheelZoom(now) {
  if (zoomGoal === null) return;
  const radius = controls.getDistance();
  const dt = THREE.MathUtils.clamp(now - zoomTime, 0, 50);
  zoomTime = now;
  const step = REDUCED ? 1 : -Math.expm1(-dt / 48);
  const next = Math.abs(radius - zoomGoal) < 0.01 ? zoomGoal : radius + (zoomGoal - radius) * step;
  raycaster.setFromCamera(zoomCursor, camera);
  camera.position.addScaledVector(raycaster.ray.direction, radius - next);
  controls.target.copy(camera.position).addScaledVector(camera.getWorldDirection(zoomForward), next);
  if (next === zoomGoal) cancelWheelZoom();
}

let down = null;
canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY, t: performance.now() }; cancelWheelZoom(); stopSway(); });
canvas.addEventListener('pointerup', (ev) => {
  if (!down) return;
  const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
  const quick = performance.now() - down.t < 600;
  down = null;
  if (moved > 6 || !quick) return;
  const i = pick(ev.clientX, ev.clientY);
  if (inMatrix()) {
    if (i >= 0) zoomToCell(i);
    else flyHome();
  } else if (i >= 0 && regionA[i] !== TOKEN_REGION) openSlab(regionA[i]);
  else if (i < 0) closeSlab();
});
canvas.addEventListener('wheel', stopSway, { passive: true });
ui.pin.addEventListener('click', () => openSlab(14));
addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (slab.open) closeSlab();
  else if (inMatrix()) flyHome();
});

function updatePin() {
  const a = anchors[14];
  const facing = a.n.dot(_v.copy(camera.position).sub(a.p)) > 0;
  const visible = facing && !slab.open && uniforms.uMorph.value >= 1 && !state.morphing;
  ui.pin.hidden = !visible;
  if (!visible) return;
  _v.copy(a.p).project(camera);
  const t = `translate(${Math.round((_v.x * 0.5 + 0.5) * innerWidth)}px, ${Math.round((-_v.y * 0.5 + 0.5) * innerHeight)}px)`;
  if (ui.pin.style.transform !== t) ui.pin.style.transform = t;
}

// ---------------------------------------------------------------------------
// Matrices ⇄ brain
// ---------------------------------------------------------------------------
const state = { edit: null, morphing: false };
async function morphTo(target, ms = 3200) {
  if (state.morphing) return;
  cancelWheelZoom();
  state.morphing = true;
  closeSlab();
  showHover(-1);
  const from = uniforms.uMorph.value;
  if (!sway.on && camera.position.distanceTo(HOME.pos) > 1) flyHome();
  await tween('morph', ms, (k) => { uniforms.uMorph.value = from + (target - from) * k; }, ease.inOut);
  state.morphing = false;
}
ui.morph.addEventListener('click', () => { stopSway(); morphTo(uniforms.uMorph.value >= 1 ? 0 : 1, 2600); });

// ---------------------------------------------------------------------------
// Edits (live: the server multiplies the real tensor; recorded: display only)
// ---------------------------------------------------------------------------
function setEdit(e) {
  const prev = state.edit;
  state.edit = e;
  const from = uniforms.uEditMult.value;
  if (e) {
    if (!prev || prev.layer !== e.layer) { uniforms.uEditLayer.value = e.layer; uniforms.uEditMult.value = 1; }
    const start = uniforms.uEditMult.value;
    tween('edit', 950, (k) => { uniforms.uEditMult.value = start + (e.multiplier - start) * k; });
  } else if (prev) {
    tween('edit', 700, (k) => { uniforms.uEditMult.value = from + (1 - from) * k; }).then(() => {
      if (!state.edit) uniforms.uEditLayer.value = -1;
    });
  }
  ui.badge.dataset.state = e ? 'edited' : 'original';
  ui.badgeText.textContent = e
    ? `edited · layer ${e.layer} × ${fmtMult(e.multiplier)}${e.recorded ? ' · recorded' : ''}`
    : 'original brain';
  ui.reset.hidden = !e;
  if (slab.open) drawSlab();
  refreshApply();
}

const sameEdit = (a, b) => (!a && !b) || (a && b && a.layer === b.layer && a.multiplier === b.multiplier);

function refreshApply() {
  const m = parseFloat(ui.mult.value);
  const e = state.edit;
  const applied = e && e.layer === slab.layer && e.multiplier === m;
  ui.apply.classList.toggle('done', !!applied);
  ui.apply.textContent = applied ? 'Applied' : 'Apply';
  ui.apply.disabled = !!applied || state.applying;
  if (!state.applying) {
    ui.note.classList.remove('warn');
    ui.note.textContent = applied ? `${fmtInt(1024000)} numbers changed` : '';
  }
}

async function applyEdit() {
  const L = slab.layer;
  const m = parseFloat(ui.mult.value);
  if (!Number.isFinite(m) || Math.abs(m) > 1000) {
    ui.note.textContent = 'Type a number, e.g. −3';
    ui.note.classList.add('warn');
    return;
  }
  if (conn.mode === 'live') {
    state.applying = true;
    ui.apply.disabled = true;
    ui.apply.textContent = conn.busy ? 'Waiting…' : 'Applying…';
    try {
      const r = await fetch(`${API}/api/edit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ layer: L, multiplier: m }) });
      const s = await r.json();
      if (!r.ok) throw new Error(s.error || r.status);
      state.applying = false;
      setEdit(s.edit);
      if (slab.layer === L) { slab.live = true; setSlabValues(s.block.values, true); }
    } catch (err) {
      state.applying = false;
      refreshApply();
      ui.note.textContent = 'Could not reach the model server';
      ui.note.classList.add('warn');
    }
    return;
  }
  const rec = recorded.edit;
  if (L === rec.layer && m === rec.multiplier) {
    setEdit({ layer: L, multiplier: m, recorded: true });
    slab.live = false;
    setSlabValues(staticBlock(L).map((v) => v * m), true);
    ui.note.textContent = 'Offline: recorded answers only';
  } else {
    ui.note.textContent = `Offline. Start brain-lab/start.sh to edit live`;
    ui.note.classList.add('warn');
  }
}
ui.apply.addEventListener('click', applyEdit);
ui.mult.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') applyEdit(); });
ui.mult.addEventListener('input', refreshApply);
ui.mult.addEventListener('focus', () => ui.mult.select());

async function resetBrain() {
  if (conn.mode === 'live' && state.edit && !state.edit.recorded) {
    ui.reset.disabled = true;
    try {
      const r = await fetch(`${API}/api/reset`, { method: 'POST' });
      if (!r.ok) throw new Error(r.status);
      setEdit((await r.json()).edit);
    } catch {
      ui.reset.disabled = false;
      return;
    } finally {
      ui.reset.disabled = false;
    }
  } else {
    setEdit(null);
  }
  if (slab.open) {
    const L = slab.layer;
    if (conn.mode === 'live') {
      try {
        const b = await (await fetch(`${API}/api/block?layer=${L}`, { cache: 'no-store' })).json();
        slab.live = true;
        setSlabValues(b.values, true);
        return;
      } catch { /* fall through */ }
    }
    slab.live = false;
    setSlabValues(staticBlock(L), true);
  }
}
ui.reset.addEventListener('click', resetBrain);

// ---------------------------------------------------------------------------
// Connection to the local model server
// ---------------------------------------------------------------------------
const connEl = $('conn');
const conn = { mode: API ? 'connecting' : 'offline', busy: false };
function setConn(mode, detail) {
  const changed = conn.mode !== mode;
  conn.mode = mode;
  connEl.dataset.conn = mode;
  $('chat-open').dataset.conn = mode;
  connEl.textContent = { live: 'live · this laptop', loading: 'loading model…', connecting: 'connecting…', offline: 'offline · recorded', error: 'model error' }[mode];
  connEl.title = detail || (mode === 'offline' ? `No model server at ${API || 'localhost'} — run brain-lab/start.sh` : '');
  if (changed && mode === 'live' && slab.open) loadBlock(slab.layer);
  if (changed && mode !== 'live' && state.edit && !state.edit.recorded) setEdit(null);
  if (changed && mode === 'live' && state.edit && state.edit.recorded) setEdit(null);
  $('log').dataset.empty = mode === 'offline' ? 'Model offline. Recorded answers only.' : 'Ask the model something.';
}
async function poll() {
  if (!API) { setConn('offline'); return; }
  try {
    const r = await fetch(`${API}/api/state`, { cache: 'no-store', signal: AbortSignal.timeout(1800) });
    const s = await r.json();
    conn.busy = s.busy;
    if (s.state === 'ready') {
      setConn('live');
      const local = state.edit && !state.edit.recorded ? state.edit : null;
      if (!state.applying && !sameEdit(local, s.edit)) {
        setEdit(s.edit);
        if (slab.open) loadBlock(slab.layer);
      }
      if (s.params) $('param-count').textContent = fmtInt(s.params);
    } else setConn(s.state === 'loading' ? 'loading' : 'error', s.error);
  } catch {
    setConn('offline');
  }
  setTimeout(poll, conn.mode === 'offline' ? 5000 : 2000);
}

// ---------------------------------------------------------------------------
// Chat (each question is sent alone: no history, so earlier answers can't leak in)
// ---------------------------------------------------------------------------
const logEl = $('log');
const qEl = $('q');
const sendEl = $('send');
const chipEl = document.querySelector('.chip');
let streaming = null;

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
function renderAnswer(text) {
  return escapeHtml(text.replace(/^\*\s+/gm, '• '))
    .split('**')
    .map((part, i) => (i % 2 ? `<strong>${part}</strong>` : part))
    .join('')
    .replace(/\n/g, '<br>');
}
function scrollLog() { logEl.scrollTop = logEl.scrollHeight; }
function addMsg(cls, html) {
  const el = document.createElement('div');
  el.className = `msg ${cls}`;
  el.innerHTML = html;
  logEl.append(el);
  scrollLog();
  return el;
}
function addBot(edit, recordedMode) {
  const el = addMsg('bot', '<div class="meta"><span class="tag"></span><span class="time"></span></div><div class="text typing"></div>');
  setBotTag(el, edit, recordedMode);
  return el;
}
function setBotTag(el, edit, recordedMode) {
  el.classList.toggle('edited', !!edit);
  el.classList.toggle('recorded', !!recordedMode);
  const brain = edit ? `edited brain · L${edit.layer} × ${fmtMult(edit.multiplier)}` : 'original brain';
  el.querySelector('.tag').textContent = recordedMode ? `recorded · ${brain}` : brain;
}
function setSending(on) {
  sendEl.classList.toggle('stop', on);
  sendEl.textContent = on ? '■' : '↑';
  sendEl.setAttribute('aria-label', on ? 'Stop' : 'Send');
  chipEl.disabled = on;
}

async function ask(q) {
  q = q.trim();
  if (!q || streaming) return;
  addMsg('user', escapeHtml(q));
  qEl.value = '';
  if (conn.mode === 'live') return askLive(q);
  return askRecorded(q);
}

async function askLive(q) {
  const el = addBot(state.edit, false);
  const textEl = el.querySelector('.text');
  const ctrl = new AbortController();
  streaming = ctrl;
  setSending(true);
  let text = '';
  const t0 = performance.now();
  try {
    const res = await fetch(`${API}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: q }), signal: ctrl.signal });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let pending = '';
    for (;;) {
      const { value: chunk, done } = await reader.read();
      if (done) break;
      pending += dec.decode(chunk, { stream: true });
      let cut;
      while ((cut = pending.indexOf('\n\n')) >= 0) {
        const line = pending.slice(0, cut);
        pending = pending.slice(cut + 2);
        if (!line.startsWith('data: ')) continue;
        const ev = JSON.parse(line.slice(6));
        if (ev.type === 'start') setBotTag(el, ev.edit, false);
        else if (ev.type === 'token') { text += ev.text; textEl.innerHTML = renderAnswer(text); scrollLog(); }
        else if (ev.type === 'done') el.querySelector('.time').textContent = `${ev.seconds.toFixed(1)} s`;
        else if (ev.type === 'error') throw new Error(ev.error);
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') el.querySelector('.time').textContent = 'stopped';
    else addMsg('note', `Model error: ${escapeHtml(String(err.message || err))}`);
  } finally {
    textEl.classList.remove('typing');
    if (!text) textEl.textContent = '…';
    el.querySelector('.time').textContent ||= `${((performance.now() - t0) / 1000).toFixed(1)} s`;
    streaming = null;
    setSending(false);
  }
}

const normQ = (s) => s.toLowerCase().replace(/what's/g, 'what is').replace(/[^a-z0-9]+/g, ' ').trim();
async function askRecorded(q) {
  const t = recorded.transcripts.find((x) => normQ(x.prompt) === normQ(q));
  if (!t) {
    addMsg('note', `The live model is offline, so only recorded answers are available (try “${escapeHtml(recorded.transcripts[0].prompt)}”). Start it with <code>brain-lab/start.sh</code>.`);
    return;
  }
  const edit = state.edit && state.edit.recorded ? state.edit : null;
  const el = addBot(edit, true);
  const textEl = el.querySelector('.text');
  const full = (edit ? t.edited : t.original).replace(/\.\.\.$/, '…');
  const shown = full.length > 360 ? full.slice(0, 360).replace(/\s+\S*$/, '') + ' …' : full;
  streaming = { abort() {} };
  setSending(true);
  for (let i = 0; i <= shown.length; i += 3) {
    textEl.innerHTML = renderAnswer(shown.slice(0, i));
    scrollLog();
    await new Promise((r) => setTimeout(r, 16));
  }
  textEl.innerHTML = renderAnswer(shown);
  textEl.classList.remove('typing');
  el.querySelector('.time').textContent = 'not live';
  streaming = null;
  setSending(false);
}

$('ask').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (streaming) { streaming.abort(); return; }
  ask(qEl.value);
});
chipEl.addEventListener('click', () => ask(chipEl.dataset.q));
$('clear').addEventListener('click', () => { if (!streaming) logEl.replaceChildren(); });

// Collapse / expand the chat so the brain can take the whole stage.
const chatOpenEl = $('chat-open');
const collapseEl = $('collapse');
function setChatCollapsed(collapsed) {
  appEl.dataset.chat = collapsed ? 'collapsed' : 'open';
  chatEl.inert = collapsed;
  chatOpenEl.hidden = !collapsed;
  collapseEl.setAttribute('aria-expanded', String(!collapsed));
  (collapsed ? chatOpenEl : qEl).focus({ preventScroll: true });
}
collapseEl.addEventListener('click', () => setChatCollapsed(true));
chatOpenEl.addEventListener('click', () => setChatCollapsed(false));

// ---------------------------------------------------------------------------
// Loop
// ---------------------------------------------------------------------------
// If the browser itself stutters while the brain moves (frames below ~33 fps), render fewer pixels.
// Never goes back up until reload. Judged on the browser's real frame rate, not on our own 60 fps cap.
let prevRaf = 0, rafEma = 0, lastDprChange = 0;
function adaptResolution(now) {
  const dt = now - prevRaf;
  prevRaf = now;
  const moving = now - lastRender < 60;
  if (DPR_PINNED || !moving || dt > 120) return;
  rafEma = rafEma ? rafEma * 0.9 + dt * 0.1 : dt;
  if (rafEma > 30 && now - lastDprChange > 1000 && dprLevel < DPR_LEVELS.length - 1) {
    dprLevel++;
    lastDprChange = now;
    rafEma = 0;
    renderer.setPixelRatio(DPR_LEVELS[dprLevel]);
    resize();
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  adaptResolution(now);
  if (tweens.size || sway.on) dirty = true;
  runTweens(now);
  if (updateViewOffset()) dirty = true;
  updateSway(now);
  advanceWheelZoom(now);
  if (controls.update()) dirty = true;
  const pulsing = slab.open || state.edit;
  if (pulsing && now - lastRender > 50) dirty = true;
  // Cap at ~60 fps: 120 Hz displays would otherwise double the GPU work for no visible gain.
  if (!dirty || now - lastRender < 15) return;
  dirty = false;
  lastRender = now;
  uniforms.uTime.value = now / 1000;
  updateSlab();
  updatePin();
  updateVisibleLabels();
  renderer.render(scene, camera);
}
appEl.dataset.mode = 'ready';
setConn(conn.mode);
poll();
requestAnimationFrame(frame);
if (!REDUCED) setTimeout(() => morphTo(1, 3400), 700);
window.brainLab = { openSlab, closeSlab, morphTo, state, conn, slab, uniforms, camera, controls, anchors, renderer };
