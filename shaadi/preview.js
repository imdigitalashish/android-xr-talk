import { DoubleSide, Mesh, MeshBasicMaterial, OrbitControls, RingGeometry, Vector3 } from './vendor/three.js';
import { createScene } from './scene.js';

const hint = document.querySelector('#hint');
const reset = document.querySelector('#reset');
const tabletop = document.querySelector('#tabletop');
const overlay = document.querySelector('#overlay');
const aim = document.querySelector('#aim');
const instructions = 'Drag to turn · Pinch or scroll to zoom';

async function preview() {
  const { scene, renderer, camera, mandap, draw, height } = await createScene(document.body);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * .49;
  controls.target.y = height * .48;
  function fit() {
    if (renderer.xr.isPresenting) return;
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    const distance = .45 + Math.max((height + .26) * 1.27, 1.18 / camera.aspect)
      / (2 * Math.tan(camera.fov * Math.PI / 360));
    controls.minDistance = .78;
    controls.maxDistance = distance * 2;
    camera.position.set(.21, .25, 1).setLength(distance).add(controls.target);
    controls.update();
  }
  fit();
  window.addEventListener('resize', fit);
  reset.onclick = fit;
  reset.hidden = false;
  hint.textContent = instructions;
  renderer.setAnimationLoop(draw);
  if (!navigator.xr || !await navigator.xr.isSessionSupported('immersive-ar')) return;

  tabletop.hidden = false;
  if (!/Android/i.test(navigator.userAgent)) tabletop.textContent = 'Place on a table · WebXR';
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  const ring = new Mesh(new RingGeometry(.085, .094, 48),
    new MeshBasicMaterial({ color: 0xffbd51, side: DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);
  const viewer = new Vector3();
  overlay.addEventListener('beforexrselect', event => {
    if (event.target.closest('button')) event.preventDefault();
  });
  tabletop.onclick = async () => {
    tabletop.disabled = true;
    let session;
    try {
      session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test', 'dom-overlay'], domOverlay: { root: overlay }
      });
      const space = await session.requestReferenceSpace('viewer');
      const source = await session.requestHitTestSource({ space });
      if (!source) throw new Error('No surface detection available');
      await renderer.xr.setSession(session);
      controls.enabled = false;
      mandap.visible = false;
      mandap.scale.setScalar(.28);
      overlay.hidden = false;
      const search = 'Move slowly over a well-lit table.';
      aim.textContent = search;
      document.querySelector('#end').onclick = () => session.end();
      session.addEventListener('select', () => {
        if (!ring.visible) return;
        mandap.position.copy(ring.position);
        renderer.xr.getCamera().getWorldPosition(viewer);
        mandap.rotation.y = Math.atan2(viewer.x - ring.position.x, viewer.z - ring.position.z);
        mandap.visible = true;
        ring.visible = false;
        aim.textContent = 'Placed on the table · Exit AR to return to 3D';
      });
      renderer.setAnimationLoop((time, frame) => {
        if (frame && !mandap.visible) {
          const hit = frame.getHitTestResults(source)[0];
          const pose = hit?.getPose(renderer.xr.getReferenceSpace());
          // A horizontal hit has an upward-facing local Y axis.
          const ready = !!pose && pose.transform.matrix[5] > .9;
          if (ready) ring.position.copy(pose.transform.position);
          if (ring.visible !== ready) aim.textContent = ready ? 'Tap to place the mandap here.' : search;
          ring.visible = ready;
        }
        draw();
      });
      session.addEventListener('end', () => {
        overlay.hidden = true;
        ring.visible = false;
        mandap.visible = true;
        mandap.position.set(0, 0, 0);
        mandap.rotation.y = 0;
        mandap.scale.setScalar(1);
        controls.enabled = true;
        tabletop.disabled = false;
        hint.textContent = instructions;
        camera.fov = 38;
        camera.near = .01;
        camera.far = 100;
        fit();
        renderer.setAnimationLoop(draw);
      }, { once: true });
    } catch (error) {
      console.warn('Tabletop AR unavailable', error);
      if (session) await session.end().catch(reason => console.warn('Session ended', reason));
      tabletop.disabled = false;
      hint.textContent = 'Tabletop AR needs Chrome, ARCore and permission. You can still drag to explore.';
    }
  };
}

preview().catch(error => {
  console.error('Could not prepare preview', error);
  if (!reset.hidden) {
    hint.textContent = 'Tabletop AR unavailable. Drag to turn or pinch to zoom.';
    return;
  }
  hint.textContent = 'Could not load the mandap. Check your connection and WebGL support.';
  document.querySelector('#retry').hidden = false;
});
