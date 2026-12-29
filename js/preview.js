import { $, image, artwork, name, node, genre, harmonize, share, score, trackFrameLoad } from './catalog.js';
import { validId } from '../ai-games/artifact.mjs';
import { sharePath } from '../ai-games/share-link.mjs';
import { createGameFrame, readPublishedGame } from '../ai-games/published-player.mjs';
import { setupPlayerDisplay } from '../ai-games/player-display.mjs';
import { flushBrowserSave } from '../ai-games/browser-save.mjs';

const sheet = $('appModal');
const player = $('modalPlayer');
const details = $('modalDetails');
const play = $('modalPlayBtn');
const message = $('modalStatus');
const close = sheet?.querySelector('form');
let revision = 0;
let display;
if (sheet) {
  display = setupPlayerDisplay({
    player, toggle:$('expandPlayer'), close:$('exitPlayer'), background:[details, close]
  });
  async function exitGame() {
    const current = revision;
    await flushBrowserSave(player.querySelector('iframe'));
    if (current === revision && sheet.open) sheet.close();
  }
  $('exitPlayer').onclick = exitGame;
  sheet.addEventListener('cancel', event => {
    if (player.hidden) return;
    event.preventDefault();
    void exitGame();
  });
  sheet.addEventListener('close', () => {
    revision++;
    details.removeAttribute('aria-busy');
    play.removeAttribute('aria-busy');
    void display.exit();
    player.querySelector('.frame-host').replaceChildren();
    player.hidden = true;
    close.hidden = details.hidden = false;
    document.dispatchEvent(new Event('app:modal-closed'));
  });
  const handle = sheet.querySelector('.drag-handle');
  let start;
  handle.onpointerdown = event => {
    start = event.clientY;
    handle.setPointerCapture(event.pointerId);
  };
  handle.onpointerup = event => { if (event.clientY - start > 90) sheet.close(); };
  window.addEventListener('pagehide', () => sheet.close());
}

export async function openPreview(item, connection, unavailable) {
  const current = ++revision;
  const id = item.id;
  const banner = details.querySelector('.banner');
  details.setAttribute('aria-busy','true');
  play.removeAttribute('aria-busy');
  banner.replaceChildren();
  const cover = artwork(item,'cover',900);
  if (cover) banner.append(image(item,'cover',900,true));
  $('modalTitle').textContent = item.title || 'AI game';
  $('modalCategory').textContent = item.category ? genre(item) : '';
  $('modalStats').replaceChildren();
  $('modalDesc').textContent = '';
  play.disabled = true;
  $('share').disabled = true;
  message.classList.add('sr');
  message.textContent = 'Checking availability…';
  harmonize(sheet, null);
  sheet.showModal();
  document.dispatchEvent(new Event('app:modal-opened'));
  let db, game;
  try {
    db = await connection;
    if (validId(id)) game = await readPublishedGame(db, id);
  } catch (error) {
    if (revision !== current) return;
    if (error.code !== 'permission-denied') {
      const retry = node('button', 'pill', 'Try again');
      retry.onclick = () => location.assign('/ai-games/library/?game=' + encodeURIComponent(id));
      message.replaceChildren('The game couldn’t load. ', retry);
      return;
    }
  } finally {
    if (revision === current) {
      details.removeAttribute('aria-busy');
      message.classList.remove('sr');
    }
  }
  if (revision !== current) return;
  if (!game) {
    unavailable?.();
    banner.replaceChildren();
    $('modalCategory').textContent = '';
    $('modalTitle').textContent = 'Game unavailable';
    message.textContent = 'This game is missing or no longer published.';
    return;
  }
  if (!cover || cover !== artwork(game,'cover',900)) banner.replaceChildren(image(game,'cover',900,true));
  harmonize(sheet, artwork(game));
  $('modalTitle').textContent = name(game);
  $('modalCategory').textContent = genre(game);
  $('modalDesc').textContent = game.description || '';
  const facts = $('modalStats');
  const rating = score(game);
  if (rating) facts.append(rating);
  if (game.stats?.playCount != null) facts.append(node('span','',game.stats.playCount.toLocaleString() + ' plays'));
  if (game.isPortrait != null) facts.append(node('span','',game.isPortrait ? 'Portrait' : 'Landscape'));
  share($('share'), name(game), 'https://gamesp.xyz' + sharePath(id));
  $('share').disabled = false;
  const restricted = /Instagram|FBAN|FBAV/i.test(navigator.userAgent) && /iPad|iPhone|iPod/.test(navigator.userAgent);
  const playable = game.playUrl || game.htmlContent || (game.storageBasePath && (game.fileManifest || game.files));
  if (!playable) unavailable?.();
  play.disabled = restricted || !playable;
  message.textContent = restricted ? 'Share this link and open it in Safari to play.' :
    play.disabled ? 'This game isn’t available to play here.' : '';
  play.onclick = async () => {
    message.classList.add('sr');
    message.textContent = 'Loading game…';
    play.setAttribute('aria-busy','true');
    play.disabled = true;
    try {
      const frame = await createGameFrame(game, id, db);
      if (current !== revision || !sheet.open) return;
      const host = player.querySelector('.frame-host');
      host.classList.toggle('portrait', game.isPortrait && game.orientation !== 'landscape');
      trackFrameLoad(frame);
      host.replaceChildren(frame);
      details.hidden = close.hidden = true;
      player.hidden = false;
      $('exitPlayer').focus();
      window.gtag?.('event','level_start',{level_name:name(game),content_type:'ai_game',item_id:id});
    } catch {
      if (current === revision) message.textContent = 'Game unavailable. Check your connection and try Play again.';
    } finally {
      if (current === revision) {
        message.classList.remove('sr');
        play.disabled = false;
        play.removeAttribute('aria-busy');
      }
    }
  };
}
