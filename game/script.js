import { $, harmonize, share } from '/js/catalog.js';
import { setupPlayerDisplay } from '/ai-games/player-display.mjs';

// The page, links and playable frame already exist. Enhance them in place.
const canonical = document.querySelector('link[rel="canonical"]').href;
if (new URLSearchParams(location.search).has('id')) {
  const url = new URL(location.href);
  url.searchParams.delete('id');
  history.replaceState(history.state, '', url);
}

$('backGame').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) {
    event.preventDefault();
    history.back();
  }
});
$('playFocus').addEventListener('click', event => {
  event.preventDefault();
  $('gameFrame').focus({preventScroll:true});
  $('gameFrame').scrollIntoView({block:'center'});
});

$('fullscreenBtn').hidden = false;
const display = setupPlayerDisplay({
  player:$('playbox'), toggle:$('fullscreenBtn'), close:$('backGame'),
  background:[...document.querySelectorAll('.game-header,.crumbs,#gameInfo,#related,footer,[data-app-promo],.skip')]
});
window.addEventListener('pagehide', () => void display.exit());
$('share').hidden = false;
share($('share'), $('title').textContent, canonical);
harmonize($('gameInfo'), $('gameInfo').querySelector('img').src);
