(() => {
  const old = document.querySelector('footer');
  if (old && !old.classList.contains('agp-footer')) old.outerHTML = `<footer class="agp-footer wrap">
  <a class="agp-brand" href="/" aria-label="Alt Games Portal home">
      <span class="badge-art"><img src="/assets/brand/brand-logo.png" alt="" width="44" height="44"></span>
      <span>Alt <b>Games</b></span>
    </a>
  <nav aria-label="Explore more">
    <a href="/library/">Library</a><a href="/ai-games/library/">AI Games</a><a href="/bio/">Game Lab</a>
    <a href="/blog/">Blog</a><a href="/about/">About</a><a href="/contact/">Contact</a>
    <a href="/privacy/">Privacy</a><a href="/terms/">Terms</a>
  </nav>
  <small>© 2026 Alt Games Portal</small>
</footer>`;
})();
