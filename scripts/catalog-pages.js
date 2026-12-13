const { ORIGIN, read, write, escape, json, snippet, insert, fill, breadcrumbs } = require('./site');
const { variants, tips } = require('./game-notes.json');
const { picks } = require('../js/picks.js');
const template = read('scripts/game-page-template.html');
const library = read('library/index.html');
const header = `<header class="game-header wrap">
    <a class="agp-brand" href="/" aria-label="Alt Games Portal home">
      <span class="badge-art"><img src="/assets/brand/brand-logo.png" alt="" width="44" height="44"></span>
      <span>Alt <b>Games</b></span>
    </a>
    <search class="nav-search"><form action="/library/">
      <label for="gameSearch" class="sr">Search games</label>
      <svg class="glyph" aria-hidden="true"><use href="/assets/icons.svg#search"/></svg>
      <input type="search" name="q" id="gameSearch" placeholder="Search games">
    </form></search>
    <a href="/library/" class="text-link">Explore games <svg class="glyph" aria-hidden="true"><use href="/assets/icons.svg#arrow"/></svg></a>
  </header>`;
const footer = library.match(/<footer\b[^]*?<\/footer>/)[0];
const directory = '/library/genres/';
const gamePath = game => '/game/' + game.id + '/';
const genreLabel = slug => ({io:'.io', rpg:'RPG', mmorpg:'MMORPG', 'match-3':'Match 3', 'two-player':'Two-player'})[slug]
    || slug.replaceAll('-', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
const genreTitle = slug => slug === 'games-for-girls' ? 'Games for Girls' : genreLabel(slug) + ' Games';
const pagePath = (slug, page) => directory + slug + '/' + (page > 1 ? 'page/' + page + '/' : '');
// Keep very small collections together on the directory instead of publishing one-game lists.
const genrePath = (slug, group) => group.length < 6 ? directory + '#' + slug : pagePath(slug, 1);

function icon(game, width) {
    const image = new URL(game.imageUrl || ORIGIN + '/assets/brand/full-mark.webp');
    if (image.protocol !== 'https:') throw new Error('Invalid image for ' + game.id);
    if (image.hostname === 'img.gamepix.com') image.searchParams.set('w', width);
    return image.href;
}

function card(game, {rank = 0, eager = false} = {}) {
    const width = rank ? 128 : 400;
    const number = rank ? `<span class="place">${String(rank).padStart(2,'0')}</span>` : '';
    const play = rank ? '<span class="quick"><svg class="glyph" aria-hidden="true"><use href="/assets/icons.svg#play"/></svg></span>' : '';
    return `<li><a class="${rank ? 'rank' : 'tile'}" href="${gamePath(game)}">${number}<img class="icon" alt="" width="${width}" height="${width}"${eager ? '' : ' loading="lazy"'} src="${escape(icon(game, width))}"><span class="card-text"><strong>${escape(game.label)}</strong><small>${escape(genreLabel(game.slug))}</small></span>${play}</a></li>`;
}

function facts(game) {
    const { averageRating, ratingCount, favoriteCount, playCount } = game.stats || {};
    const parts = [];
    if (game.isPortrait != null) parts.push(game.isPortrait ? 'Portrait' : 'Landscape');
    if (averageRating > 0 && averageRating <= 5 && ratingCount > 0) parts.push(averageRating.toFixed(1) + ' / 5');
    if (playCount > 0) parts.push(playCount.toLocaleString('en-US') + (playCount === 1 ? ' play' : ' plays'));
    if (favoriteCount > 0) parts.push(favoriteCount + (favoriteCount === 1 ? ' favorite' : ' favorites'));
    return parts.map(part => `<span>${escape(part)}</span>`).join('');
}

function buildGame(game, group, index) {
    const href = gamePath(game);
    const category = genreLabel(game.slug);
    const categoryPath = genrePath(game.slug, group);
    const trail = breadcrumbs([['Library','/library/'],[category,categoryPath],[game.label,href]]);
    const url = ORIGIN + href;
    const image = icon(game, 512);
    const description = game.description || `Play ${game.name} in your browser.${game.isPortrait == null ? '' : ' This ' + category.toLowerCase() + ' game uses a ' + (game.isPortrait ? 'portrait' : 'landscape') + ' layout.'}`;
    const schema = {
        '@context': 'https://schema.org',
        '@graph': [{
            '@type':'VideoGame', name:game.name, description, url, image,
            genre: category, gamePlatform:'Web browser', isAccessibleForFree:true
        }, trail.schema]
    };
    // A stable, circular neighborhood gives every game inbound links, including the ends of long lists.
    const related = [];
    for (let i = 1; i <= Math.min(6, group.length - 1); i++) {
        const offset = (i % 2 ? 1 : -1) * Math.ceil(i / 2);
        related.push(card(group[(index + offset + group.length) % group.length]));
    }
    const tip = tips[game.id];
    const title = game.sameName ? `${game.label} – ${category} | Alt Games Portal` : `Play ${game.name} Online | Alt Games Portal`;
    const html = fill(template, {
        TITLE:escape(title), SNIPPET:escape(snippet(description)), CANONICAL:url,
        IMAGE:escape(image), SCHEMA:json(schema), HEADER:header, FOOTER:footer, CRUMBS:trail.html,
        PLAYER:escape(game.url), ICON:escape(icon(game, 160)), NAME:escape(game.label),
        GENRE:escape(category), GENRE_URL:categoryPath, FACTS:facts(game),
        ORIENTATION:game.isPortrait ? 'portrait' : 'landscape', DESCRIPTION:escape(description),
        TIP:tip ? `<h2 class="game-tip">Playing tip</h2><p>${escape(tip)}</p>` : '',
        RELATED_HEADING:escape('More ' + genreTitle(game.slug).toLowerCase()), RELATED:related.join('\n')
    });
    write(href.slice(1) + 'index.html', related.length ? html : html.replace(/<section class="shelf" id="related">[^]*?<\/section>/, ''));
}

const introductions = {
    arcade:'Chase a high score in a short run. Start with a rhythm you can repeat, then take more risks once you know how the pace changes.',
    puzzle:'Choose a puzzle by the kind of move you like making. Try a sliding puzzle to plan several steps ahead, or a color match for quick decisions.',
    kids:'Find simple matching, coloring and memory games. Pick a familiar theme and try a round together to learn the controls.',
    adventure:'Explore unfamiliar places and solve puzzles along the way. Look for a platform adventure for precise jumps or an escape game for hidden clues.',
    racing:'Race the clock, thread through traffic or try a stunt course. Look for a landscape game if you want a wider view of the track.',
    sports:'Try a penalty shootout for one-on-one timing, a basketball game for quick passes or a longer tournament to play through a season.',
    'two-player':'Pick a game for two. Check the controls on the start screen to see whether you will share a keyboard, take turns or play online.',
    brain:'Switch between number puzzles, memory tests and logic games. Try explaining the rule behind a move before you make it.',
    '2048':'Merge equal tiles to build larger numbers. Keep your highest tile in one corner and line up the next few values beside it.'
};

function collectionPage(href, title, description, trail, content) {
    const url = ORIGIN + href;
    const schema = {'@context':'https://schema.org','@graph':[
        {'@type':'CollectionPage', name:title, url, description, isPartOf:{'@id':ORIGIN + '/#website'}}, trail.schema
    ]};
    write(href.slice(1) + 'index.html', `<!DOCTYPE html>
<html lang="en" data-agp="arcade">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${escape(title)} | Alt Games Portal</title>
  <meta name="description" content="${escape(description)}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${ORIGIN}/images/social-preview-2026.png">
  <script type="application/ld+json">${json(schema)}</script>
  <link rel="icon" href="/images/favicon-rounded.png">
  <link rel="preload" as="font" href="/fonts/google-sans-flex/latin.woff2" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/portal.css">
  <link rel="stylesheet" href="/game/expressive.css">
  <script defer src="/js/analytics.js"></script>
  <script defer src="/cookiePopUp.js"></script>
  <script type="module" src="/js/catalog.js"></script>
</head>
<body>
  <a class="skip" href="#content">Skip to games</a>
  ${header}
  <main class="wrap catalog-list">
    ${trail.html}
    <h1 id="content" tabindex="-1">${escape(title)}</h1>
    ${content}
  </main>
  ${footer}
</body>
</html>`);
}

function buildGenres(groups) {
    const pages = [directory];
    const links = [], small = [], routes = {};
    const root = [['Library','/library/'],['Genres',directory]];
    for (const [slug, group] of groups) {
        const name = genreLabel(slug);
        const url = genrePath(slug, group);
        routes[slug] = url;
        links.push(`<li><a href="${url}">${escape(name)} <span>${group.length}</span></a></li>`);
        if (group.length < 6) {
            small.push(`<section class="shelf" id="${slug}"><h2>${escape(genreTitle(slug))}</h2>
              <ul class="genre-list">${group.map(g => `<li><a href="${gamePath(g)}">${escape(g.label)}</a></li>`).join('')}</ul></section>`);
            continue;
        }
        const total = Math.ceil(group.length / 72);
        const perPage = Math.ceil(group.length / total);
        for (let page = 1; page <= total; page++) {
            const href = pagePath(slug, page);
            pages.push(href);
            const start = perPage * (page - 1);
            const items = group.slice(start, start + perPage);
            const title = 'Free ' + genreTitle(slug) + (page > 1 ? ' – Page ' + page : '');
            const trail = breadcrumbs([...root, [page === 1 ? name : name + ' · ' + page, href]]);
            const intro = page === 1 && Object.hasOwn(introductions, slug) ? introductions[slug] : '';
            const description = snippet(`${title}. Play ${items.slice(0,3).map(g => g.label).join(', ')} and more in your browser. No download required.`);
            const numbers = Array.from({length:total}, (_, i) =>
                `<a class="pill" href="${pagePath(slug, i+1)}" aria-label="Page ${i+1}"${i+1 === page ? ' aria-current="page"' : ''}>${i+1}</a>`);
            const pagination = total === 1 ? '' : `<nav class="pagination" aria-label="Game pages">${numbers.join('')}</nav>`;
            collectionPage(href, title, description, trail, `${intro ? '<p class="genre-intro">' + escape(intro) + '</p>' : ''}
    <p class="range">${start + 1}–${start + items.length} of ${group.length} games</p>
    <ul class="games" role="list">${items.map((game,i) => card(game,{eager:i<6})).join('\n')}</ul>
    ${pagination}`);
        }
    }
    collectionPage(directory, 'Browse games by genre', 'Find free games by genre, from 2048 and arcade games to racing, strategy and word puzzles. Browse the full A–Z game directory.', breadcrumbs(root),
        `<ul class="genre-list">${links.join('\n')}</ul>\n    ${small.join('\n')}`);
    write('js/genre-paths.json', JSON.stringify(routes, null, 2));
    return pages;
}

function genreTiles(groups, home) {
    const artwork = require('../js/categories.json');
    const priority = ['arcade','puzzle','kids','adventure','action','racing','sports','casual','brain'];
    const keys = [...new Set([...priority, ...Object.keys(artwork).sort()])].filter(key => groups.has(key));
    function tile(label, href, slugs, top = false) {
        const width = top ? 240 : 160;
        const images = slugs.map(slug => {
            const name = encodeURIComponent(slug);
            return `<img class="icon" src="https://img.gamepix.com/games/${name}/icon/${name}.png?w=${width}" alt="" width="${width}" height="${width}"${top ? '' : ' loading="lazy"'}>`;
        });
        const more = top ? '<span class="pill">See all <svg class="glyph" aria-hidden="true"><use href="/assets/icons.svg#arrow"/></svg></span>' : '';
        return `<a class="genre-tile${top ? ' top' : ''}" href="${href}"><strong>${escape(label)}</strong><span class="stack">${images.join('')}</span>${more}</a>`;
    }
    const tiles = keys.slice(0,home ? 4 : 12).map(key =>
        tile(genreLabel(key), genrePath(key, groups.get(key)), (artwork[key] || []).slice(0,3)));
    if (!home) tiles.unshift(tile('Top Classics', '/library/?sort=top', [6,9,0,1,11].map(i => picks[i].slug), true));
    return tiles.join('\n');
}

function buildShelves(games, groups) {
    const featured = picks.map(pick => games.get(pick.id)).filter(Boolean);
    const top = featured.slice(6,11).map((game,i) => card(game,{rank:i+1, eager:true})).join('\n');
    const shelf = featured.slice(11,23).map(game => card(game)).join('\n');
    const links = ['arcade','puzzle','two-player','adventure','racing','sports','strategy','word']
        .filter(slug => groups.has(slug)).map(slug => `<a href="${genrePath(slug, groups.get(slug))}">${escape(genreLabel(slug))}</a>`);
    const nav = `<nav class="genre-links" aria-label="Browse game collections">${links.join('')}<a href="${directory}">All ${groups.size} genres</a></nav>`;
    const home = insert(insert(insert(read('index.html'), 'genre-links', nav), 'ranked', top), 'picks', shelf);
    write('index.html', insert(home, 'genre-tiles', genreTiles(groups, true)));
    const initial = [...games.values()].slice(0,24).map(game => card(game)).join('\n');
    const listing = insert(insert(library, 'genre-links', nav), 'initial-games', initial);
    write('library/index.html', insert(listing, 'genre-tiles', genreTiles(groups, false)));
}

module.exports = { buildGame, buildGenres, buildShelves, variants, tips };
