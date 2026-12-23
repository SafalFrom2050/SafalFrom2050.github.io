import { $, label, name, card, carousel, stack, node, classicUrl, icon } from './catalog.js';
import { picks } from './picks.js';
import { openPreview } from './preview.js';
import { sharePath } from '../ai-games/share-link.mjs';
import { shareIds } from '../ai-games/share-ids.mjs';

const page = document.body.dataset.page;
const home = page === 'classic';
const studio = page === 'ai';
const search = $('gameSearch');
const grid = $('grid');
const more = $('loadMoreBtn');
const status = $('shelfStatus');
const titles = ['all','arcade','puzzle','kids','adventure','action','racing','sports','casual','brain'];
// Keep filters and dialog history local while exposing a copyable player address.
const libraryUrl = () => new URL(history.state?.libraryPreview || location.href);
const preview = studio ? game => {
  clearTimeout(filterTimer);
  const url = libraryUrl();
  if (url.searchParams.get('game') !== game.id) {
    url.searchParams.set('game', game.id);
    history.pushState({preview:true}, '', url);
  }
  if (shareIds.has(game.id) && !history.state?.libraryPreview) {
    history.replaceState({...history.state, libraryPreview:url.href}, '', sharePath(game.id));
  }
  openPreview(game, database());
} : null;
const options = () => libraryUrl().searchParams;
const random = games => games[Math.floor(Math.random() * games.length)];
let categoryMap = {};
let genrePaths = {};
let aiGames = [];
let version = 0;
let ready;
let queue = [];
let nextPage;
let filterTimer;

function sdk(service) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://www.gstatic.com/firebasejs/10.8.1/firebase-${service}-compat.js`;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

async function connect() {
  await sdk('app');
  await Promise.all([sdk('firestore'), studio && sdk('app-check').catch(() => {})]);
  if (!firebase.apps?.length) firebase.initializeApp({
    apiKey: 'AIzaSyCa21G1mEhrJKmoPLRZ8hbJikyI4lGdY5Y',
    projectId: 'dif-instantgames',
    appId: '1:555879374010:web:405a0d17f2b1b20e85b683'
  });
  if (studio && firebase.appCheck) {
    firebase.appCheck().activate(
      new firebase.appCheck.ReCaptchaEnterpriseProvider('6LerGoMsAAAAAHNLdx75KLqssqSTGG4RJRIB0BUs'), true
    );
  }
  return firebase.firestore();
}

function timed(task) {
  let timer;
  return Promise.race([task, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out')), 12000);
  })]).finally(() => clearTimeout(timer));
}

function database() {
  return ready ??= timed(connect()).catch(error => { ready = null; throw error; });
}

async function listedAI(limit) {
  const db = await database();
  const result = await timed(db.collection('ai_games')
    .where('isPublished','==',true).where('publishStatus','==','complete')
    .orderBy('createdAt','desc').limit(limit).get());
  const games = [];
  result.forEach(doc => {
    const data = doc.data();
    if (data.isPublished === true && data.publishStatus === 'complete') {
      games.push({id:doc.id, title:data.title, category:data.category, stats:data.stats,
        imageUrl:data.screenshotUrls?.[0], isPortrait:data.isPortrait});
    }
  });
  return games;
}

function navigate(changes) {
  clearTimeout(filterTimer);
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  url.searchParams.delete('game');
  url.hash = '';
  if (url.href !== location.href) history.pushState({}, '', url);
  render();
}

// Swipe on touch screens and expose overflow to mouse users as well.
function genreRail(list) {
  const rail = node('div', 'chip-row');
  list.before(rail);
  function control(direction) {
    const button = node('button', 'circle');
    button.setAttribute('aria-label', direction > 0 ? 'More genres' : 'Previous genres');
    button.setAttribute('aria-controls', list.id);
    button.innerHTML = icon('arrow');
    button.onclick = () => list.scrollBy({left: direction * list.clientWidth * .8});
    return button;
  }
  const back = control(-1), next = control(1);
  rail.append(back, list, next);
  const update = () => {
    const start = list.scrollLeft < 2;
    const end = list.scrollLeft + list.clientWidth >= list.scrollWidth - 2;
    const focused = document.activeElement;
    back.hidden = start;
    next.hidden = end;
    list.toggleAttribute('data-start', start && !end);
    list.toggleAttribute('data-end', !start && end);
    list.toggleAttribute('data-middle', !start && !end);
    if (focused === back && start) next.focus({preventScroll:true});
    if (focused === next && end) back.focus({preventScroll:true});
  };
  list.addEventListener('scroll', update, {passive:true});
  new ResizeObserver(update).observe(rail);
  document.fonts.ready.then(update);
  return update;
}
const updateRail = genreRail($('genres'));

function chips(active) {
  const list = $('genres');
  const cats = studio ? ['all', ...new Set(aiGames.map(g => g.category?.toLowerCase()).filter(Boolean))] : [...titles];
  if (active && !cats.includes(active)) cats.push(active);
  if (list.dataset.cats !== cats.join('|')) {
    list.dataset.cats = cats.join('|');
    list.replaceChildren(...cats.map((cat, i) => {
      const btn = node('button', 'chip', label(cat));
      const emblem = node('span', 'emblem shape-' + (i % 6));
      btn.prepend(emblem);
      btn.dataset.cat = cat;
      btn.addEventListener('click', () => navigate({cat: cat === 'all' && (home || studio) ? null : cat, q:null, sort:studio ? options().get('sort') : null}));
      return btn;
    }));
  }
  updateRail();
  for (const chip of list.children) {
    chip.setAttribute('aria-pressed', String(chip.dataset.cat === active));
    if (chip.dataset.cat === active && (chip.offsetLeft + chip.offsetWidth > list.clientWidth || list.scrollLeft)) {
      list.scrollLeft = Math.max(0, chip.offsetLeft - list.clientWidth / 3);
    }
  }
}

function categories() {
  const term = $('categorySearch')?.value.toLowerCase().trim();
  const tiles = home ? $('homeGenres') : $('tiles');
  const all = Object.keys(categoryMap);
  const list = [...new Set([...titles.slice(1).filter(cat => all.includes(cat)), ...all.sort()])]
    .filter(cat => !term || cat.includes(term));
  const count = home ? 4 : term || $('allCategoriesBtn').getAttribute('aria-expanded') === 'true' ? list.length : 12;
  const children = list.slice(0, count).map(cat =>
    stack(label(cat), categoryMap[cat], (!studio && genrePaths[cat]) || (studio ? '/ai-games' : '') + '/library/?cat=' + encodeURIComponent(cat)));
  if (!home) {
    if (!term && !studio) children.unshift(stack('Top Classics', [picks[6],picks[9],picks[0],picks[1],picks[11]], '/library/?sort=top', true));
    $('allCategoriesBtn').hidden = Boolean(term) || list.length <= 12;
  }
  if (!children.length) children.push(node('p', '', 'No matching categories.'));
  tiles.replaceChildren(...children);
}

async function getCategories() {
  const [rows, paths] = await Promise.all(['/js/categories.json', '/js/genre-paths.json'].map(path =>
    fetch(path).then(r => r.json()).catch(() => ({}))));
  genrePaths = paths;
  for (const [key, slugs] of Object.entries(rows)) categoryMap[key] = slugs.map(slug => ({slug}));
  categories();
  if (home) $('browse').querySelector('a.text-link').href = genrePaths[options().get('cat')] || '/library/';
  if (!home) {
    try {
      const db = await database();
      const snapshot = await timed(db.collection('categories').limit(500).get());
      snapshot.forEach(doc => {
        const cat = doc.id.toLowerCase();
        if (cat !== 'all' && !Object.hasOwn(categoryMap, cat)) categoryMap[cat] = [];
      });
    } catch { /* Locally indexed categories are still navigable. */ }
  }
  categories();
}

function failure(target, retry) {
  const button = node('button', 'pill', 'Try again');
  button.addEventListener('click', retry);
  target.replaceChildren(node('p', '', 'Games couldn’t load. Check your connection.'), button);
}

function showBatch(append = false) {
  const batch = queue.splice(0, home ? 12 : 24).map(game => card(game, preview));
  if (!append) grid.replaceChildren();
  grid.append(...batch);
  grid.removeAttribute('aria-busy');
  status.replaceChildren();
  if (!grid.childElementCount) {
    const clear = node('button', 'pill', 'Show all games');
    clear.onclick = () => navigate({q:null,cat:'all',sort:null});
    status.append(node('p', '', 'No matching games. Try another title or genre.'), clear);
  }
  if (more) {
    more.disabled = false;
    more.hidden = !queue.length && !nextPage;
    more.textContent = 'Load more games';
    $('resultsInfo').textContent = grid.childElementCount ? `${grid.childElementCount} shown` : '';
  }
  if (append) batch[0]?.firstElementChild.focus();
}

function ranking(games) {
  $('ranked').replaceChildren(...games.slice(0,5).map((game, i) => card(game, preview, i + 1)));
}

function wireSurprise(games) {
  $('surprise').disabled = !games.length;
  $('surprise').onclick = () => {
    const choice = random(games);
    if (studio) preview(choice);
    else location.assign(classicUrl(choice.id));
  };
}

async function classics(cat, q, top, revision) {
  const db = await database();
  let query = db.collection('games');
  if (q) query = query.where('searchKeys','array-contains',q.toLowerCase());
  else if (top) query = query.orderBy('quality_score','desc');
  else if (cat !== 'all') query = query.where('category','array-contains',cat);
  else query = query.orderBy(firebase.firestore.FieldPath.documentId());
  const limit = home ? 12 : 24;
  async function fetchBatch(cursor) {
    const snapshot = await timed((cursor ? query.startAfter(cursor) : query).limit(limit).get());
    if (revision !== version) return;
    const items = snapshot.docs.map(doc => ({...doc.data(), id:doc.id}));
    queue = items;
    if (!cursor && q) {
      // Search keys are tokenized. Also recognize exact multi-word featured titles.
      const matches = picks.filter(g => name(g).toLowerCase().includes(q.toLowerCase()) && !items.some(x => x.id === g.id));
      queue = [...matches, ...items];
    }
    nextPage = snapshot.size === limit ? () => fetchBatch(snapshot.docs.at(-1)) : null;
    if (!cursor && queue.length) wireSurprise([...queue]);
    showBatch(Boolean(cursor));
  }
  await fetchBatch(null);
}

function queryKey() {
  const params = options();
  params.delete('game');
  return params.toString();
}
let rendered;
async function render() {
  rendered = queryKey();
  const revision = ++version;
  const params = options();
  const cat = params.get('cat')?.toLowerCase() || 'all';
  const q = params.get('q')?.trim() || '';
  const sort = params.get('sort');
  chips(cat);
  if (!home) {
    search.value = q;
    $('catalog').hidden = Boolean(q || params.has('cat') || (!studio && sort));
    $('resultsInfo').textContent = '';
    more.hidden = true;
  } else {
    $('browse').querySelector('a.text-link').href = genrePaths[cat] || '/library/';
  }
  nextPage = null;
  status.replaceChildren();
  const title = $('shelfTitle');
  title.textContent = q ? `Results for “${q}”` : cat !== 'all' ? label(cat) :
    home ? 'Pick up & play' : sort === 'top' ? 'Top Classics' : 'All games';

  if (home && cat === 'all') {
    wireSurprise(picks);
    queue = picks.slice(11);
    showBatch();
    return;
  }
  const keepInitial = !studio && !home && !q && cat === 'all' && !sort && grid.querySelector('.tile') && revision === 1;
  grid.setAttribute('aria-busy', 'true');
  if (!keepInitial) grid.replaceChildren(...Array.from({length:6}, () => node('li','skeleton')));
  $('surprise').disabled = true;
  try {
    if (studio) {
      if (!aiGames.length) aiGames = await listedAI(100);
      if (revision !== version) return;
      chips(cat);
      const order = ['latest','rating'].includes(sort) ? sort : 'popular';
      $('sort').value = order;
      const games = aiGames.filter(g => (cat === 'all' || g.category?.toLowerCase() === cat) &&
        [name(g), g.category].join(' ').toLowerCase().includes(q.toLowerCase()));
      const popular = (a,b) => (b.stats?.playCount || 0) - (a.stats?.playCount || 0);
      if (order === 'popular') games.sort(popular);
      if (order === 'rating') games.sort((a,b) => (b.stats?.averageRating || 0) - (a.stats?.averageRating || 0));
      const discovery = !q && cat === 'all' && games.length > 6;
      $('spotlight').hidden = !discovery;
      if (discovery) {
        const highlights = games.filter(g => g.imageUrl).slice(0,6);
        carousel(highlights, preview);
        ranking([...games].sort(popular).filter(g => g !== highlights[0]));
        title.textContent = {popular:'Popular games', latest:'New releases', rating:'Top rated'}[order];
        if (!Object.keys(categoryMap).length) {
          for (const cat of new Set(aiGames.map(g => g.category?.toLowerCase()).filter(Boolean))) {
            const group = aiGames.filter(g => g.imageUrl && g.category?.toLowerCase() === cat);
            if (group.length >= 3) categoryMap[cat] = group;
          }
        }
        categories();
      }
      wireSurprise(games);
      queue = games.slice();
      showBatch();
    } else {
      await classics(cat, q, sort === 'top', revision);
    }
  } catch {
    if (revision !== version) return;
    grid.removeAttribute('aria-busy');
    if (!keepInitial) grid.replaceChildren();
    failure(status, render);
  }
}

if (home) {
  carousel(picks.slice(0,6));
  ranking(picks.slice(6,11));
  const row = $('aiGamesRow');
  async function loadAI() {
    row.replaceChildren(...Array.from({length:6}, () => node('li','skeleton')));
    try {
      const games = await listedAI(6);
      row.replaceChildren(...games.map(game => {
        const item = card(game);
        item.firstChild.href = sharePath(game.id);
        return item;
      }));
    } catch {
      const message = node('li', 'notice');
      row.replaceChildren(message);
      failure(message, loadAI);
    }
  }
  new IntersectionObserver(([entry], observer) => {
    if (entry.isIntersecting) { observer.disconnect(); loadAI(); }
  }, {rootMargin:'480px'}).observe(row.parentElement);
} else {
  more.addEventListener('click', async () => {
    if (queue.length) return showBatch(true);
    more.disabled = true;
    more.textContent = 'Loading…';
    const revision = version;
    try { await nextPage?.(); } catch {
      if (revision !== version) return;
      more.disabled = false;
      more.textContent = 'Try again';
      status.textContent = 'The next games couldn’t load.';
    }
  });
  const find = () => navigate({q:search.value.trim(), cat:null, sort:null});
  search.form.addEventListener('submit', event => { event.preventDefault(); find(); });
  search.addEventListener('input', () => {
    clearTimeout(filterTimer);
    filterTimer = setTimeout(find, 350);
  });
  $('categorySearch').addEventListener('input', categories);
  $('allCategoriesBtn').addEventListener('click', event => {
    const expand = event.target.getAttribute('aria-expanded') !== 'true';
    event.target.setAttribute('aria-expanded', String(expand));
    event.target.textContent = expand ? 'Fewer categories' : 'All categories';
    categories();
  });
  if (studio) {
    $('sort').onchange = event => navigate({sort:event.target.value});
    $('appModal').addEventListener('close', () => {
      const url = libraryUrl();
      if (!url.searchParams.has('game')) return;
      if (history.state?.preview) history.back();
      else {
        url.searchParams.delete('game');
        history.replaceState(null, '', url);
      }
    });
    const id = options().get('game');
    if (id) preview({id});
  }
}
if (!studio) getCategories();
window.addEventListener('popstate', () => {
  clearTimeout(filterTimer);
  const id = options().get('game');
  if (studio && id) return preview({id});
  if ($('appModal')?.open) $('appModal').close();
  if (rendered !== queryKey()) render();
});
render();
