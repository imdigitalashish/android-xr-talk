(() => {
  const width = 1580, height = 744;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let resources, view, active;

  async function load(file, format) {
    const response = await fetch(`../brain-lab/data/${file}`);
    if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
    return response[format]();
  }

  function createBrain(T, meta, bytes) {
    const renderer = new T.WebGLRenderer({ powerPreference: 'high-performance' });
    renderer.setClearColor(0x0a0a0a);
    renderer.setSize(width, height, false);
    const canvas = renderer.domElement;
    canvas.setAttribute('aria-label', 'Rotating cortical point cloud. Drag to orbit.');
    canvas.dataset.preventSwipe = '';
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(31, width / height, 10, 650);
    const brain = new T.Group();
    scene.add(brain);
    const time = { value: 0 }, edit = { value: 0 };
    const uniforms = { time, edit };
    const array = (key, Type) => new Type(bytes, meta.layout[key].offset, meta.layout[key].length);
    const coords = array('pos', Int16Array);
    const normals = array('nrm', Int8Array);
    const shade = array('shade', Uint8Array);
    const positions = Float32Array.from(coords, v => v * meta.pos_scale);
    const surface = new T.BufferGeometry();
    surface.setAttribute('position', new T.BufferAttribute(positions, 3));
    surface.setAttribute('normal', new T.BufferAttribute(normals, 3, true));
    surface.setAttribute('fold', new T.BufferAttribute(shade, 1, true));
    const points = new T.ShaderMaterial({
      uniforms,
      vertexShader: `
        uniform float time, edit;
        attribute float fold;
        varying vec3 tint;
        void main() {
          vec4 eye = modelViewMatrix * vec4(position, 1.);
          vec3 n = normalMatrix * normal;
          float facing = dot(n, normalize(-eye.xyz));
          if (facing < -.1) {
            gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 1.; return;
          }
          float light = max(0.,dot(n,vec3(-.42,.67,.61)));
          float rim = pow(1.-clamp(facing,0.,1.), 2.);
          float sparkle = fract(float(gl_VertexID)*.618034);
          float crest = smoothstep(.16,.89,fold);
          float depth = 1.-smoothstep(245.,405.,-eye.z);
          tint = mix(vec3(.08,.20,.38),vec3(.71,.90,1.),crest)
                 * (.23+light*.73+rim*.5) * (.55+sparkle*.62) * (.58+depth*.65);
          tint += vec3(.06,.27,.51)*rim*crest;
          vec3 cortical = vec3(position.x, position.y, abs(position.z));
          float d1 = length((cortical-vec3(-39.,31.,41.))/vec3(34.,26.,33.));
          float d2 = length((cortical-vec3(-3.,43.,38.))/vec3(26.,26.,32.));
          float hot = edit * (1.-smoothstep(.52,1.2,min(d1,d2)));
          vec3 neon = mix(vec3(1.,.66,.08),vec3(.05,.70,1.),smoothstep(-.18,.18,d1-d2));
          float pulse = .5+.5*sin(time*3.6-position.x*.15+position.y*.04);
          tint = mix(tint,neon*(.56+.73*crest+.34*pulse+.26*light),hot);
          tint += (sparkle>.973 ? vec3(.44) : vec3(0.)) * crest;
          gl_Position = projectionMatrix * eye;
          gl_PointSize = (1.7+1.55*sparkle+hot*(.6+.9*pulse))*335./(-eye.z);
        }`,
      fragmentShader: `
        varying vec3 tint;
        void main() {
          float d = length(gl_PointCoord-.5);
          if (d>.48) discard;
          gl_FragColor = vec4(tint*(1.15-.55*smoothstep(.12,.5,d)),1.);
        }`
    });
    brain.add(new T.Points(surface, points));

    // Join nearby crests and arc a few longer paths over the folds. One draw call
    // carries all the filaments; their moving pulses are computed in the shader.
    const wires = [], signal = [], cells = new Map(), hubs = [], hotHubs = [];
    const cellKey = (x,y,z) => x + y*64 + z*4096;
    function segment(a,b,phase,length,boost) {
      wires.push(a.x,a.y,a.z,b.x,b.y,b.z);
      signal.push(phase,boost,phase+length,boost);
    }
    for (let i=0; i<meta.points; i+=3) {
      if (shade[i]<133) continue;
      const p = new T.Vector3().fromArray(positions,i*3);
      const x=Math.floor(p.x/5), y=Math.floor(p.y/5), z=Math.floor(p.z/5);
      const key=cellKey(x,y,z);
      if (cells.has(key)) continue;
      p.addScaledVector(new T.Vector3().fromBufferAttribute(surface.attributes.normal,i),.8);
      for (let a=-1;a<=1;a++) for (let b=-1;b<=1;b++) for (let c=-1;c<=1;c++) {
        const q=cells.get(cellKey(x+a,y+b,z+c));
        if (q && p.distanceToSquared(q)<54) segment(p,q,(i%127)/127,.13,0);
      }
      cells.set(key,p);
      if (shade[i]>165) {
        hubs.push(p);
        if (p.x<15 && p.x>-56 && p.y>26 && Math.abs(p.z)>26) hotHubs.push(p);
      }
    }
    const hubAt = (list,index) => list[(index*137+23)%list.length];
    for (let i=0;i<124;i++) {
      const boost=i>=76;
      const a=hubAt(boost?hotHubs:hubs,i);
      const b=hubAt(hubs,i*31+11);
      const control=a.clone().lerp(b,.5).multiplyScalar(1.27);
      control.y+=9+i%17;
      const path = new T.QuadraticBezierCurve3(a,control,b).getPoints(28);
      for (let j=0;j<28;j++) segment(path[j],path[j+1],i*.371+j/28,1/28,boost?2:1);
    }
    const network=new T.BufferGeometry();
    network.setAttribute('position',new T.Float32BufferAttribute(wires,3));
    network.setAttribute('signal',new T.Float32BufferAttribute(signal,2));
    const threads=new T.ShaderMaterial({
      uniforms, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
      vertexShader: `
        attribute vec2 signal;
        varying vec2 wave;
        void main(){ wave=signal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `
        uniform float time, edit;
        varying vec2 wave;
        void main(){
          float hot=step(1.5,wave.y);
          float crest=1.-smoothstep(.0,.09,abs(fract(wave.x-time*(.29+.31*hot))-.5));
          float strength=mix(.09+.20*crest,.19+.8*crest,step(.5,wave.y));
          vec3 tint=mix(vec3(.15,.61,1.),vec3(1.,.72,.18),hot);
          gl_FragColor=vec4(tint+crest*.4,strength*mix(1.,edit,hot));
        }`
    });
    brain.add(new T.LineSegments(network,threads));

    const sparks=new T.BufferGeometry();
    const seeds=hubs.filter((_,i)=>i%4===0).concat(hotHubs);
    sparks.setAttribute('position',new T.Float32BufferAttribute(seeds.flatMap(p=>p.toArray()),3));
    const glow=new T.ShaderMaterial({
      uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader: `
        uniform float time, edit;
        varying vec3 light;
        void main() {
          vec4 eye=modelViewMatrix*vec4(position,1.);
          float blink=pow(max(0.,sin(time*2.4+float(gl_VertexID)*.81)),4.);
          float hot=edit*step(26.,position.y)*step(-56.,position.x)*step(position.x,15.);
          float front=smoothstep(-40.,35.,(modelViewMatrix*vec4(position,0.)).z);
          vec3 color=mix(vec3(.12,.64,1.),vec3(1.,.69,.10),hot*step(position.x,-20.));
          light=color*front*(.12+blink*.85+hot*.4);
          gl_Position=projectionMatrix*eye;
          gl_PointSize=(8.+blink*15.+hot*21.)*320./(-eye.z);
        }`,
      fragmentShader: `
        varying vec3 light;
        void main() {
          vec2 uv=gl_PointCoord-.5;
          float radius=dot(uv,uv);
          gl_FragColor=vec4(light,exp(-radius*23.)*.44+exp(-radius*440.));
        }`
    });
    brain.add(new T.Points(sparks,glow));

    const pins = [...document.querySelectorAll('[data-brain3d="spatial"] .neural-tag')].map((tag,i) => ({
      tag, line:document.querySelector(`[data-beam="${i}"]`),
      anchor:new T.Vector3(i ? 0 : -38,i ? 48 : 34,44)
    }));
    const projected = new T.Vector3();
    let spatial=false, dragging=false, yaw=-.47, pitch=.36, previous=0, raf;
    const render = now => {
      const dt=Math.min((now-previous)/1000,.05);
      previous=now;
      time.value+=dt;
      const blend=reduced.matches?1:1-Math.exp(-dt*5);
      edit.value+=((spatial?1:0)-edit.value)*blend;
      if (!dragging && !reduced.matches) yaw+=dt*(spatial ? .083 : .24);
      brain.rotation.set(pitch,yaw,-.055,'XYZ');
      camera.position.set(0,-10,353-35*edit.value);
      renderer.render(scene,camera);
      if (spatial) {
        pins.forEach(({tag,line,anchor},i)=>{
          projected.copy(anchor);
          if (Math.cos(yaw)<0) projected.z*=-1;
          projected.applyMatrix4(brain.matrixWorld).project(camera);
          const x=960+projected.x*width/2,y=537-projected.y*height/2;
          const lift=reduced.matches?0:Math.sin(time.value*1.35+i)*7;
          const top=(i?568:351)+lift;
          tag.style.top=`${top}px`;
          line.setAttribute('points',`${i?1430:490},${top+40} ${i?1330:590},${top+40} ${x},${y}`);
        });
      }
      if (!reduced.matches) raf=requestAnimationFrame(render);
    };
    canvas.onpointerdown=e=>{
      e.stopPropagation();
      dragging=true;
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove=e=>{
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      e.stopPropagation();
      yaw+=e.movementX*.008;
      pitch=T.MathUtils.clamp(pitch+e.movementY*.007,-1.3,1.3);
      if (reduced.matches) render(performance.now());
    };
    canvas.onlostpointercapture=()=>{dragging=false;};
    return {
      show(slide) {
        spatial=slide.dataset.brain3d==='spatial';
        if (spatial) { yaw=.22; pitch=.49; }
        slide.prepend(canvas);
        cancelAnimationFrame(raf);
        render(performance.now());
      },
      dispose() {
        cancelAnimationFrame(raf);
        canvas.remove();
        for (const mesh of brain.children) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
        renderer.dispose();
        renderer.forceContextLoss();
      }
    };
  }

  async function sync() {
    const slide=Reveal.getCurrentSlide();
    const target=slide?.hasAttribute('data-brain3d') && !Reveal.isOverview() &&
      !Reveal.isPaused() && !Reveal.isSpeakerNotes() && !document.hidden ? slide : null;
    if (target===active) return;
    active=target;
    if (!target) {
      view?.dispose();
      view=null;
      return;
    }
    try {
      resources ??= Promise.all([import('../vps-atlas/three.module.min.js'),load('brain.json','json'),load('brain.bin','arrayBuffer')]);
      const data=await resources;
      if (target!==active) return;
      view ??= createBrain(...data);
      target.querySelector('.brain-error').hidden=true;
      view.show(target);
    } catch (error) {
      resources=null;
      console.error('Brain visualization unavailable:',error);
      target.querySelector('.brain-error').hidden=false;
    }
  }
  for(const event of ['ready','slidechanged','overviewshown','overviewhidden','paused','resumed']) Reveal.on(event,sync);
  document.addEventListener('visibilitychange',sync);
  if (Reveal.isReady()) sync();
})();
