import { validId } from '../artifact.mjs';

// The discovery responses contain public cards, never the data used to start a player.
const endpoint = 'https://us-central1-dif-instantgames.cloudfunctions.net/';
async function request(method, data) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(endpoint + method, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({data}), signal:controller.signal
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || body.error) {
      const error = new Error('Discovery unavailable');
      error.canRetry = body?.error?.details?.reason !== 'maintenance' &&
        ([502,503,504].includes(response.status) || ['UNAVAILABLE','DEADLINE_EXCEEDED'].includes(body?.error?.status));
      throw error;
    }
    return body.result;
  } finally {
    clearTimeout(timeout);
  }
}

export function cards(items) {
  const games = [];
  const seen = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    const id = item?.id;
    if (!validId(id) || /^__.*__$/.test(id) || seen.has(id) ||
        ('isPublished' in item && item.isPublished !== true) || item.isAvailable === false ||
        ('publishStatus' in item && item.publishStatus !== 'complete')) continue;
    const screenshot = Array.isArray(item.screenshotUrls) && item.screenshotUrls.find(url => typeof url === 'string' && url);
    const category = [item.category, item.categoryKey].find(value => typeof value === 'string' && value.trim());
    const {playCount, averageRating} = item.stats || {};
    games.push({
      id, title:typeof item.title === 'string' && item.title.trim() || 'Untitled game',
      category:category?.trim().replace(/\b3d\b/ig, '3D') || 'AI Games',
      stats:{playCount:Number.isSafeInteger(playCount) && playCount > 0 ? playCount : 0,
        averageRating:Number.isFinite(averageRating) ? averageRating : 0},
      imageUrl:item.iconUrl || screenshot || item.coverUrl, coverUrl:item.coverUrl || screenshot || item.iconUrl
    });
    seen.add(id);
  }
  return games;
}

export async function showcase() {
  const data = await request('getAiGameShowcase', {});
  return {featured:cards(data?.carousel), picks:cards(data?.editorsPicks)};
}

export async function page(sort, cursor) {
  const result = await request('listAiGames', {sort, categoryKey:'all', limit:20, cursor});
  if (result?.sort !== sort || !Array.isArray(result.items)) throw new Error('Invalid game page');
  const next = result.nextCursor;
  if (next && (next.sort !== sort || next.categoryKey !== 'all' || !validId(next.id) || !Array.isArray(next.values))) {
    throw new Error('Invalid game cursor');
  }
  return {games:cards(result.items), next:next || null};
}

// Cache each order separately. A failed page can be retried at the same cursor.
// Only the first page may fall back to the existing public Firestore listing.
export function feed(sort, fallback, load = page) {
  const games = new Map();
  const cursors = new Set();
  let next, pending;
  async function fetchNext() {
    let batch;
    try {
      batch = await load(sort, next);
    } catch (error) {
      if (next || !(error.canRetry || error.name === 'AbortError' || error instanceof TypeError)) throw error;
      const list = await fallback();
      if (sort === 'mostPlayed') list.sort((a,b) => (b.stats?.playCount || 0) - (a.stats?.playCount || 0));
      batch = {games:list, next:null};
    }
    if (batch.next && cursors.has(batch.next.id)) throw new Error('Repeated game cursor');
    for (const game of batch.games) if (!games.has(game.id)) games.set(game.id, game);
    next = batch.next;
    if (next) cursors.add(next.id);
  }
  return {
    get games() { return [...games.values()]; },
    get more() { return next !== null; },
    async read(count) {
      while (games.size < count && next !== null) {
        pending ??= fetchNext().finally(() => { pending = null; });
        await pending;
      }
    }
  };
}

// Curated and ranked cards may precede their page in Fresh. Reserve both
// collections before filling any automatic row, including the New fallback.
export function sections(fresh, {featured = [], picks = []} = {}, ranked = [], more = false) {
  const catalog = new Map(fresh.map(game => [game.id, game]));
  const used = new Set();
  function take(items, count) {
    const result = [];
    for (const item of items) {
      if (result.length >= count) break;
      if (used.has(item.id) || (!more && !catalog.has(item.id))) continue;
      used.add(item.id);
      result.push(catalog.get(item.id) || item);
    }
    return result;
  }
  const primary = take(featured, 6);
  const editors = take(picks, 10);
  const label = primary.length ? 'Featured' : 'New';
  const remaining = () => fresh.filter(game => !used.has(game.id));
  const slides = primary.length ? primary : take(fresh, Math.min(4, remaining().length - 1));
  const built = take(fresh, 3);
  const popular = take(ranked, 6);
  return {label, slides, editors, built, popular, rest:remaining()};
}

export function surprise(games, previous) {
  const pool = games.length > 1 ? games.filter(game => game.id !== previous) : games;
  return pool[Math.floor(Math.random() * pool.length)];
}
