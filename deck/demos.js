(() => {
  const depth = 'https://developers.google.com/ar/develop/depth';
  const depthMedia = 'https://developers.google.com/static/ar/develop/depth/videos/';
  const cloud = 'https://developers.google.com/ar/develop/cloud-anchors';
  const cloudMedia = 'https://developers.google.com/static/ar/images/cloud-anchors/';
  const clips = {
    pose: [
      ['Head rotation changes the relative direction of fixed sound sources', 'assets/spatial-rotate.mp4'],
      ['Differences in arrival time at the two ears help locate a sound. This is not obstruction.', 'assets/soundwave-to-ears3.mp4'],
    ],
    geometry: [
      ['Jetpack XR · raw depth, not a mobile or AURA recording', 'https://developer.android.com/static/develop/xr/jetpack-xr-sdk/videos/arcore_raw_depth.mp4', 'https://developer.android.com/develop/xr/jetpack-xr-sdk/arcore/depth'],
      ['Mobile ARCore · depth effects', depthMedia + 'depth-use-cases.mp4', depth],
      ['Mobile ARCore · collisions', depthMedia + 'collision.mp4', depth],
    ],
    light: [
      ['Mobile ARCore · environment probe and reflections', 'https://redirector.gvt1.com/edgedl/arcore/_lorry/environment-probe.mp4', 'https://developers.google.com/ar/develop/lighting-estimation'],
    ],
    bridge: [['Optical see-through illustration', 'assets/optics.mp4']],
    anchor: [['Independent and shared corrections, not measured drift', 'assets/corrections.mp4']],
    raycast: [
      ['Mobile ARCore · regular vs depth hit test', depthMedia + 'regular-vs-depth-hit-test.mp4', depth],
      ['Obstruction: a wall crosses the ray. The received waveform gets quieter and smoother (reduced gain and low-pass filtering). Original model, not engine footage or a calibrated acoustic simulation.', 'assets/ray-audio.mp4'],
    ],
    occlusion: [
      ['Mobile ARCore · occlusion', 'https://redirector.gvt1.com/edgedl/arcore/cat-occlusion.mp4', depth],
      ['Mobile ARCore · depth of field', depthMedia + 'depth-of-field.mp4', depth],
    ],
    bounds: [['An approximate box follows a laptop', 'assets/bounds.mp4']],
    marker: [
      ['Mobile ARCore · tracking a reference image, NOT decoding a QR code', 'https://developers.google.com/static/ar/images/augmented-images-demo.mp4', 'https://developers.google.com/ar/develop/augmented-images'],
      ['A label follows a QR marker', 'assets/marker.mp4'],
    ],
    persist: [
      ['Mobile ARCore Cloud Anchors · host, distinct from local Jetpack XR persistence', cloudMedia + 'cloud-anchor-part-1.mp4', cloud + '#hosting'],
      ['Mobile ARCore Cloud Anchors · resolve using the ID', cloudMedia + 'cloud-anchor-part-2.mp4', cloud + '#resolving'],
      ['Local persistence across sessions', 'assets/persist.mp4'],
    ],
  };

  const track = document.createElement('div');
  track.className = 'demo-track';
  document.body.append(track);
  const deck = document.querySelector('.reveal');
  const localNames = { pose: 'Resonance Audio · local', raycast: 'Ray + sound · local' };
  let sequence;

  function removePage(page) {
    const video = page.querySelector('video');
    video.pause();
    video.removeAttribute('src');
    video.load();
    page.remove();
  }

  function finish(message) {
    if (!sequence) return;
    const { launch, timer } = sequence;
    sequence = null;
    clearTimeout(timer);
    for (const page of [...track.children]) removePage(page);
    document.body.classList.remove('showing-demos');
    deck.inert = false;
    launch.disabled = false;
    launch.textContent = message || launch.dataset.label;
    if (message) {
      launch.statusTimer = setTimeout(() => { launch.textContent = launch.dataset.label; }, 5000);
    }
  }

  function show(index) {
    const { pages, launch, online } = sequence;
    if (!pages[index]) return finish();
    if (online && !navigator.onLine) return finish('Offline · Google demo unavailable');
    clearTimeout(sequence.timer);
    const previous = sequence.page;
    if (previous && previous.hidden) removePage(previous);
    else previous?.querySelector('video').pause();

    const [title, src] = pages[index];
    const page = document.createElement('section');
    page.hidden = true;
    const video = document.createElement('video');
    video.setAttribute('aria-label', title);
    video.muted = video.playsInline = true;
    page.append(video);
    track.append(page);
    sequence.index = index;
    sequence.page = page;
    launch.textContent = 'Loading demo…';

    const fail = () => {
      if (sequence?.page === page) finish(online ? 'Google demo unavailable · try again' : 'Local demo unavailable');
    };
    const watchPlayback = () => {
      if (sequence?.page !== page) return;
      clearTimeout(sequence.timer);
      sequence.timer = setTimeout(fail, 10000);
    };
    video.addEventListener('error', fail);
    video.addEventListener('timeupdate', watchPlayback);
    video.addEventListener('playing', () => {
      if (sequence?.page !== page) return;
      for (const other of [...track.children]) if (other !== page) removePage(other);
      page.hidden = false;
      deck.inert = true;
      document.body.classList.add('showing-demos');
    }, { once: true });
    video.addEventListener('ended', () => {
      if (sequence?.page === page) show(index + 1);
    });
    watchPlayback();
    video.src = src;
    video.play().catch(fail);
  }

  for (const [topic, items] of Object.entries(clips)) {
    const origin = document.querySelector(`[data-sketch="${topic}"]`);
    const row = document.createElement('div');
    row.className = 'demo-links';
    row.setAttribute('aria-live', 'polite');
    const notes = origin.querySelector('aside.notes');
    notes.append(document.createElement('br'), 'Optional demos: ← / → change clip. Esc or the end returns here.');
    if (origin.matches('.concept')) notes.append(' G goes directly back to the grid.');
    if (topic === 'raycast') {
      notes.append(document.createElement('br'), 'Sound: Android XR Audio SDK documents physical raycast checks; Unreal describes occlusion filtering. These are separate references, not a claim about the prepared app.',
        document.createElement('br'), 'https://developer.android.com/develop/xr/audio-sdk',
        document.createElement('br'), 'https://dev.epicgames.com/documentation/en-us/unreal-engine/sound-attenuation-in-unreal-engine');
    }
    for (const online of [true, false]) {
      const pages = items.filter(([, , source]) => Boolean(source) === online);
      if (!pages.length) continue;
      const key = row.childElementCount ? 'L' : 'D';
      const launch = document.createElement('button');
      launch.type = 'button';
      launch.dataset.key = key;
      launch.setAttribute('aria-keyshortcuts', key);
      launch.textContent = launch.dataset.label = `${key} · ${online ? 'Google demo online' : localNames[topic] || 'Local sketch'}`;
      launch.addEventListener('click', () => {
        if (sequence || Reveal.isOverview() || Reveal.isPaused()) return;
        for (const other of row.children) {
          clearTimeout(other.statusTimer);
          other.textContent = other.dataset.label;
        }
        sequence = { launch, pages, online };
        launch.disabled = true;
        show(0);
      });
      row.append(launch);
      let rights = 'Original local illustration, not device footage.';
      if (online) rights = 'Google-hosted, online only. Stream from the publisher; no redistribution rights assumed.';
      if (topic === 'pose') rights = 'Resonance Audio · licensed local conversions, Apache 2.0 · https://resonance-audio.github.io/resonance-audio/discover/concepts.html';
      notes.append(document.createElement('br'), `${key} · ${rights}`);
      for (const [title, src, source] of pages) {
        notes.append(document.createElement('br'), title, ' · ', source ? `${source} · ${src}` : src);
      }
    }
    origin.append(row);
  }

  // Leave the main Reveal slide, fragment and hash untouched while the optional track plays.
  window.addEventListener('keydown', event => {
    if (event.metaKey || event.altKey || event.ctrlKey) return;
    if (sequence) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (event.key.toLowerCase() === 'g' && sequence.launch.closest('.concept')) {
        finish();
        Reveal.getCurrentSlide().querySelector('.term.selected').click();
        return;
      }
      if (event.key === 'Escape') finish();
      if (event.key === 'ArrowLeft') show(sequence.index - 1);
      if (event.key === 'ArrowRight' || event.key === ' ') show(sequence.index + 1);
      return;
    }
    if (!['d', 'l'].includes(event.key.toLowerCase()) || Reveal.isOverview() || Reveal.isPaused()) return;
    const current = Reveal.getCurrentSlide();
    const origin = current.querySelector('.concept.current-fragment') || current;
    const launch = origin.querySelector(`:scope > .demo-links button[data-key="${event.key.toUpperCase()}"]`);
    if (!launch) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) launch.click();
  }, true);
  for (const event of ['slidechanged', 'fragmentshown', 'fragmenthidden', 'overviewshown']) {
    Reveal.on(event, () => finish());
  }
  window.addEventListener('pagehide', () => finish());
})();
