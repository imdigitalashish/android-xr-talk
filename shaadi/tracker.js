import { Controller } from './vendor/mindar.js';
import { Group, Matrix4 } from './vendor/three.js';
import { createScene } from './scene.js';

export async function track({ dialog, video, hint, tilt, frame, signal, failed }) {
  const target = await fetch('invitation.mind', { signal });
  if (!target.ok) throw new Error(`Invitation target: ${target.status}`);
  const data = await target.arrayBuffer();
  const { scene, renderer, camera, mandap, draw } = await createScene(dialog, signal);
  const anchor = new Group();
  anchor.matrixAutoUpdate = false;
  anchor.visible = false;
  anchor.add(mandap);
  scene.add(anchor);
  mandap.scale.setScalar(.55);
  const found = () => mandap.rotation.x === Math.PI / 2
    ? 'Card found · Lower your phone to see under the roof.'
    : 'Card found · Move slowly';
  function setFlat(flat) {
    // On a wall the front should face the audience; on paper stand along the card normal.
    mandap.rotation.x = flat ? Math.PI / 2 : .36;
    mandap.position.y = flat ? 0 : -.195;
    tilt.textContent = flat ? 'Use upright card' : 'Use flat card';
    if (anchor.visible) hint.textContent = found();
  }
  setFlat(false);
  tilt.addEventListener('click', () => setFlat(mandap.rotation.x !== Math.PI / 2), { signal });
  const center = new Matrix4();
  const controller = new Controller({
    inputWidth: video.videoWidth, inputHeight: video.videoHeight,
    warmupTolerance: 2, missTolerance: 4,
    onUpdate({ type, worldMatrix }) {
      if (signal.aborted || type !== 'updateMatrix') return;
      if (worldMatrix) {
        anchor.matrix.fromArray(worldMatrix).multiply(center);
        anchor.matrixWorldNeedsUpdate = true;
      }
      if (anchor.visible !== !!worldMatrix) {
        anchor.visible = frame.hidden = !!worldMatrix;
        hint.textContent = worldMatrix ? found() : 'Card lost. Bring the whole invitation back into view.';
      }
    }
  });
  signal.addEventListener('abort', () => controller.dispose(), { once: true });
  controller.worker.onerror = () => {
    if (!signal.aborted) failed('Tracking stopped. Restart the scanner or explore in 3D.');
  };
  const { dimensions: [[width, height]] } = controller.addImageTargetsFromBuffer(data);
  center.makeScale(width, width, width).setPosition(width / 2, height / 2, 0);
  const proj = controller.getProjectionMatrix();
  camera.near = proj[14] / (proj[10] - 1);
  camera.far = proj[14] / (proj[10] + 1);
  function resize() {
    const w = dialog.clientWidth, h = dialog.clientHeight;
    video.width = video.videoWidth;
    video.height = video.videoHeight;
    // Match object-fit: cover, including phones rotating the stream mid-session.
    const scale = Math.max(w / video.width, h / video.height);
    camera.fov = 360 / Math.PI * Math.atan(h / (scale * controller.inputHeight * proj[5]));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  resize();
  video.addEventListener('resize', resize, { signal });
  window.addEventListener('resize', resize, { signal });
  controller.dummyRun(video);
  frame.hidden = tilt.hidden = false;
  hint.textContent = 'Fit the whole invitation inside the frame, not the QR code.';
  renderer.setAnimationLoop(draw);
  controller.processVideo(video);
}
