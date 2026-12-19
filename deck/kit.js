/* Kit: shared helpers for hand-drawn reveal.js slides.
   Load after reveal.js, gsap, MorphSVGPlugin, DrawSVGPlugin and rough.js. Everything lives on window.Kit. */
(() => {
  gsap.registerPlugin(MorphSVGPlugin, DrawSVGPlugin);

  const INK = '#f3efe7', MUTED = '#a8a398', YEL = '#ffd45c', GREEN = '#6fcf97', RED = '#ff6f61';

  // Rough.js options. A fixed seed per shape keeps each drawing identical on every reload.
  const O = (seed, extra = {}) => ({ stroke: INK, strokeWidth: 4, roughness: 1.1, bowing: 1.3, seed, ...extra });

  // Drawing helpers for one slide's <svg class="abs-svg">. layer(name) finds <g data-g="name">.
  const sketch = section => {
    const svg = section.querySelector('.abs-svg');
    const rc = rough.svg(svg);
    const layer = name => svg.querySelector(`[data-g="${name}"]`) || svg;
    // Hand-drawn arrow from (x1, y1) to (x2, y2), bowed upward by `bend` px.
    const arrow = (g, x1, y1, x2, y2, seed, { bend = 18, color = INK, width = 4 } = {}) => {
      const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 - bend;
      const o = s => O(s, { stroke: color, strokeWidth: width });
      g.appendChild(rc.curve([[x1, y1], [cx, cy], [x2, y2]], o(seed)));
      const a = Math.atan2(y2 - cy, x2 - cx);
      for (const side of [-1, 1]) {
        const t = a + Math.PI + side * 0.45;
        g.appendChild(rc.line(x2, y2, x2 + 30 * Math.cos(t), y2 + 30 * Math.sin(t), o(seed + 10 + side)));
      }
    };
    return { svg, rc, layer, arrow };
  };

  // Plain SVG <path>, for strokes GSAP draws (DrawSVG) or morphs (MorphSVG).
  const path = (parent, d, attrs = {}) => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, v);
    parent.appendChild(p);
    return p;
  };

  // Side-view brain facing left, centred on (cx, cy). s = scale; s = 1 is about 600 px wide.
  const BRAIN = [[-290, 30], [-285, -70], [-230, -160], [-140, -215], [-30, -235], [80, -225], [180, -190], [255, -120],
                 [290, -30], [275, 60], [220, 115], [120, 140], [10, 150], [-100, 145], [-200, 120], [-265, 85]];
  const FOLDS = [
    'M40,-232 C10,-190 60,-160 30,-120 C0,-80 40,-60 10,-20',
    'M-215,70 C-150,40 -60,60 0,30 C40,10 90,10 130,-35',
    'M-235,-85 C-215,-115 -185,-115 -175,-85 C-165,-55 -135,-55 -120,-85',
    'M-175,-160 C-155,-185 -125,-185 -110,-160 C-95,-135 -65,-140 -55,-165',
    'M-170,0 C-150,25 -120,25 -105,0 C-90,-25 -60,-25 -45,0',
    'M100,-175 C120,-145 150,-145 165,-170 C180,-195 210,-190 220,-165',
    'M130,-85 C150,-60 180,-60 195,-85 C210,-110 240,-105 250,-80',
    'M-140,105 C-115,85 -85,85 -65,105 C-45,125 -15,120 0,100',
    'M195,20 C210,-5 235,-5 250,15',
    'M150,150 C150,205 230,215 270,170 C285,150 265,120 240,118',
    'M170,165 C200,180 235,178 255,160',
    'M60,152 C65,200 70,235 60,280',
    'M120,155 C118,200 125,240 118,280'
  ];
  const brain = (cx, cy, s = 1) => {
    let d = '';
    BRAIN.forEach((p, i) => {
      const n = BRAIN[(i + 1) % BRAIN.length];
      const a = [cx + p[0] * s, cy + p[1] * s], b = [cx + n[0] * s, cy + n[1] * s];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, vx = mx - cx, vy = my - (cy - 20 * s);
      const len = Math.hypot(vx, vy), bump = Math.hypot(b[0] - a[0], b[1] - a[1]) * (i % 2 ? 0.34 : 0.28);
      d += (i ? '' : `M${a[0]},${a[1]} `) +
        `Q${(mx + vx / len * bump).toFixed(1)},${(my + vy / len * bump).toFixed(1)} ${b[0]},${b[1]} `;
    });
    const folds = FOLDS.map(f => f.replace(/(-?\d+),(-?\d+)/g,
      (_, x, y) => `${(cx + x * s).toFixed(1)},${(cy + y * s).toFixed(1)}`));
    return { outline: d + 'Z', folds };
  };

  // Rounded rectangle centred on (cx, cy), as a path: the morph target for "brain becomes a box".
  const box = (cx, cy, w, h, r = 24) => {
    const x = cx - w / 2, y = cy - h / 2;
    return `M${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h - r} ` +
      `Q${x + w},${y + h} ${x + w - r},${y + h} H${x + r} Q${x},${y + h} ${x},${y + h - r} V${y + r} Q${x},${y} ${x + r},${y} Z`;
  };

  // Drive a paused GSAP timeline from the slide's `.fragment.step` markers.
  // Label s0 = no keypress, s1 = after the first →, and so on: → plays forward, ← jumps back.
  // An optional `enter` label placed before s0 plays each time the slide opens.
  const steps = (section, tl) => {
    const count = section.querySelectorAll('.fragment.step').length;
    const label = i => `s${Math.min(i, count)}`;
    const state = () => (Reveal.getIndices().f ?? -1) + 1;
    const here = () => Reveal.getCurrentSlide() === section;
    let at = 0;
    const open = () => {
      at = state();
      if (at === 0 && 'enter' in tl.labels) { tl.seek('enter').pause(); tl.tweenTo('s0'); }
      else tl.seek(label(at)).pause();
    };
    const move = () => {
      if (!here()) return;
      const st = state();
      if (st > at) tl.tweenTo(label(st)); else tl.seek(label(st)).pause();
      at = st;
    };
    Reveal.on('ready', () => { if (here()) open(); });
    Reveal.on('slidechanged', () => { if (here()) open(); });
    Reveal.on('fragmentshown', move);
    Reveal.on('fragmenthidden', move);
    if (Reveal.isReady() && here()) open();
  };

  window.Kit = { INK, MUTED, YEL, GREEN, RED, O, sketch, path, brain, box, steps };
})();
