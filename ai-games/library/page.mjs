import { $, card, label, node, loadingCards, cardsReady } from '../../js/catalog.js';
import { feed, page, sections, showcase, surprise } from './feed.mjs';
import { spotlight } from './spotlight.mjs';

const titles = {fresh:'More Fresh Games', popular:'Most Played', latest:'New releases', rating:'Top rated'};
const size = 20;

export function createLibrary({preview, navigate, genres, fallback}) {
  const fresh = feed('fresh', fallback);
  const played = feed('mostPlayed', fallback);
  const unavailable = new Set();
  const grid = $('grid');
  const status = $('shelfStatus');
  const more = $('loadMoreBtn');
  const random = $('surprise');
  const modal = $('appModal');
  const warmup = $('warmup');
  let current, previous, curated, ranked, started, deferred;
  const open = game => {
    previous = game.id;
    preview(game);
  };
  const highlight = spotlight(open);
  const available = game => !unavailable.has(game.id);

  // Optional requests never hold up Fresh. Ignore a late response on a filtered
  // page, and keep the launch button in place until an open preview closes.
  function refresh() {
    if (!current?.ready) return;
    if (modal.open) deferred = true;
    else paint(current);
  }
  modal.addEventListener('close', () => {
    if (!modal.open && deferred) {
      deferred = false;
      refresh();
    }
  });
  function loadHighlights() {
    if (started) return;
    started = true;
    showcase().then(result => {
      curated = result;
      if (current.home) refresh();
    }, () => {});
    page('relevant').then(result => result.games, () => []).then(games => {
      ranked = games;
      if (current.home) refresh();
    });
  }

  function fill(list, items) {
    cardsReady(list);
    if (list.children.length === items.length && items.every((game,i) => list.children[i].dataset.id === game.id)) return;
    const old = new Map([...list.children].map(li => [li.dataset.id,li]));
    const rows = items.map(game => {
      const row = old.get(game.id) || card(game, open);
      row.dataset.id = game.id;
      return row;
    });
    for (const [i,row] of rows.entries()) {
      if (row !== list.children[i]) list.insertBefore(row, list.children[i] || null);
    }
    while (list.childElementCount > rows.length) list.lastElementChild.remove();
  }

  function finishLoading() {
    warmup.hidden = true;
    $('genres').removeAttribute('aria-busy');
    more.removeAttribute('aria-busy');
    $('resultsInfo').textContent = '';
  }

  function paint(state) {
    const {source, cat, q, sort, home, depth} = state;
    const focus = document.activeElement;
    const anchor = focus.closest('li[data-id]');
    const jumping = warmup.contains(focus) && focus.matches(':focus-visible');
    const top = anchor?.getBoundingClientRect().top;
    const catalog = source.games.filter(available);
    const matches = catalog.filter(game => (cat === 'all' || game.category?.toLowerCase() === cat) &&
      (game.title + ' ' + game.category).toLowerCase().includes(q.toLowerCase()));
    if (sort === 'rating') matches.sort((a,b) => (b.stats?.averageRating || 0) - (a.stats?.averageRating || 0));
    const visible = matches.slice(0,depth);
    const hasMore = source.more || matches.length > depth;
    const groups = home && visible.length ? sections(visible, {
      featured:curated?.featured.filter(available), picks:curated?.picks.filter(available)
    }, ranked?.filter(available), hasMore) : null;
    const games = groups?.rest || visible;
    finishLoading();
    highlight(groups);
    for (const [id,items] of [['justBuilt',groups?.built], ['popularNow',groups?.popular]]) {
      if (id === 'popularNow' && groups && !ranked && (hasMore || games.length)) continue;
      $(id).parentElement.hidden = !items?.length;
      fill($(id), items || []);
    }
    const pool = new Map(matches.map(game => [game.id,game]));
    if (groups) {
      for (const game of [...groups.slides, ...groups.editors, ...groups.popular]) pool.set(game.id,game);
    }
    const choices = [...pool.values()];
    random.disabled = !choices.length;
    random.onclick = () => { if (choices.length) open(surprise(choices, previous)); };
    $('catalog').hidden = !home;
    genres(home ? choices : catalog, cat);
    $('results').hidden = !games.length && !hasMore && choices.length > 0;
    $('resultsInfo').textContent = games.length ? games.length + ' shown' : '';
    status.replaceChildren();
    if (!choices.length && !hasMore) {
      if (cat === 'all' && !q) status.textContent = 'No games available yet.';
      else {
        const clear = node('button','pill','Show all games');
        clear.onclick = () => navigate({q:null,cat:null,sort:null});
        status.append(node('p','','No matching games. Try another title or genre.'), clear);
      }
    }
    fill(grid, games);
    more.hidden = !hasMore;
    more.disabled = false;
    more.textContent = 'Load more games';
    if (jumping) {
      // Repeated presses of Space must not accidentally open the new game.
      ($('spotlight').hidden ? $('gameSearch') : $('spotlight')).focus({preventScroll:true});
    } else if (anchor) {
      const target = document.querySelector('li[data-id="' + anchor.dataset.id + '"] .tile');
      if (target) {
        target.focus({preventScroll:true});
        window.scrollBy(0, target.parentElement.getBoundingClientRect().top - top);
      }
    }
  }

  async function load(state, append = false) {
    const {source, q, cat, sort} = state;
    const depth = state.depth + (append ? size : 0);
    const before = grid.childElementCount;
    state.ready = false;
    more.disabled = true;
    if (append) {
      more.textContent = 'Loading…';
      more.setAttribute('aria-busy','true');
    }
    grid.setAttribute('aria-busy','true');
    try {
      // Search and rating are catalog-wide. Ordinary browsing only requests
      // the next public page when the visitor asks for more.
      await source.read(q || cat !== 'all' || sort === 'rating' ? Infinity : depth);
    } catch {
      if (current !== state) return;
      finishLoading();
      cardsReady(grid);
      if (append) {
        state.ready = true;
        more.disabled = false;
        more.textContent = 'Try again';
        status.textContent = 'The next games couldn’t load.';
      } else {
        for (const list of [grid,$('justBuilt'),$('popularNow')]) {
          fill(list, []);
          if (list !== grid) list.parentElement.hidden = true;
        }
        const retry = node('button','pill','Try again');
        retry.onclick = () => render(state);
        status.replaceChildren(node('p','','Games couldn’t load. Check your connection.'), retry);
      }
      return;
    }
    if (current !== state) return;
    state.depth = depth;
    state.ready = true;
    paint(state);
    if (append) {
      history.replaceState({...history.state,depth},'');
      grid.children[before]?.firstElementChild.focus();
    }
  }

  function render({cat, q, sort}) {
    if (sort === 'mostPlayed') sort = 'popular';
    if (!Object.hasOwn(titles, sort)) sort = 'fresh';
    const home = sort === 'fresh' && !q && cat === 'all';
    const source = sort === 'popular' ? played : fresh;
    current = {cat,q,sort,home,source,depth:history.state?.depth || size};
    $('sort').value = sort;
    $('shelfTitle').textContent = q ? 'Results for “' + q + '”' : cat !== 'all' ? label(cat) : titles[sort];
    $('catalog').hidden = true;
    $('results').hidden = false;
    $('resultsInfo').textContent = 'Loading…';
    warmup.hidden = !home;
    if (!$('genres').children.length) $('genres').setAttribute('aria-busy','true');
    for (const list of [$('justBuilt'),$('popularNow')]) {
      list.parentElement.hidden = !home;
      if (home) loadingCards(list, list.id === 'justBuilt' ? 3 : 6);
      else if (list.inert) fill(list, []);
    }
    highlight(null);
    status.replaceChildren();
    random.disabled = true;
    more.hidden = true;
    loadingCards(grid);
    if (home) loadHighlights();
    load(current);
  }
  more.onclick = () => load(current, true);
  return {
    render,
    withdraw(id) {
      unavailable.add(id);
      refresh();
    }
  };
}
