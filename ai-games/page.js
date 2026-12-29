import { brandedTitle, share, score, node, harmonize, trackFrameLoad } from '../js/catalog.js';
import { validId } from './artifact.mjs';
import { sharePath } from './share-link.mjs';
import { createGameFrame, readPublishedGame } from './published-player.mjs';
import { setupPlayerDisplay } from './player-display.mjs';
import { flushBrowserSave } from './browser-save.mjs';

const $ = id => document.getElementById(id);
const id = document.body.dataset.gameId || new URL(location.href).searchParams.get('gameId');
let game;
let visit = 0;
function status(message, busy = false) {
  $('status').classList.toggle('sr', busy);
  $('status').textContent = message;
}

function excludeMissingGame() {
  const meta = document.createElement('meta');
  meta.name = 'robots';
  meta.content = 'noindex';
  document.head.append(meta);
}

// Refresh the static card in place. A legacy query URL only has a generic card.
function setGameMetadata(title, description, preview) {
  const path = sharePath(id);
  const canonical = document.querySelector('link[rel="canonical"]') || document.createElement('link');
  canonical.rel = 'canonical';
  canonical.href = 'https://gamesp.xyz' + path;
  const socialUrl = document.querySelector('meta[property="og:url"]') || document.createElement('meta');
  socialUrl.setAttribute('property', 'og:url');
  socialUrl.content = canonical.href;
  if (!canonical.isConnected) document.head.append(canonical);
  if (!socialUrl.isConnected) document.head.append(socialUrl);
  if (!document.body.dataset.gameId && path.startsWith('/ai-games/play/')) {
    // Copying the address bar after opening an older link should also share the rich card.
    history.replaceState(history.state, '', path + location.hash);
  }

  function social(field, value) {
    for (const meta of document.head.querySelectorAll(`[property="og:${field}"], [name="twitter:${field}"]`)) {
      meta.content = value;
    }
  }
  document.title = brandedTitle(title);
  social('title', document.title);
  const snippet = description.trim().replace(/\s+/g, ' ') || `Play ${title}, a game made with Skyloop, in your browser.`;
  document.querySelector('meta[name="description"]').content = snippet;
  social('description', snippet);
  if (preview) {
    const image = new URL(preview);
    if (image.hostname === 'firebasestorage.googleapis.com') image.searchParams.delete('token');
    social('image', image.href);
    social('image:alt', 'Game preview for ' + title);
    // The dimensions and MIME type in the fallback card describe the site artwork.
    for (const field of ['width', 'height', 'type']) {
      document.head.querySelector(`[property="og:image:${field}"]`)?.remove();
    }
  }
  return canonical.href;
}

const display = setupPlayerDisplay({
  player: $('player'), toggle: $('fullscreen'), close: $('stop'),
  background: [...document.querySelectorAll('.site-header, .game-heading, #status, #retry, #details')]
});
const platform = navigator.userAgentData?.platform || navigator.userAgent;
$('android-download').hidden = !/android/i.test(platform);

async function closePlayer() {
  await flushBrowserSave($('frame-host').querySelector('iframe'));
  await display.exit();
  $('frame-host').replaceChildren();
  $('player').hidden = true;
  $('details').hidden = false;
}

async function play() {
  const openingVisit = visit;
  $('play').disabled = true;
  $('play').setAttribute('aria-busy','true');
  status('Loading game files…', true);
  try {
    const frame = await createGameFrame(game, id, firebase.firestore());
    if (openingVisit !== visit) return;
    $('frame-host').classList.toggle('portrait', game.isPortrait !== false && game.orientation !== 'landscape');
    trackFrameLoad(frame);
    $('frame-host').replaceChildren(frame);
    $('details').hidden = true;
    $('player').hidden = false;
    status('');
    $('stop').focus({preventScroll:true});
    $('player').scrollIntoView({block:'start'});
  } catch {
    await closePlayer();
    status('Could not load this game. Check your connection and try Play again, or open the link in a full browser. The game may no longer be available.');
  } finally {
    $('play').disabled = false;
    $('play').removeAttribute('aria-busy');
  }
}

async function load() {
  $('retry').hidden = true;
  if (!validId(id)) {
    excludeMissingGame();
    $('title').textContent = 'Choose an AI game';
    status('This link is missing a valid game ID. Explore AI games to find something to play.');
    return;
  }
  try {
    if (!globalThis.firebase) throw new Error('Firebase unavailable');
    if (!firebase.apps.length) firebase.initializeApp({
      apiKey: 'AIzaSyCa21G1mEhrJKmoPLRZ8hbJikyI4lGdY5Y',
      projectId: 'dif-instantgames',
      appId: '1:555879374010:web:405a0d17f2b1b20e85b683'
    });
    game = await readPublishedGame(firebase.firestore(), id);
    if (!game) {
      excludeMissingGame();
      $('title').textContent = 'Game unavailable';
      status('This game does not exist or is no longer published.');
      return;
    }
    const title = (typeof game.title === 'string' && game.title.trim()) || 'Untitled AI game';
    $('title').textContent = title;
    $('description').textContent = typeof game.description === 'string' ? game.description : '';
    $('category').textContent = typeof game.category === 'string' ? game.category : 'AI game';
    const preview = Array.isArray(game.screenshotUrls) && game.screenshotUrls.find(value => {
      try { return typeof value === 'string' && new URL(value).protocol === 'https:'; } catch { return false; }
    });
    if (preview) {
      $('preview').onload = () => { $('preview').hidden = false; $('placeholder').hidden = true; };
      $('preview').src = preview;
    }
    harmonize($('details'), preview);
    const url = setGameMetadata(title, $('description').textContent, preview);
    share($('share'), title, url);
    const rating = score(game);
    if (rating) $('facts').append(rating);
    if (game.stats?.playCount != null) $('facts').append(node('span','',game.stats.playCount.toLocaleString() + ' plays'));
    if (typeof game.isPortrait === 'boolean') $('facts').append(node('span','',game.isPortrait ? 'Portrait' : 'Landscape'));
    $('placeholder').textContent = 'AI GAME';
    status('');
    return true;
  } catch (error) {
    const unavailable = error.code === 'permission-denied';
    if (unavailable) excludeMissingGame();
    $('title').textContent = unavailable ? 'Game unavailable' : 'Could not open game';
    status(unavailable ? 'This game does not exist or is no longer published.' : 'Check your connection and try again.');
    $('retry').hidden = unavailable;
  }
}
$('play').addEventListener('click', play);
$('stop').addEventListener('click', async () => { await closePlayer(); $('play').focus(); });
$('retry').addEventListener('click', () => location.reload());
window.addEventListener('pagehide', () => {
  visit++;
  if ($('player').hidden) return;
  $('frame-host').replaceChildren();
  void display.exit();
  $('player').hidden = true;
  $('details').hidden = false;
});

load().then(ready => {
  const details = $('details');
  details.hidden = !ready;
  details.removeAttribute('aria-busy');
  details.removeAttribute('aria-hidden');
  details.inert = false;
});
