import * as T from './three.module.min.js';
import { makeCorner } from './corner.js';

const $ = selector => document.querySelector(selector);
const canvas = $('canvas');
const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setClearColor(0x030508);
const V = T.Vector3;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(48, 1, .01, 160);
const loader = new T.TextureLoader();
const smooth = (time, start, duration) => T.MathUtils.smootherstep(time, start, start + duration);
const places = ['Gateway of India', 'Taj Mahal Palace', 'CSMT, Mumbai'];
const buttons = [...document.querySelectorAll('nav button')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const scan = elapsed => reducedMotion.matches || elapsed < 0 || elapsed > .76
  ? -3 : -1.2 + 2.4 * elapsed / .76;
let stage = 0, selected = 0, since = 0, yaw = -.3, tilt = .12, zoom = 1;
let origin, focus, hits, corner, query;
const forward = new V(0, 0, -1);
const move = new V();

async function load(file, type) {
  const response = await fetch(file);
  if (!response.ok) throw Error(`${file}: ${response.status}`);
  return response[type]();
}

function nearest(vectors, size, count, id) {
  const start = (count + id) * size;
  const norm = offset => {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += vectors[offset+i] ** 2;
    return Math.sqrt(sum);
  };
  const length = norm(start);
  return Array.from({length: count}, (_, index) => {
    let dot = 0;
    const offset = index * size;
    for (let i = 0; i < size; i++) dot += vectors[start+i] * vectors[offset+i];
    return {index, score: dot / (length * norm(offset))};
  }).sort((a,b) => b.score - a.score).slice(0, 5);
}

function photoField(atlas, positions) {
  const geometry = new T.InstancedBufferGeometry();
  const plane = new T.PlaneGeometry(1, 1);
  geometry.index = plane.index;
  geometry.attributes = {...plane.attributes};
  geometry.instanceCount = positions.length;
  const locations = positions.map(([x,y,z]) => new V(x*9, y*5.3, z*7));
  geometry.setAttribute('center', new T.InstancedBufferAttribute(new Float32Array(locations.flatMap(v => v.toArray())), 3));
  const ranks = new T.InstancedBufferAttribute(new Float32Array(positions.length), 1);
  geometry.setAttribute('rank', ranks);
  const uniforms = {
    sheet: {value:atlas}, grid: {value:new T.Vector2(32, Math.ceil(positions.length/32))},
    dim: {value:0}, lock: {value:0}, fade: {value:0}, scanX: {value:-3},
    targets: {value:Array.from({length:5}, () => new V())}
  };
  const field = new T.Mesh(geometry, new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute vec3 center;
      attribute float rank;
      uniform float lock, dim, scanX;
      uniform vec3 targets[5];
      uniform vec2 grid;
      varying vec2 tile, local;
      varying float light, chosen, highlight;
      void main() {
        vec3 p = (modelViewMatrix * vec4(center,1.)).xyz;
        float w = 1.15;
        chosen = step(.5, rank);
        light = mix(.98,.28,smoothstep(13.,45.,-p.z)) * smoothstep(1.,5.,-p.z);
        if (rank > 0.) {
          vec3 target = targets[int(rank)-1];
          p = mix(p,vec3(target.xy,-2.),lock);
          w = mix(w,target.z,lock);
          light = mix(light,1.,dim);
        } else {
          light *= 1.-.89*dim;
        }
        float x = projectionMatrix[0][0]*p.x/max(.01,-p.z);
        highlight = 1.-smoothstep(0.,.16,abs(x-scanX));
        w *= 1.+.48*highlight;
        p.xy += position.xy * vec2(w,w/1.5);
        gl_Position = projectionMatrix * vec4(p,1.);
        float id = float(gl_InstanceID);
        local = uv;
        tile = (vec2(mod(id,grid.x),grid.y-1.-floor(id/grid.x))+mix(vec2(.012),vec2(.988),uv))/grid;
      }`,
    fragmentShader: `
      uniform sampler2D sheet;
      uniform float dim, fade;
      varying vec2 tile, local;
      varying float light, chosen, highlight;
      void main() {
        if (light < .004) discard;
        vec2 edge = min(local,1.-local)*vec2(1.5,1.);
        float border = 1.-smoothstep(.006,.015,min(edge.x,edge.y));
        vec3 rgb = texture2D(sheet,tile).rgb;
        rgb = mix(rgb,vec3(.48,1.,.87),border*chosen*dim);
        rgb = mix(rgb,vec3(.82,.95,1.),highlight*(.54+.46*border));
        float intensity = mix(light,1.,highlight);
        gl_FragColor = vec4(mix(vec3(.012,.02,.031),rgb,intensity*(1.-fade)),1.);
      }`
  }));
  field.frustumCulled = false;
  scene.add(field);
  return {uniforms, ranks, locations};
}

function beam() {
  const line = new T.Mesh(new T.PlaneGeometry(1,1), new T.ShaderMaterial({
    transparent:true, depthTest:false, depthWrite:false, blending:T.AdditiveBlending,
    uniforms:{strength:{value:1}},
    vertexShader:`varying vec2 v;
      void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;
      uniform float strength;
      void main(){
        float d=abs(v.y-.5);
        float glow=.35*exp(-10.*d)+.92*(1.-smoothstep(.02,.09,d));
        gl_FragColor=vec4(.35,1.,.85,glow*strength);
      }`
  }));
  line.frustumCulled = false;
  line.renderOrder = 2;
  camera.add(line);
  const pulse = new T.Mesh(new T.CircleGeometry(.007, 16), new T.MeshBasicMaterial({color:0xbaffee, depthTest:false}));
  camera.add(pulse);
  return {line, pulse};
}

async function start() {
  const [atlas, map, buffer, images] = await Promise.all([
    loader.loadAsync('orbit.jpg'), load('map.json','json'), load('vectors.bin','arrayBuffer'),
    Promise.all(buttons.map(button => loader.loadAsync(button.querySelector('img').src)))
  ]);
  const clouds = images.map((_, i) => load(`cloud${i}.bin`, 'arrayBuffer').then(
    data => makeCorner(map.solutions[i], new Float32Array(data), images[i], smooth, scan)
  ).catch(error => ({error})));
  const vectors = new Float32Array(buffer);
  const {uniforms, ranks, locations} = photoField(atlas, map.positions);
  if (renderer.capabilities.maxTextureSize >= 6144) {
    loader.loadAsync('atlas.jpg').then(sheet => {
      uniforms.sheet.value = sheet;
      atlas.dispose();
    }).catch(error => console.warn('Using the smaller photo atlas',error));
  }
  const count = locations.length;
  const beams = Array.from({length:5}, beam);
  scene.add(camera);
  query = new T.Mesh(new T.PlaneGeometry(1,1), new T.MeshBasicMaterial({depthTest:false, transparent:true}));
  query.renderOrder = 3;
  camera.add(query);
  for (const image of images) image.colorSpace = T.SRGBColorSpace;

  function go(next, id = selected) {
    if (next === 0) {
      zoom = 1;
      tilt = .12;
    }
    if (next === 1 && stage !== 0) camera.position.copy(origin);
    stage = next;
    selected = id;
    since = performance.now();
    $('#error').textContent = '';
    corner = null;
    canvas.dataset.stage = stage;
    canvas.setAttribute('aria-label', [
      'Mumbai photographs in 3D visual similarity space',
      `Camera frame and five closest matches for ${places[id]}`,
      `Camera frustum and reconstructed points at ${places[id]}`
    ][stage]);
    $('#step span').textContent = ['Find matches','Solve pose','Replay'][stage];
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', i === id));
    if (stage === 1) {
      hits = nearest(vectors, map.dimensions, count, id);
      query.material.map = images[id];
      query.material.needsUpdate = true;
      origin = camera.position.clone();
      focus = locations[hits[0].index];
      ranks.array.fill(0);
      hits.forEach(({index}, i) => {
        ranks.array[index] = i+1;
      });
      ranks.needsUpdate = true;
    }
    if (stage === 2) clouds[id].then(result => {
      if (stage !== 2 || selected !== id) return;
      if (result.error) {
        $('#error').textContent = `Cannot load the local map: ${result.error.message}`;
        return;
      }
      corner = result;
      since = performance.now();
    });
  }
  function resize() {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    camera.aspect = canvas.clientWidth/canvas.clientHeight;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);
  const advance = () => go((stage+1)%3);
  buttons.forEach((button,i) => button.onclick = () => go(1,i));
  $('#step').onclick = advance;
  $('#reset').onclick = () => go(0);
  window.addEventListener('keydown', event => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Space' || event.key === 'ArrowRight') {
      event.preventDefault();
      advance();
    } else if (event.key === 'ArrowLeft') go(Math.max(0,stage-1));
    else if (/^[123]$/.test(event.key)) go(1, Number(event.key)-1);
    else if (event.key.toLowerCase() === 'r') go(0);
  });
  canvas.onpointerdown = e => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId) || stage) return;
    yaw -= e.movementX*.004;
    tilt = T.MathUtils.clamp(tilt + e.movementY*.004,-1.2,1.2);
  };
  canvas.onwheel = e => {
    if (!stage) zoom = T.MathUtils.clamp(zoom*Math.exp(e.deltaY*.001), .38, 1.9);
  };
  go(0);
  let last = since;
  function render(now) {
    const dt = Math.min((now-last)*.001,.05);
    last = now;
    const t = Math.max(0,(now-since)*.001);
    const lock = stage === 2 ? 1 : stage ? smooth(t,1.1,2.5) : 0;
    const fade = corner ? smooth(t,0,1.45) : 0;
    uniforms.scanX.value = scan(stage === 0 ? t-.45 : stage === 1 ? t : -1);
    uniforms.dim.value = stage === 2 ? 1 : stage ? smooth(t,.64,1.05) : 0;
    uniforms.lock.value = lock;
    uniforms.fade.value = fade;
    if (!stage) {
      yaw += dt*.055;
      camera.position.setFromSphericalCoords((23+1.2*Math.sin(now*.00028))*zoom*Math.max(1,1.32/camera.aspect),
        Math.PI/2-tilt-.09*Math.sin(now*.00021), yaw);
      camera.lookAt(0,0,0);
    } else {
      move.copy(focus).addScaledVector(forward.clone().applyQuaternion(camera.quaternion), -8);
      camera.position.lerpVectors(origin,move,lock);
    }
    camera.updateMatrixWorld();
    query.visible = !!stage;
    const h = 4*Math.tan(T.MathUtils.degToRad(camera.fov/2)), w = h*camera.aspect;
    const narrow = camera.aspect < 1;
    const width = Math.min(w*.19, h*.31);
    const card = narrow ? w*.255 : width;
    const qx = narrow ? 0 : -w*.293, qy = narrow ? h*.185 : 0;
    query.position.set(qx,qy,-2);
    const size = (narrow ? w*.38 : width*1.47) * (stage === 2 ? 1 : smooth(t,.58,.55));
    query.scale.set(size,size/1.5,1);
    query.material.opacity = 1-fade;
    beams.forEach(({line,pulse},i) => {
      line.visible = pulse.visible = (stage === 2 || (stage === 1 && t >= .8)) && fade < .95;
      if (!line.visible) return;
      const x = narrow ? (i<3 ? i-1 : i-3.5)*w*.31 : w*(i<2 ? .045 : .305);
      const y = narrow ? (i<3 ? -.04 : -.205)*h : h*(i<2 ? (.5-i)*.34 : (3-i)*.26+.015);
      uniforms.targets.value[i].set(x,y,card);
      const p = move.copy(locations[hits[i].index]).applyMatrix4(camera.matrixWorldInverse);
      p.lerp(new V(x,y,-2),lock);
      const end = stage === 2 ? 1 : smooth(t,.8+.12*i,.7);
      const a = new V(qx,qy,-2);
      const b = a.clone().lerp(p.multiplyScalar(2/Math.max(.1,-p.z)).setZ(-2),end);
      line.position.lerpVectors(a,b,.5);
      line.scale.set(a.distanceTo(b),.027,1);
      line.rotation.z = Math.atan2(b.y-a.y,b.x-a.x);
      line.material.uniforms.strength.value = (1-.45*lock)*(1-fade);
      pulse.position.lerpVectors(a,b,end < 1 ? 1 : (t*.56+i*.23)%1);
      pulse.visible = stage === 1;
    });
    if (fade < 1) renderer.render(scene,camera);
    if (corner) {
      const solution = map.solutions[selected];
      const from = uniforms.targets.value[hits.findIndex(hit => hit.index === solution.reference)];
      corner.draw(renderer,t,camera.aspect,from,w,h,fade);
    }
    requestAnimationFrame(render);
  }
  render(since);
}

start().catch(error => {
  $('#error').textContent = `Atlas unavailable: ${error.message}`;
  console.error(error);
});
