// The wordmark and complete controller are already present in the HTML.
(() => {
  const brand = document.querySelector('header .agp-brand, .navbar-brand');
  const art = brand?.querySelector('img, .sprite-logo');
  if (!art) return;
  const preference = matchMedia('(prefers-reduced-motion: no-preference)');
  const motion = () => preference.matches && !navigator.connection?.saveData && !document.hidden;
  let still = art.getAttribute('src');
  let request;
  let turn;

  function stop() {
    request?.abort();
    request = null;
    if (still && art.getAttribute('src') !== still) art.src = still;
    turn?.cancel();
  }

  // Sample the app's underdamped spring, with an exact final rest position.
  function spin() {
    stop();
    if (!motion()) return;
    const w = Math.sqrt(380), damping = .68, wd = w * Math.sqrt(1 - damping ** 2);
    const frames = Array.from({length: 37}, (_, i) => {
      const t = i / 60;
      const p = 1 - Math.exp(-damping * w * t) *
        (Math.cos(wd * t) + damping * w / wd * Math.sin(wd * t));
      return { transform: `rotate(${i === 36 ? 360 : 360 * p}deg)` };
    });
    turn = art.animate(frames, 600);
  }

  brand.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
    if (location.pathname === '/' && !location.search) {
      event.preventDefault();
      if (location.hash) history.replaceState(null, '', '/');
      window.scrollTo(0, 0);
      spin();
    } else if (motion()) {
      // Navigation is immediate. Finish the turn on the destination page.
      try { sessionStorage.setItem('agpTurn', String(Date.now())); } catch {}
    }
  });

  if (!brand.hasAttribute('data-intro')) return;
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('blur', stop);
  document.addEventListener('freeze', stop);
  window.addEventListener('pagehide', stop);
  preference.addEventListener('change', stop);
  navigator.connection?.addEventListener('change', stop);
  new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) stop(); }).observe(art);
  try {
    const turnAt = Number(sessionStorage.getItem('agpTurn'));
    sessionStorage.removeItem('agpTurn');
    const seen = localStorage.getItem('agpIntro4');
    localStorage.setItem('agpIntro4', 'seen');
    if (Date.now() - turnAt < 10000) return spin();
    if (seen || !motion() || location.hash || location.search) return;
  } catch { return; }

  async function intro() {
    if (!motion() || art.getBoundingClientRect().bottom <= 0 || turn) return;
    const controller = request = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    let url;
    try {
      const response = await fetch('/assets/brand/intro-once.webp', {
        signal: controller.signal, priority: 'low'
      });
      if (!response.ok) return;
      url = URL.createObjectURL(await response.blob());
      const ready = new Image();
      ready.src = url;
      await ready.decode();
      if (!motion() || controller.signal.aborted) return;
      art.src = url;
      await new Promise(resolve => setTimeout(resolve, 3523));
    } catch { /* Keep the still on slow or failed transfers. */ }
    finally {
      clearTimeout(timer);
      if (request === controller) stop();
      if (url) URL.revokeObjectURL(url);
    }
  }
  const hero = document.querySelector('.feature img');
  if (hero && !hero.complete) {
    hero.addEventListener('load', intro, { once: true });
    hero.addEventListener('error', intro, { once: true });
  } else intro();
})();
