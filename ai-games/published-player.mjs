import { loadArtifact, validId } from './artifact.mjs';

const playOrigin = 'https://skyloop-play-pilot.skyloop-shared-game-assets.workers.dev';

export async function readPublishedGame(db, id) {
  if (!validId(id)) throw new Error('Invalid game ID');
  const snapshot = await db.collection('ai_games').doc(id).get({ source: 'server' });
  const game = snapshot.exists && snapshot.data();
  return game?.isPublished === true && game.publishStatus === 'complete' ? game : null;
}

export function publishedPlayUrl(game, id) {
  if (game.playUrl == null) return null;
  if (!validId(id) || !validId(game.releaseId)) throw new Error('Invalid public release');
  const expected = `${playOrigin}/play/${id}/${game.releaseId}/index.html`;
  if (game.playUrl !== expected) throw new Error('Unexpected public play URL');
  return expected;
}

export async function createGameFrame(game, id, db) {
  // A listing retained by the portal may have migrated or been withdrawn since it was shown.
  if (game.playUrl == null) game = await readPublishedGame(db, id);
  if (!game) throw new Error('Game unavailable');

  const frame = document.createElement('iframe');
  frame.title = game.title || 'AI game';
  frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
  frame.setAttribute('allow', 'fullscreen');
  frame.referrerPolicy = 'no-referrer';
  const playUrl = publishedPlayUrl(game, id);
  if (playUrl) {
    frame.src = playUrl;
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
