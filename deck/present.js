(() => {
  let active;
  function playDemo(video) {
    video.play().catch(error => {
      if (video !== active && error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') {
        console.warn('Autoplay blocked. Click the demo to play.');
        return;
      }
      console.error(`Cannot play ${video.currentSrc}`, error);
    });
  }

  function syncDemo() {
    const video = Reveal.isOverview() ? null : Reveal.getCurrentSlide()?.querySelector('.demo > video');
    if (active === video) return;
    if (active) {
      active.autoplay = false;
      active.pause();
      active.currentTime = 0;
    }
    active = video;
    if (!video) return;
    video.preload = 'auto';
    video.autoplay = video.muted = true;
    playDemo(video);
  }

  Reveal.on('ready', syncDemo);
  Reveal.on('slidechanged', syncDemo);
  Reveal.on('overviewshown', syncDemo);
  Reveal.on('overviewhidden', syncDemo);
  document.addEventListener('click', event => {
    if (active?.paused && event.target.closest('.demo')) playDemo(active);
  });
  if (Reveal.isReady()) syncDemo();

  const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
  async function addStudioLinks() {
    const response = await fetch(local ? 'studio.json' : 'public-source.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`Studio links: HTTP ${response.status}`);
    const targets = await response.json();
    for (const group of document.querySelectorAll('[data-studio]')) {
      const guide = group.closest('.field-guide');
      const fallback = guide ? guide.querySelector('output') : document.createElement('output');
      for (const key of group.dataset.studio.split(' ')) {
        const target = targets[key];
        if (!target) continue;
        const link = document.createElement('a');
        link.href = target.href;
        link.textContent = target.label;
        link.title = `${local ? 'Open in Android Studio' : 'View on GitHub'}: ${target.location}`;
        if (!local) {
          link.target = '_blank';
          link.rel = 'noopener';
        }
        link.addEventListener('click', () => {
          fallback.textContent = `Cmd+Shift+O → ${target.location}`;
        });
        group.append(link);
      }
      if (guide) {
        if (!group.childElementCount) {
          group.textContent = 'Not linked';
          group.classList.add('unavailable');
        }
        continue;
      }
      if (!group.childElementCount) continue;
      group.prepend(local ? 'Open in Android Studio:' : 'View on GitHub:');
      group.append(fallback);
      group.hidden = false;
    }
    Reveal.layout();
  }

  if (local || location.hostname === 'imdigitalashish.github.io') {
    addStudioLinks().catch(error => console.error('Source navigation unavailable.', error));
  }
})();
