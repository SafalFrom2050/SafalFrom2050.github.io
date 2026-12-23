import { validId } from './artifact.mjs';
import { shareIds } from './share-ids.mjs';

// GitHub Pages cannot select a document by query string. Until the first
// successful build of a new game, keep sharing its working query URL.
export function sharePath(id) {
  if (!validId(id)) throw new Error('Invalid game ID');
  return shareIds.has(id) ? `/ai-games/play/${id}/` : `/ai-games/?gameId=${id}`;
}
