import { loadArtifact, validId } from './artifact.mjs';
import { offerBrowserSave } from './browser-save.mjs';

const playOrigin = 'https://skyloop-play-pilot.skyloop-shared-game-assets.workers.dev';

// The Worker serves each reviewed camera snapshot on its own origin. A new
// release of the same game must earn its own entry before receiving camera access.
const cameraOrigins = new Map([
  ['JZBfvU9XztG9qun8QLap/legacy-f2d64940d3ee6c6dc60cb389d294079f3b50d0e48a7f5910773d9180a7cb9d15',
    'https://skyloop-camera-vitreous.skyloop-shared-game-assets.workers.dev'],
  ['oVXfHVxRFo55saZAqoKj/legacy-8a66f7aa44c76994789251dcac7736392071b151b23c6a23a34d8faa6cdde62d',
    'https://skyloop-camera-food.skyloop-shared-game-assets.workers.dev'],
  ['w2HfdAbuZzs7QQ6sW6Cl/legacy-7cbedaca7867466b808161ca590d7a9d76679ffa4568e9362e2333865a080e34',
    'https://skyloop-camera-velocity.skyloop-shared-game-assets.workers.dev'],
]);

export async function readPublishedGame(db, id) {
  if (!validId(id)) throw new Error('Invalid game ID');
  const snapshot = await db.collection('ai_games').doc(id).get({ source: 'server' });
  const game = snapshot.exists && snapshot.data();
  return game?.isPublished === true && game.publishStatus === 'complete' ? game : null;
}

export function publishedPlayUrl(game, id) {
  if (game.playUrl == null) return null;
  if (!validId(id) || !validId(game.releaseId)) throw new Error('Invalid public release');
  const key = `${id}/${game.releaseId}`;
  const origin = cameraOrigins.get(key) ?? playOrigin;
  const expected = `${origin}/play/${key}/index.html`;
  if (game.playUrl !== expected) throw new Error('Unexpected public play URL');
  return expected;
}

export async function createGameFrame(game, id, db) {
  // A listing retained by the portal may have migrated or been withdrawn since it was shown.
  if (game.playUrl == null) game = await readPublishedGame(db, id);
  if (!game) throw new Error('Game unavailable');

  const frame = document.createElement('iframe');
  frame.title = game.title || 'AI game';
  frame.referrerPolicy = 'no-referrer';
  const playUrl = publishedPlayUrl(game, id);
  const cameraOrigin = playUrl && cameraOrigins.get(`${id}/${game.releaseId}`);
  frame.setAttribute('sandbox', cameraOrigin ? 'allow-scripts allow-same-origin' : 'allow-scripts allow-pointer-lock');
  frame.setAttribute('allow', `fullscreen; camera ${cameraOrigin || "'none'"}; microphone 'none'`);
  if (playUrl) {
    frame.src = playUrl;
    if (!cameraOrigin) offerBrowserSave(frame, id, Boolean(game.guestScoreBoard));
  } else {
    const { playerDocument } = await import('./memory-player.mjs');
    const files = await loadArtifact(game, id, path => fetch(
      `https://firebasestorage.googleapis.com/v0/b/dif-instantgames.appspot.com/o/${encodeURIComponent(path)}?alt=media`,
      { credentials: 'omit', signal: AbortSignal.timeout(20000) }
    ));
    frame.srcdoc = playerDocument(files);
  }
  return frame;
}
