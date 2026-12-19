import * as T from './three.module.min.js';

// OpenCV uses +Y down and +Z forward. Display the map in the solved camera basis.
export function makeCorner(data, samples, image, smooth, scan) {
  const scene = new T.Scene();
  const observer = new T.PerspectiveCamera(35, 1, .01, 20);
  const map = new T.Group();
  const rig = new T.Group();
  scene.add(map);
  map.add(rig);
  const V = T.Vector3;
  const rotation = new T.Matrix3().set(...data.rotation.flat());
  const translation = new V(...data.translation);
  const transform = v => v.applyMatrix3(rotation).add(translation).multiply(new V(1,-1,-1));
  const depths = data.rays.filter(r => r[5]).map(r => -transform(new V(...r)).z).sort((a,b) => a-b);
  const scale = 1.38/depths[Math.floor(depths.length/2)];
  const positions = [], colors = [], origins = [];
  for (let i = 0; i < samples.length; i += 6) {
    const p = new V().fromArray(samples,i);
    origins.push(p.x/p.z*data.focal/480,-p.y/p.z*data.focal/480,0);
    transform(p).multiplyScalar(scale);
    positions.push(p.x,p.y,p.z);
    colors.push(samples[i+3]/255,samples[i+4]/255,samples[i+5]/255);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('rgb',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('source',new T.Float32BufferAttribute(origins,3));
  const uniforms = {
    progress:{value:0}, origin:{value:new V()}, brightness:{value:0}, pixels:{value:1}, scanX:{value:-3}
  };
  const points = new T.Points(geometry,new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    vertexShader: `
      attribute vec3 rgb, source;
      uniform float progress, pixels, scanX;
      uniform vec3 origin;
      varying vec3 tint;
      void main(){
        vec4 dest = projectionMatrix * modelViewMatrix * vec4(position,1.);
        vec2 start = origin.xy + source.xy * vec2(origin.z,origin.z*projectionMatrix[1][1]/projectionMatrix[0][0]);
        float seed = fract(dot(source.xy,vec2(73.91,183.32)));
        float f = smoothstep(seed*.32,.68+seed*.32,progress);
        vec2 path = mix(start,dest.xy/dest.w,f);
        path.y += sin(f*3.14159)*(.12+seed*.26);
        gl_Position = vec4(path*dest.w,dest.zw);
        float highlight = 1.-smoothstep(0.,.12,abs(path.x-scanX));
        gl_PointSize = pixels * (2.1+seed*2.3) * (1.+highlight*2.2) / dest.w;
        tint = rgb*vec3(.73,.91,1.)+vec3(.025,.095,.14);
        tint = mix(tint,vec3(.82,.95,1.),highlight);
      }`,
    fragmentShader: `
      varying vec3 tint;
      uniform float brightness;
      void main(){
        float d = length(gl_PointCoord-.5);
        gl_FragColor = vec4(tint,brightness*(1.-smoothstep(.06,.5,d)));
      }`
  }));
  points.frustumCulled = false;
  map.add(points);
  const distance = .41;
  const width = distance*480/data.focal;
  const frame = new T.Mesh(new T.PlaneGeometry(width,width/1.5),
    new T.MeshBasicMaterial({map:image,side:T.DoubleSide,transparent:true,depthWrite:false}));
  frame.position.z = -distance;
  rig.add(frame);
  const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y]) => new V(x*width/2,y*width/3,-distance));
  const edges = corners.flatMap((p,i) => [new V(),p,p,corners[(i+1)%4]]);
  const frustum = new T.LineSegments(new T.BufferGeometry().setFromPoints(edges),
    new T.LineBasicMaterial({color:0x85ffe0,transparent:true}));
  const eye = new T.Mesh(new T.SphereGeometry(.018),new T.MeshBasicMaterial({color:0x96ffeb}));
  rig.add(frustum,eye);
  function correspondences(valid, color, limit) {
    const matching = data.rays.filter(ray => Boolean(ray[5]) === valid);
    const rays = [];
    for (let i=0; i<Math.min(limit,matching.length); i++) {
      const r = matching[Math.floor(i*matching.length/Math.min(limit,matching.length))];
      rays.push({
        start:new V((r[3]-240)*distance/data.focal,(160-r[4])*distance/data.focal,-distance),
        target:transform(new V(...r)).multiplyScalar(scale)
      });
    }
    const coordinates = new T.BufferAttribute(new Float32Array(rays.length*6),3);
    const lines = new T.LineSegments(new T.BufferGeometry().setAttribute('position',coordinates),
      new T.LineBasicMaterial({color,transparent:true,depthWrite:false}));
    lines.frustumCulled = false;
    const ends = new T.Points(lines.geometry,new T.PointsMaterial({color,size:5,sizeAttenuation:false,transparent:true}));
    ends.frustumCulled = false;
    map.add(lines,ends);
    const a = new V(), b = new V();
    return time => {
      lines.visible = ends.visible = time >= 1.7;
      const strength = valid ? 1 : 1-smooth(time,3.2,.75);
      lines.material.opacity = strength*(valid ? .47 : .85);
      ends.material.opacity = strength;
      rays.forEach(({start,target},i) => {
        a.copy(start).applyMatrix4(rig.matrix);
        b.copy(a).lerp(target,smooth(time,1.7+.82*i/rays.length,.61));
        coordinates.setXYZ(2*i,a.x,a.y,a.z);
        coordinates.setXYZ(2*i+1,b.x,b.y,b.z);
      });
      coordinates.needsUpdate = true;
    };
  }
  const good = correspondences(true,0x75ffe0,29);
  const bad = correspondences(false,0xff704c,8);
  return {
    draw(renderer,time,aspect,from,w,h,fade) {
      observer.aspect = aspect;
      observer.position.z = 2.86*Math.max(1,1.45/aspect);
      observer.updateProjectionMatrix();
      map.rotation.y = -.83 + .21*Math.sin(time*.52);
      map.rotation.x = .1*Math.cos(time*.63);
      map.position.set(0,0,.82).applyEuler(map.rotation);
      uniforms.progress.value = time/2.3;
      uniforms.scanX.value = scan(time-2.08);
      uniforms.origin.value.set(2*from.x/w,2*from.y/h,2*from.z/w);
      uniforms.brightness.value = fade*1.55;
      uniforms.pixels.value = renderer.domElement.height/440;
      const miss = 1-smooth(time,4.02,.98);
      rig.visible = time>1.5;
      rig.position.set(-.12*miss,.19*miss,.08*miss);
      rig.rotation.set(.22*miss,-.26*miss,-.15*miss);
      rig.updateMatrix();
      frame.material.opacity = .82*smooth(time,1.5,.42);
      frustum.material.color.set(miss>.01 ? 0xffc28b : 0x84ffe1);
      good(time);
      bad(time);
      renderer.autoClear = fade >= 1;
      if (fade < 1) renderer.clearDepth();
      renderer.render(scene,observer);
      renderer.autoClear = true;
    }
  };
}
