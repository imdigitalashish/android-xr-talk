import {
  AnimationMixer, Box3, CanvasTexture, Clock, DirectionalLight, GLTFLoader, Group,
  HemisphereLight, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene,
  Vector3, WebGLRenderer
} from './vendor/three.js';

function shadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const fade = ctx.createRadialGradient(64, 64, 12, 64, 64, 64);
  fade.addColorStop(0, '#30071699');
  fade.addColorStop(.65, '#30071655');
  fade.addColorStop(1, '#30071600');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  const plane = new Mesh(new PlaneGeometry(1.65, 1.18),
    new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false }));
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = -.003;
  return plane;
}

export async function createScene(container, signal) {
  const response = await fetch('mandap.glb', { signal });
  if (!response.ok) throw new Error(`Mandap: ${response.status}`);
  const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), './');
  signal?.throwIfAborted();
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  container.append(renderer.domElement);
  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 1, .01, 100);
  const sun = new DirectionalLight(0xffefda, 2);
  sun.position.set(3, 5, 4);
  scene.add(sun, new HemisphereLight(0xfff9ef, 0xffd8cb, 1.85));

  // Wrap the animated root so clip transforms cannot overwrite the one-unit width.
  const bounds = new Box3().setFromObject(gltf.scene, true);
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const normalized = new Group();
  normalized.add(gltf.scene);
  normalized.scale.setScalar(1 / size.x);
  normalized.position.set(-center.x, -bounds.min.y, -center.z).divideScalar(size.x);
  const mandap = new Group();
  mandap.add(normalized, shadow());
  scene.add(mandap);
  const mixer = new AnimationMixer(gltf.scene);
  for (const clip of gltf.animations) mixer.clipAction(clip).play();
  const clock = new Clock();
  function draw() {
    mixer.update(Math.min(.1, clock.getDelta()));
    renderer.render(scene, camera);
  }
  signal?.addEventListener('abort', () => {
    renderer.setAnimationLoop(null);
    renderer.domElement.remove();
    renderer.dispose();
    renderer.forceContextLoss();
  }, { once: true });
  return { scene, camera, renderer, mandap, draw, height: size.y / size.x };
}
