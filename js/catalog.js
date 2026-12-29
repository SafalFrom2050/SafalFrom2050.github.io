// Shared rendering for the public catalog. Treat titles and URLs as data.
export const $ = id => document.getElementById(id);
export const label = value => String(value || 'Game').replace(/(^|[- ])\w/g, c => c.toUpperCase());
export const genre = game => label(Array.isArray(game.category) ? game.category[0] : game.category);
export const name = game => game.title || game.name || 'Untitled game';
export const icon = key => `<svg class="glyph" aria-hidden="true"><use href="/assets/icons.svg#${key}"/></svg>`;
export const classicUrl = id => `/game/${encodeURIComponent(id)}/`;

export function node(tag, cls, text) {
  const element = document.createElement(tag);
  element.className = cls;
  if (text != null) element.textContent = text;
  return element;
}

// Only empty slots get a skeleton. Existing cards stay usable during pagination.
export function loadingCards(list, count = 6) {
  if (list.inert && list.childElementCount === count) return;
  list.setAttribute('aria-busy', 'true');
  list.setAttribute('aria-hidden', 'true');
  list.inert = true;
  list.innerHTML = '<li><span></span></li>'.repeat(count);
}

export function cardsReady(list) {
  list.removeAttribute('aria-busy');
  list.removeAttribute('aria-hidden');
  list.inert = false;
}

// Only paint behind the frame. Never delay or intercept input from a game.
export function trackFrameLoad(frame) {
  frame.setAttribute('aria-busy','true');
  frame.addEventListener('load', () => frame.removeAttribute('aria-busy'), {once:true});
}

export function artwork(game, type = 'icon', width = 320) {
  if (game.slug) {
    const slug = encodeURIComponent(game.slug);
    return `https://img.gamepix.com/games/${slug}/${type}/${slug}.png?w=${width}`;
  }
  const raw = (type === 'cover' && game.coverUrl) || game.imageUrl || game.screenshotUrls?.[0];
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return '';
    if (url.hostname === 'img.gamepix.com') url.searchParams.set('w', width);
    return url.href;
  } catch { return ''; }
}

export function image(game, type = 'icon', width = 320, eager = false) {
  const img = node('img', type);
  img.alt = '';
  img.width = width;
  img.height = type === 'icon' ? width : Math.round(width * .615);
  if (!eager) img.loading = 'lazy';
  const src = artwork(game, type, width);
  img.classList.add(src ? 'pending-art' : 'missing');
  img.addEventListener('load', () => img.classList.remove('pending-art'), {once:true});
  img.src = src || '/assets/brand/full-mark.webp';
  return img;
}

document.addEventListener('error', event => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement)) return;
  img.classList.remove('pending-art');
  if (img.src.startsWith(location.origin + '/assets/')) return;
  img.classList.add('missing');
  img.src = '/assets/brand/full-mark.webp';
}, true);

// Pre-rendered cards also keep their shape while their lazy artwork arrives.
for (const img of document.querySelectorAll('.tile .icon, .rank .icon, .feature .cover')) {
  if (img.complete) continue;
  img.classList.add('pending-art');
  img.addEventListener('load', () => img.classList.remove('pending-art'), {once:true});
}

export function score(game) {
  const rating = Number(game.stats?.averageRating || game.rating);
  if (!(rating > 0 && rating <= 5)) return null;
  const badge = node('span', 'rating', rating.toFixed(1));
  badge.setAttribute('aria-label', `Rating ${rating.toFixed(1)} out of 5`);
  badge.insertAdjacentHTML('afterbegin', icon('star'));
  return badge;
}

function action(game, cls, onOpen) {
  const button = node(onOpen ? 'button' : 'a', cls);
  if (onOpen) button.addEventListener('click', () => onOpen(game));
  else button.href = classicUrl(game.id);
  return button;
}

export function card(game, onOpen, rank = 0) {
  const item = node('li', '');
  const button = action(game, rank ? 'rank' : 'tile', onOpen);
  const title = node('span', 'card-text');
  const meta = node('small', '', genre(game));
  const rating = score(game);
  if (rating) meta.append(rating);
  title.append(node('strong', '', name(game)), meta);
  if (rank) button.append(node('span', 'place', String(rank).padStart(2, '0')));
  button.append(image(game, 'icon', rank ? 128 : 400, Boolean(rank)), title);
  if (rank) {
    const play = node('span', 'quick');
    play.innerHTML = icon('play');
    button.append(play);
  }
  item.append(button);
  return item;
}

export function feature(game, onOpen, eager = true) {
  const button = action(game, 'feature', onOpen);
  button.setAttribute('aria-label', (onOpen ? 'Preview ' : 'Play ') + name(game));
  const title = node('span', 'feature-title');
  const facts = [genre(game)];
  const plays = game.stats?.playCount;
  if (plays) facts.push(plays.toLocaleString() + (plays === 1 ? ' play' : ' plays'));
  title.append(node('small', '', facts.join(' · ')), node('strong', '', name(game)));
  const play = node('span', 'play');
  play.innerHTML = icon('play');
  const art = image(game, 'cover', 1200, eager);
  if (eager) art.fetchPriority = 'high';
  button.append(art, title, play);
  const rating = score(game);
  if (rating) button.append(rating);
  return button;
}

export function carousel(games, onOpen) {
  if (!games.length) return;
  const dots = $('slides');
  let current = 0;
  function show(index) {
    current = (index + games.length) % games.length;
    // Keep the preloaded hero visible until the visitor changes slides.
    const hero = $('featured');
    if (onOpen || hero.querySelector('a.feature')?.getAttribute('href') !== classicUrl(games[current].id)) {
      hero.replaceChildren(feature(games[current], onOpen));
    }
    Array.from(dots.children).forEach((dot, i) => dot.setAttribute('aria-pressed', String(i === current)));
  }
  dots.replaceChildren(...games.map((game, index) => {
    const dot = node('button', 'dot');
    dot.setAttribute('aria-label', 'Feature ' + name(game));
    dot.addEventListener('click', () => show(index));
    return dot;
  }));
  dots.hidden = games.length < 2;
  show(0);
  let start, swiped;
  $('featured').onpointerdown = e => { start = e.clientX; swiped = false; };
  $('featured').onclick = e => { if (swiped && e.detail) e.preventDefault(); };
  $('featured').ondragstart = e => e.preventDefault();
  $('featured').onpointercancel = () => { start = null; };
  $('featured').onpointerup = e => {
    if (start != null && Math.abs(e.clientX - start) > 48) {
      swiped = true;
      show(current + (e.clientX < start ? 1 : -1));
    }
    start = null;
  };
}

export function stack(text, games, href, top = false) {
  const tile = node('a', top ? 'genre-tile top' : 'genre-tile');
  tile.href = href;
  const art = node('span', 'stack');
  const count = top ? 5 : 3;
  for (const game of games.slice(0, count)) art.append(image(game, 'icon', top ? 240 : 160));
  tile.append(node('strong', '', text), art);
  if (top) {
    const go = node('span', 'pill', 'See all');
    go.insertAdjacentHTML('beforeend', icon('arrow'));
    tile.append(go);
  }
  return tile;
}

export function brandedTitle(title) {
  const brand = document.querySelector('meta[property="og:site_name"]')?.content || 'Alt Games Portal';
  return String(title).includes(brand) ? title : title + ' | ' + brand;
}

export function share(button, title, url) {
  button.onclick = async () => {
    try {
      if (navigator.share) return await navigator.share({ title: brandedTitle(title), url });
      await navigator.clipboard.writeText(url);
      const notice = node('span', 'copied', 'Link copied');
      notice.setAttribute('role', 'status');
      button.after(notice);
      setTimeout(() => notice.remove(), 2200);
    } catch (e) {
      if (e.name !== 'AbortError') window.prompt('Copy the game link', url);
    }
  };
}

// Keep the action dark enough for white type, even for a very bright cover.
// Cross-origin artwork without CORS uses the neutral cobalt fallback.
export function harmonize(panel, source) {
  panel.style.removeProperty('--hue');
  panel.style.removeProperty('--lightness');
  panel.dataset.sample = source || '';
  if (!source) return;
  const sample = new Image();
  sample.crossOrigin = 'anonymous';
  sample.src = source;
  sample.decode().then(() => {
    if (!panel.isConnected || panel.dataset.sample !== source) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 28;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(sample, 0, 0, 28, 28);
    const bytes = ctx.getImageData(0, 0, 28, 28).data;
    const bins = Array(24).fill(0);
    for (let i = 0; i < bytes.length; i += 4) {
      const [r,g,b] = bytes.subarray(i, i + 3);
      const max = Math.max(r,g,b), d = max - Math.min(r,g,b);
      if (d < 32 || max < 55) continue;
      const h = max === r ? (g-b)/d : max === g ? 2+(b-r)/d : 4+(r-g)/d;
      bins[(Math.round(h*4) + 24) % 24] += d;
    }
    const highest = Math.max(...bins);
    if (highest < 1500) return;
    let h = bins.indexOf(highest) * 15;
    if (h >= 45 && h <= 135) h = 155;
    if (h > 0 && h < 45) h = 10;
    panel.style.setProperty('--hue', h);
    if (h >= 150 && h <= 180) panel.style.setProperty('--lightness', '28%');
    if (h === 195) panel.style.setProperty('--lightness', '32%');
  }).catch(() => {});
}
