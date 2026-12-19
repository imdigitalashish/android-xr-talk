const dialog = document.querySelector('dialog');
const video = document.querySelector('video');
const hint = document.querySelector('#hint');
const frame = document.querySelector('#frame');
const tilt = document.querySelector('#tilt');
const recovery = document.querySelector('#recovery');
let session;

function stop() {
  session?.abort();
  session = null;
  video.srcObject?.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  frame.hidden = tilt.hidden = true;
}

function failed(message) {
  stop();
  hint.textContent = message;
  recovery.hidden = false;
}

async function start() {
  if (!dialog.open) dialog.showModal();
  recovery.hidden = true;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    failed('Open this page over HTTPS in Chrome or Safari to scan, or explore without a camera.');
    return;
  }
  session = new AbortController();
  const { signal } = session;
  hint.textContent = 'Allow camera access to scan the invitation.';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'environment', width: { ideal: 960 }, height: { ideal: 720 } }
    });
    if (signal.aborted) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    video.srcObject = stream;
    stream.getVideoTracks()[0].addEventListener('ended', () => failed('Camera disconnected. Try again.'), { signal });
    hint.textContent = 'Preparing the scanner…';
    const timeout = setTimeout(() => failed('The scanner took too long. Check your connection and retry.'), 30000);
    signal.addEventListener('abort', () => clearTimeout(timeout), { once: true });
    const [tracker] = await Promise.all([import('./tracker.js'), video.play()]);
    signal.throwIfAborted();
    await tracker.track({ dialog, video, hint, tilt, frame, signal, failed });
    clearTimeout(timeout);
  } catch (error) {
    if (signal.aborted) return;
    console.error('Scanner could not start', error);
    const messages = {
      NotAllowedError: 'Camera blocked. Allow camera access in site settings and try again.',
      NotFoundError: 'No camera found. Connect one or explore in 3D.',
      NotReadableError: 'Camera busy. Close other camera apps and try again.'
    };
    failed(messages[error.name] || 'Could not load the scanner. Check your connection and WebGL support.');
  }
}

document.querySelector('#scan').onclick = document.querySelector('#retry').onclick = start;
document.querySelector('#stop').onclick = () => dialog.close();
dialog.addEventListener('close', stop);
window.addEventListener('pagehide', stop);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && video.srcObject) {
    stop();
    dialog.close();
  }
});
if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-ar').then(supported => {
    document.querySelector('#xr-note').hidden = !supported;
  }).catch(error => console.warn('WebXR unavailable', error));
}
