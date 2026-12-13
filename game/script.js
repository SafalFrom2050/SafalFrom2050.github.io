// This file also hydrates older generated pages without a bulk rebuild.
(async () => {
  const { $, name, genre, card, share, harmonize, icon, score, image, node, artwork } = await import('/js/catalog.js');
  const { setupPlayerDisplay } = await import('/ai-games/player-display.mjs');
  const theme = document.createElement('link');
  theme.rel = 'stylesheet';
  theme.href = '/game/expressive.css';
  document.head.append(theme);
  document.documentElement.dataset.agp = 'arcade';
  document.body.removeAttribute('style');
  document.getElementById('appPromoModal')?.remove();

  const main = document.querySelector('main');
  main.className = 'wrap classic';
  main.innerHTML = `
    <header class="game-header">
      <a class="agp-brand" href="/" aria-label="Alt Games Portal home">
        <span class="badge-art"><img src="/assets/brand/brand-logo.png" alt="" width="44" height="44"></span>
        <span>Alt <b>Games</b></span>
      </a>
      <search class="nav-search"><form action="/library/">
        ${icon('search')}<input type="search" name="q" placeholder="Search games" aria-label="Search games">
      </form></search>
      <a href="/library/" class="text-link">Explore games ${icon('arrow')}</a>
    </header>
    <div class="play-layout">
      <section id="playbox" aria-label="Game player">
        <div class="controls">
          <button id="backGame" class="pill">Back</button>
          <button id="fullscreenBtn" class="pill" hidden>Full screen</button>
        </div>
        <div id="host"><span role="status">Opening game…</span></div>
      </section>
      <section id="gameInfo" hidden>
        <div class="game-identity">
          <div><small id="category"></small><h1 id="title"></h1></div>
          <button id="share" class="circle" aria-label="Share game">${icon('share')}</button>
        </div>
        <div id="facts" class="facts"></div>
        <p id="description"></p>
        <a class="pill primary" id="playFocus" href="#gameFrame">${icon('play')}Play game</a>
      </section>
    </div>
    <aside data-agp="studio" data-app-promo class="app-callout" hidden aria-label="Android app invitation"></aside>
    <section class="shelf" id="related" hidden>
      <div class="bar"><h2>More games</h2><a class="text-link" href="/library/">See all ${icon('arrow')}</a></div>
      <ul class="games" role="list"></ul>
    </section>`;
  for (const src of ['/js/footer.js', '/js/app-promo.js']) {
    const script = document.createElement('script');
    script.src = src;
    document.body.append(script);
  }
  $('backGame').onclick = () => {
    if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) history.back();
    else location.assign('/library/');
  };
  const id = location.pathname.match(/^\/game\/([\w-]+)\/?$/)?.[1] || new URLSearchParams(location.search).get('id');
  let game;
  try {
    if (!id || !/^[\w-]+$/.test(id)) throw new Error();
    const baked = $('prerendered-data')?.textContent;
    game = baked ? JSON.parse(baked) : await firestoreService.fetchGameById(id);
    const url = new URL(game.url);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
    const frame = node('iframe', '');
    frame.src = url.href;
    frame.title = name(game);
    frame.id = 'gameFrame';
    frame.allowFullscreen = true;
    frame.allow = 'fullscreen; autoplay; gamepad';
    $('host').replaceChildren(frame);
    $('playFocus').onclick = event => {
      event.preventDefault();
      frame.focus({preventScroll:true});
      frame.scrollIntoView({block:'center'});
    };
  } catch {
    const retry = node('button', 'pill', 'Try again');
    retry.onclick = () => location.reload();
    $('host').replaceChildren(node('h1', '', 'Game unavailable'), retry);
    return;
  }

  $('fullscreenBtn').hidden = false;
  const display = setupPlayerDisplay({
    player:$('playbox'), toggle:$('fullscreenBtn'), close:$('backGame'),
    background:[document.querySelector('.game-header'), $('gameInfo'), $('related')]
  });
  window.addEventListener('pagehide', () => void display.exit());
  $('gameInfo').hidden = false;
  $('title').textContent = name(game);
  $('category').textContent = genre(game);
  $('description').textContent = game.description || 'Play ' + name(game) + ' in your browser.';
  document.title = name(game) + ' | Alt Games Portal';
  const art = image(game, 'icon', 160, true);
  $('gameInfo').querySelector('.game-identity').prepend(art);
  harmonize($('gameInfo'), artwork(game, 'icon',160));
  share($('share'),name(game),'https://gamesp.xyz/gameView?id=' + encodeURIComponent(id));
  function facts(data) {
    const {playCount, favoriteCount} = data.stats || {};
    const values = [score(data)];
    if (playCount) values.push(node('span','',playCount.toLocaleString() + ' plays'));
    if (favoriteCount) values.push(node('span','',favoriteCount + (favoriteCount === 1 ? ' favorite' : ' favorites')));
    if (data.isPortrait != null) values.push(node('span','',data.isPortrait ? 'Portrait' : 'Landscape'));
    $('facts').replaceChildren(...values.filter(Boolean));
    $('host').classList.toggle('portrait', Boolean(data.isPortrait));
  }
  facts(game);
  if (typeof firestoreService === 'undefined' || !window.firebase) return;
  if ($('prerendered-data')) {
    firestoreService.fetchGameById(id).then(fresh => { if (fresh) facts(fresh); });
  }
  const categories = Array.isArray(game.category) ? game.category : [game.category].filter(Boolean);
  const related = await firestoreService.fetchSimilarGames(id,game.searchKeys || [],6,categories);
  if (related.length) {
    const section = $('related');
    section.hidden = false;
    section.querySelector('h2').textContent = 'More ' + genre(game).toLowerCase() + ' games';
    section.querySelector('a').href = '/library/?cat=' + encodeURIComponent(genre(game).toLowerCase());
    section.querySelector('ul').replaceChildren(...related.map(g => card(g)));
  }
})();
