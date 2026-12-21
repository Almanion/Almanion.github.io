(() => {
  'use strict';

  const root = document.documentElement;
  const toggle = document.querySelector('.motion');
  const games = document.querySelectorAll('.game');
  const chart = document.querySelector('.chart');
  const orbit = chart.querySelector('animateMotion');
  const orbitalCard = chart.closest('.game');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pauseKey = 'almanion:games:paused';
  let paused = false;
  let level;

  // A file URL has no web server to turn a directory into its index page.
  if (location.protocol === 'file:') {
    for (const link of document.querySelectorAll('.actions a')) {
      if (link.pathname.endsWith('/')) link.pathname += 'index.html';
    }
  }

  // Keep the catalogue independent from the preferences and saves of each game.
  function readPreferences() {
    try {
      paused = localStorage.getItem(pauseKey) === '1';
      level = JSON.parse(localStorage.getItem('siteSettings'))?.animationLevel;
    } catch { /* The switch still works without storage. */ }
    updateMotion();
  }

  function updateMotion() {
    const disabled = reduced.matches || level === 'off';
    toggle.hidden = disabled;
    toggle.setAttribute('aria-checked', String(!disabled && !paused));
    root.toggleAttribute('data-paused', paused);
    if (disabled) delete root.dataset.motion;
    else root.dataset.motion = level === 'medium' ? 'medium' : 'max';
    updateOrbit();
  }

  function updateOrbit() {
    if (!chart.classList.contains('ready')) return;
    if (!paused && root.dataset.motion && !document.hidden && orbitalCard.classList.contains('visible')) {
      chart.unpauseAnimations();
    } else {
      chart.pauseAnimations();
    }
  }

  if (typeof orbit.beginElement === 'function' && typeof chart.pauseAnimations === 'function') {
    chart.pauseAnimations();
    orbit.beginElement();
    chart.classList.add('ready');
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.classList.toggle('visible', entry.isIntersecting);
      updateOrbit();
    });
    games.forEach(game => observer.observe(game));
  } else {
    games.forEach(game => game.classList.add('visible'));
  }

  toggle.addEventListener('click', () => {
    paused = !paused;
    try { localStorage.setItem(pauseKey, paused ? '1' : '0'); } catch { /* Session only. */ }
    updateMotion();
  });
  document.addEventListener('visibilitychange', updateOrbit);
  reduced.addEventListener('change', updateMotion);
  window.addEventListener('pageshow', readPreferences);
  window.addEventListener('storage', event => {
    if (!event.key || event.key === pauseKey || event.key === 'siteSettings') readPreferences();
  });
  readPreferences();
})();
