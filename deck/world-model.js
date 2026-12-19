import * as T from '../vps-atlas/three.module.min.js';

const W = 1760, H = 750;
const cyan = [0.11, 0.77, 1], gold = [1, 0.68, 0.14], ice = [0.76, 0.93, 1];
const blue = [0.16, 0.42, 0.64];
const radius = 0.43;
const tau = 2 * Math.PI;

// Three parabolic flights share the same horizontal speed and gravity.
function flight(t) {
  const start = t < .48 ? 0 : t < .8 ? .48 : .8;
  const end = start === 0 ? .48 : start === .48 ? .8 : 1;
  return new T.Vector3(-5.75 + 11.5*t, radius + 54*(t-start)*(end-t), 1.45 - 2.9*t);
}

function formScene() {
  const positions = [], colors = [], sizes = [];
  const random = () => T.MathUtils.seededRandom();
  T.MathUtils.seededRandom(812);
  function point(x,y,z,color,size=2,brightness=1) {
    positions.push(x,y,z);
    colors.push(...color.map(c => c*brightness));
    sizes.push(size);
  }
  function rail(a,b,color,weight=2) {
    const from = new T.Vector3(...a), to = new T.Vector3(...b);
    const n = Math.ceil(from.distanceTo(to)*38);
    for (let i=0; i<=n; i++) {
      const p = from.clone().lerp(to,i/n);
      point(p.x,p.y,p.z,color,weight,.5+random()*.5);
    }
  }
  function circle(x,y,z,r,color,weight=2.8) {
    for (let a=0;a<tau;a+=.013) point(x+r*Math.cos(a),y,z+r*Math.sin(a),color,weight);
  }

  // Tabletop, scanned edges, corner joints and four legs.
  for (let i=0;i<34000;i++) {
    const x=14*random()-7, z=6.8*random()-3.4;
    point(x,0,z,cyan,1.4+random()*1.8,.1+random()*.36);
  }
  for (const side of [-1,1]) {
    for (const y of [0,-.22]) {
      rail([-7,y,side*3.4],[7,y,side*3.4],cyan,3);
      rail([side*7,y,-3.4],[side*7,y,3.4],cyan,3);
    }
    for (const end of [-1,1]) {
      for (let i=0;i<1400;i++) {
        const a=random()*tau;
        point(side*6.52+.14*Math.sin(a),-random()*2.45,end*2.93+.14*Math.cos(a),blue,2.6,.35+.65*random());
      }
    }
  }

  // The chai cup, handle, saucer and steam recall the opening photograph.
  const x=-4.6, z=-1.6;
  for (let i=0;i<9000;i++) {
    const a=random()*tau, y=random()*1.55, r=.6+.21*y;
    point(x+r*Math.sin(a),y+.12,z+r*Math.cos(a),ice,2.5,.26+.7*random());
  }
  circle(x,1.67,z,.93,ice,3.8);
  circle(x,1.61,z,.85,gold,3.3);
  circle(x,.1,z,1.35,ice);
  circle(x,.09,z,1.2,cyan);
  for (let i=0;i<1450;i++) {
    const a=(random()-.5)*3.85;
    point(x-.85-.61*Math.cos(a),.96+.48*Math.sin(a),z+.12*random(),ice,2.5,.8);
  }
  for (let i=0;i<770;i++) {
    const y=random()*1.25;
    point(x+.19*Math.sin(y*7)+.68*(random()-.5),1.73+y,z+.23*random(),ice,2.5,.5*(1-y/1.25));
  }

  // A stack of books on the near corner gives the orbit a second depth cue.
  for (let k=0;k<3;k++) {
    const color=k===1?gold:cyan;
    const u=3.2+.18*k, v=1.02+.1*k;
    for (const h of [.04,.28]) {
      const y=k*.3+h;
      for (const side of [0,1]) {
        rail([u,y,v+side*1.62],[u+2.48,y,v+side*1.62],color);
        rail([u+side*2.48,y,v],[u+side*2.48,y,v+1.62],color);
      }
    }
    for (let i=0;i<1200;i++) {
      point(u+random()*2.48,.04+k*.3+random()*.23,v+1.62,ice,1.8,random()*.63);
    }
  }
  for (let i=0;i<1900;i++) {
    point(19*(random()-.5),random()*6-2,8*(random()-.5),blue,1.4+random()*2,.15+.48*random());
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('tint',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('size',new T.Float32BufferAttribute(sizes,1));
  return geometry;
}

export function mount(slide) {
  const renderer = new T.WebGLRenderer({powerPreference:'high-performance'});
  renderer.setClearColor(0x0a0a0a);
  renderer.setSize(W,H,false);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label','Point cloud of a ball bouncing across a table beside a cup and books. Drag to orbit.');
  canvas.dataset.preventSwipe='';
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(32,W/H,.1,80);
  const time = {value:0}, progress = {value:0};
  const surface = new T.Points(formScene(),new T.ShaderMaterial({
    uniforms:{time}, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec3 tint;
      attribute float size;
      uniform float time;
      varying vec3 light;
      void main(){
        float seed=fract(sin(float(gl_VertexID)*1.538)*1703.);
        float f=smoothstep(0.,1.,time*1.23-.46*seed);
        vec3 p=position+(1.-f)*vec3(sin(seed*48.),cos(seed*13.),sin(seed*21.))*4.;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        float scan=exp(-4.*abs(p.x-10.*sin(.64*time)));
        light=tint*(.8+scan*.94+seed*.32)*(.16+.84*f);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(size*17./-eye.z,1.,6.);
      }`,
    fragmentShader:`
      varying vec3 light;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        gl_FragColor=vec4(light,exp(-dot(uv,uv)*10.));
      }`
  }));
  scene.add(surface);

  // A fine cyan future path and a wider gold wake run along the same curve.
  const path = [], stamps = [];
  for (let i=0;i<=900;i++) {
    const t=i/900, p=flight(t);
    for (const side of [-1,1]) {
      path.push(p.x,p.y,p.z+side*.18);
      stamps.push(t,side);
    }
  }
  const strip=new T.BufferGeometry();
  strip.setAttribute('position',new T.Float32BufferAttribute(path,3));
  strip.setAttribute('stamp',new T.Float32BufferAttribute(stamps,2));
  const faces=[];
  for(let i=0;i<1800;i+=2) faces.push(i,i+1,i+2,i+2,i+1,i+3);
  strip.setIndex(faces);
  const ribbon = new T.Mesh(strip,new T.ShaderMaterial({
    uniforms:{progress},side:T.DoubleSide, transparent:true, blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      attribute vec2 stamp;
      varying vec2 st;
      void main(){
        st=stamp;
        vec3 p=position;
        p.y+=stamp.y*.125;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float progress;
      varying vec2 st;
      void main(){
        float age=progress-st.x;
        float wake=step(0.,age)*exp(-age*6.);
        float edge=abs(st.y);
        float core=exp(-edge*12.);
        float glint=pow(max(0.,cos(st.x*210.)),18.);
        vec3 color=mix(vec3(.06,.67,1.),vec3(1.,.67,.13),step(0.,age));
        gl_FragColor=vec4(color,core+(.35+glint*.42+wake*.6)*exp(-edge*3.5));
      }`
  }));
  scene.add(ribbon);

  const ball = new T.Points(new T.SphereGeometry(radius,64,36),new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      varying vec3 color;
      void main(){
        float edge=1.-abs((normalMatrix*normal).z);
        color=mix(vec3(.99,.46,.045),vec3(1.,.92,.55),edge);
        if(abs(normal.x)<.10)color=vec3(.19,.8,1.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=3.5;
      }`,
    fragmentShader:`
      varying vec3 color;
      void main(){
        vec2 p=gl_PointCoord-.5;
        gl_FragColor=vec4(color,exp(-dot(p,p)*16.)*.45);
      }`
  }));
  scene.add(ball);
  const halo = new T.Mesh(new T.PlaneGeometry(2.7,2.7),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 pos;
      void main(){
        pos=uv-.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 pos;
      void main(){gl_FragColor=vec4(1.,.54,.08,.56*exp(-dot(pos,pos)*17.));}`
  }));
  scene.add(halo);
  const rings=[0,.48,.8,1].map(t=>{
    const impact=new T.Mesh(new T.RingGeometry(.91,1,80),new T.MeshBasicMaterial({
      color:0xffd45c,side:T.DoubleSide,transparent:true,blending:T.AdditiveBlending
    }));
    impact.rotation.x=-Math.PI/2;
    impact.position.copy(flight(t));
    impact.position.y=.025;
    scene.add(impact);
    return {impact,t};
  });

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let yaw=-.17, pitch=.37, previous=performance.now(), raf;
  function render(now) {
    time.value+=Math.min((now-previous)*.001,.05);
    previous=now;
    const t=reduced?2.2:time.value;
    if(reduced) time.value=t;
    const turn=yaw+.19*Math.sin(t*.43);
    // Back away from the nearest table leg when the long axis turns toward us.
    const near = Math.abs(6.7*Math.sin(turn)) + Math.abs(3.1*Math.cos(turn));
    const c = Math.cos(pitch), s = Math.sin(pitch);
    const distance = Math.max(16.2, near*c - 2.8*s + (2.8*c + near*s)/.258);
    camera.position.setFromSphericalCoords(distance,Math.PI/2-pitch,turn);
    camera.position.y+=.35;
    camera.lookAt(0,.35,0);
    const phase=(t*.21)%1;
    progress.value=phase;
    ball.position.copy(flight(phase));
    ball.rotation.z=-phase*22;
    halo.position.copy(ball.position);
    halo.quaternion.copy(camera.quaternion);
    for(const {impact,t:hit} of rings) {
      const age=phase-hit;
      const pulse=age<0?0:Math.max(0,1-age*7);
      impact.scale.setScalar(.28+.85*(1-pulse));
      impact.material.opacity=.12+.79*pulse;
    }
    renderer.render(scene,camera);
    if (!reduced) raf=requestAnimationFrame(render);
  }
  canvas.onpointerdown=e=>{
    e.stopPropagation();
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    e.stopPropagation();
    yaw-=e.movementX*.006;
    pitch=T.MathUtils.clamp(pitch+e.movementY*.005,.12,.82);
    if (reduced) render(performance.now());
  };
  slide.append(canvas);
  render(previous);
  return () => {
    cancelAnimationFrame(raf);
    canvas.remove();
    for(const object of scene.children) {
      object.geometry.dispose();
      object.material.dispose();
    }
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
