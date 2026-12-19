(() => {
  const slide = document.querySelector('.vocabulary');
  const views = [...slide.querySelectorAll('.concept')];
  const buttons = views.map((view, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'term';
    button.textContent = view.dataset.term;
    button.setAttribute('aria-keyshortcuts', String(i + 1));
    button.setAttribute('aria-controls', view.id);
    button.style.setProperty('--x', `${315 + (i % 4) * 430}px`);
    button.style.setProperty('--y', `${502 + Math.floor(i / 4) * 365}px`);
    button.addEventListener('click', () => {
      if (Reveal.isOverview()) return;
      const target = view.classList.contains('current-fragment') ? back : view;
      Reveal.navigateFragment(Number(target.dataset.fragmentIndex));
    });
    slide.append(button);
    view.classList.add('fragment', 'custom');
    const back = document.createElement('span');
    back.className = 'fragment return-step';
    back.dataset.notes = i + 1 < views.length
      ? `Back at the grid. Next: ${views[i + 1].dataset.term}.`
      : 'Now watch a depth hit on a real surface, then switch to Android Studio.';
    const followup = view.nextElementSibling;
    (followup?.matches('[data-followup]') ? followup : view).after(back);
    return button;
  });
  slide.querySelectorAll('.fragment').forEach((step, index) => {
    step.dataset.fragmentIndex = index;
  });

  function sync() {
    const index = views.findIndex(view => view.classList.contains('current-fragment'));
    slide.classList.toggle('focused', index >= 0);
    buttons.forEach((button, i) => {
      button.classList.toggle('selected', i === index);
      button.setAttribute('aria-expanded', String(i === index));
      button.inert = index >= 0 && i !== index;
    });
  }

  // Keep Reveal's fragment history, hashes, speaker view and arrow controls in charge.
  for (const event of ['ready', 'slidechanged', 'fragmentshown', 'fragmenthidden']) {
    Reveal.on(event, sync);
  }
  window.addEventListener('keydown', event => {
    if (Reveal.getCurrentSlide() !== slide || Reveal.isOverview() || Reveal.isPaused() ||
        event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const term = buttons[Number(event.key) - 1];
    if (!term && !(buttons.includes(event.target) && ['Enter', ' '].includes(event.key))) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) (term || event.target).click();
  }, true);
})();
