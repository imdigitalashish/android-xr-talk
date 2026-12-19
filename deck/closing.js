(() => {
  const research = Kit.sketch(document.querySelector('[data-research-path]'));
  for (const [i, y] of [348, 537, 726].entries()) {
    const x = 745 + i * 105;
    research.arrow(research.svg, x, y, x + 106, y, 1600 + i, { color: Kit.YEL, bend: 8 });
    if (i < 2) research.arrow(research.svg, 183, y + 50, 183, y + 134, 1620 + i);
  }

  const loops = document.querySelector('[data-action-loops]');
  const { svg, rc, arrow } = Kit.sketch(loops);
  for (const [y, name, actor] of [[346, 'AR / XR', 'Human Acts'], [681, 'Robotics', 'Robot Acts']]) {
    const words = [[200, name], [460, 'Perceive'], [767, 'Reason']];
    if (name === 'AR / XR') words.push([1074, 'Guide Human']);
    words.push([1416, actor], [1770, 'Verify']);
    for (const [x, word] of words) {
      const label = document.createElement('p');
      label.className = 't';
      if (word === name) label.classList.add('loop-name');
      if (word === actor) label.classList.add('actor');
      label.style.left = `${x}px`;
      label.style.top = `${y}px`;
      label.textContent = word;
      loops.append(label);
    }
    const circle = rc.ellipse(1416, y, 333, 148, Kit.O(y, {stroke: Kit.YEL, strokeWidth: 6}));
    circle.classList.add('actor-ring');
    svg.append(circle);
    const links = name === 'AR / XR' ? [[869, 925], [1217, 1250]] : [[869, 1238]];
    for (const [from, to] of [[575, 662], ...links, [1599, 1678]]) {
      arrow(svg, from, y, to, y, from + y, {bend: 0});
    }
    svg.append(rc.path(`M1770 ${y+53} q0 86 -103 86 H532 q-72 0 -72 -48`,
      Kit.O(y+1, {stroke: Kit.MUTED, strokeWidth: 3, strokeLineDash: [14,12]})));
    arrow(svg, 460, y+91, 460, y+48, y+2, {color: Kit.MUTED, bend: 0});
  }

  const world = document.querySelector('[data-world-model]');
  const film = document.querySelector('[data-d4rt]');
  const status = film.querySelector('.film-status');
  let active, dispose;

  function playFilm() {
    const video = document.createElement('video');
    video.muted = video.loop = video.playsInline = true;
    video.setAttribute('data-ignore', '');
    video.setAttribute('aria-label', 'Google DeepMind D4RT tracking demonstration');
    status.hidden = false;
    status.textContent = 'Loading the DeepMind film…';
    const unavailable = () => {
      if (!video.isConnected) return;
      video.hidden = true;
      status.hidden = false;
      status.textContent = 'Film unavailable · Open the DeepMind article when connected.';
    };
    const timer = setTimeout(unavailable, 12000);
    video.onplaying = () => {
      clearTimeout(timer);
      status.hidden = true;
      video.hidden = false;
    };
    video.onerror = unavailable;
    video.onclick = () => video.play().catch(unavailable);
    film.append(video);
    if (!navigator.onLine) unavailable();
    else {
      video.src = 'https://storage.googleapis.com/gdm-deepmind-com-prod-public/media/media/D4RT_blog_figure-1-dark.mp4';
      video.play().catch(error => {
        if (!video.isConnected) return;
        if (error.name !== 'NotAllowedError') return unavailable();
        clearTimeout(timer);
        status.textContent = 'Click to play';
      });
    }
    return () => {
      clearTimeout(timer);
      video.pause();
      video.remove();
      video.removeAttribute('src');
      video.load();
    };
  }

  async function sync() {
    const slide = Reveal.getCurrentSlide();
    const next = (slide === world || slide === film) && !document.hidden &&
      !Reveal.isOverview() && !Reveal.isPaused() && !Reveal.isSpeakerNotes() ? slide : null;
    if (next === active) return;
    active = next;
    dispose?.();
    dispose = null;
    if (next === film) dispose = playFilm();
    if (next !== world) return;
    try {
      const { mount } = await import('./world-model.js');
      if (active === world && !dispose) dispose = mount(world);
    } catch (error) {
      console.error('Cannot render the world model:', error);
      const message = document.createElement('p');
      message.className = 't film-status';
      message.textContent = 'This scene needs WebGL 2.';
      world.append(message);
      dispose = () => message.remove();
    }
  }
  for (const event of ['ready', 'slidechanged', 'overviewshown', 'overviewhidden', 'paused', 'resumed']) {
    Reveal.on(event, sync);
  }
  document.addEventListener('visibilitychange', sync);
  if (Reveal.isReady()) sync();
})();
