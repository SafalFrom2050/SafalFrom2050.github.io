const assert = require('node:assert/strict');
const test = require('node:test');
const { ORIGIN, read, clean, json, fill, escape } = require('../scripts/site');
const {prepare} = require('../scripts/generate-game-pages');
const {games} = prepare(JSON.parse(read('scripts/games-cache.json')));
const {tips} = require('../scripts/game-notes.json');
const {sharePath} = require('../ai-games/share-link.mjs');
const app = JSON.parse(read('favicons/site.webmanifest'));

function locations(file) {
    const xml = read(file);
    assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<(?:urlset|sitemapindex) xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
    assert.doesNotMatch(xml, /<lastmod>|<priority>|<changefreq>/);
    const paths = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), ([,loc]) => {
        const url = new URL(loc);
        assert.equal(url.origin + url.pathname, loc);
        assert.equal(url.origin, ORIGIN);
        return url.pathname;
    });
    assert.ok(paths.length > 0 && paths.length <= 50000);
    assert.ok(Buffer.byteLength(xml) < 50 * 1024 * 1024);
    assert.equal(new Set(paths).size, paths.length);
    return paths;
}

function page(route) {
    return read(route.slice(1) + (route.endsWith('/') ? 'index.html' : ''));
}

function checkMetadata(html, route) {
    const head = html.slice(0, html.indexOf('</head>'));
    const titles = Array.from(head.matchAll(/<title>([^<]+)<\/title>/g), m => m[1]);
    assert.equal(titles.length, 1, route);
    const [title] = titles;
    assert.equal(title.split(app.name).length, 2, route + ' should contain the brand once');
    const meta = new Map();
    for (const [,key,value] of head.matchAll(/<meta (?:property|name)="([^"]+)"\s+content="([^"]*)">/g)) {
        assert.ok(!meta.has(key), 'Duplicate ' + key + ' at ' + route);
        meta.set(key, value);
    }
    assert.ok(meta.get('description'), route);
    assert.equal(meta.get('og:site_name'), app.name, route);
    assert.match(meta.get('og:image'), /^https:\/\//, route);
    for (const prefix of ['og', 'twitter']) {
        assert.equal(meta.get(prefix + ':title'), title, route);
        assert.equal(meta.get(prefix + ':description'), meta.get('description'), route);
        assert.equal(meta.get(prefix + ':image'), meta.get('og:image'), route);
    }
    const game = route.startsWith('/game/');
    assert.equal(meta.get('twitter:card'), game ? 'summary' : 'summary_large_image', route);
    if (!game) {
        assert.equal(meta.get('application-name'), app.name, route);
        assert.ok(meta.get('og:image:alt'), route);
        assert.equal(meta.get('twitter:image:alt'), meta.get('og:image:alt'), route);
    }
    assert.match(head, /<link rel="manifest" href="\/favicons\/site.webmanifest">/, route);
    return {title, meta};
}

test('homepage, search identity and installed app share one brand', () => {
    const html = page('/');
    const {title, meta} = checkMetadata(html, '/');
    assert.equal(title, 'Alt Games Portal | Play Free Online Games');
    assert.equal(app.name, 'Alt Games Portal');
    assert.equal(app.short_name, 'Alt Games');
    assert.equal(meta.get('apple-mobile-web-app-title'), app.short_name);
    assert.equal(meta.get('theme-color'), app.theme_color);
    const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([^]*?)<\/script>/)[1])['@graph'];
    const site = graph.find(item => item['@type'] === 'WebSite');
    const org = graph.find(item => item['@type'] === 'Organization');
    assert.equal(site.name, app.name);
    assert.equal(site.alternateName, app.short_name);
    assert.equal(escape(site.description), meta.get('description'));
    assert.equal(org.name, app.name);
    assert.equal(site.publisher['@id'], org['@id']);
    const player = page('/ai-games/');
    assert.ok(!checkMetadata(player, '/ai-games/').meta.has('og:url'));
    assert.doesNotMatch(player, /rel="canonical"/);
});

test('static links reach every game and every sitemap URL with consistent metadata', t => {
    const children = locations('sitemap.xml');
    const submitted = children.flatMap(child => locations(child.slice(1)));
    const sitemap = new Set(submitted);
    assert.equal(sitemap.size, submitted.length);
    const directives = Array.from(read('robots.txt').matchAll(/^Sitemap: (\S+)$/gmi), m => m[1]);
    assert.deepEqual(directives, ['/sitemap.xml', ...children].map(route => ORIGIN + route));
    assert.ok(sitemap.has('/blog/') && sitemap.has('/library/genres/'));
    const publicPages = new Set(sitemap);
    for (const game of games.values()) {
        const route = '/game/' + game.id + '/';
        assert.equal(sitemap.has(route), !!(clean(game.description) || Object.hasOwn(tips,game.id)), route);
        publicPages.add(route);
    }
    const queue = new Map([['/',0]]);
    const titles = new Map();
    const played = new Set();
    for (const [route, depth] of queue) {
        const html = page(route);
        const canonical = ORIGIN + route;
        const tags = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)];
        assert.deepEqual(tags.map(tag => tag[1]), [canonical], route);
        const {title:pageTitle, meta} = checkMetadata(html, route);
        assert.equal(meta.get('og:url'), canonical, route);
        assert.doesNotMatch(html, /noindex|%%[A-Z_]+%%|{{(?:#if )?\w+}}|\/game\/?\?id=|\/gameView\?id=/i, route);
        const title = pageTitle.trim().toLowerCase();
        assert.ok(title && !titles.has(title), `Duplicate/missing title at ${route} and ${titles.get(title)}`);
        titles.set(title,route);
        // Include links available to non-scripted readers in the AI library.
        const content = html.replace(/<(dialog|script|template)\b[^]*?<\/\1>/gi,'');
        assert.equal((content.match(/<h1\b/g) || []).length, 1, route);
        for (const block of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([^]*?)<\/script>/g)) {
            const graph = JSON.parse(block[1]);
            for (const item of graph['@graph'] || [graph]) {
                if (item['@type'] === 'BreadcrumbList') {
                    assert.equal(item.itemListElement.at(-1).item, canonical, route);
                }
                if (item['@type'] === 'BlogPosting') {
                    assert.equal(meta.get('og:type'), 'article', route);
                    assert.equal(meta.get('article:published_time'), item.datePublished, route);
                    assert.equal(meta.get('og:image'), escape(item.image), route);
                }
                if (item['@type'] === 'VideoGame') {
                    assert.equal(item.url, canonical, route);
                    assert.ok(!item.author && !item.aggregateRating && !item.playMode);
                }
            }
        }
        if (route.startsWith('/game/')) {
            const game = games.get(route.split('/')[2]);
            assert.ok(game, route);
            assert.ok(content.includes('id="gameFrame" src="' + escape(game.url) + '"'), route);
            assert.ok(content.includes('id="description">' + escape(game.description)), route);
            assert.doesNotMatch(content, /No description available|Game unavailable/);
            played.add(game.id);
        }
        for (const [,href] of content.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
            const url = new URL(href, canonical);
            if (url.origin !== ORIGIN || url.pathname === '/ai-games/' && url.searchParams.has('gameId')) continue;
            assert.ok(publicPages.has(url.pathname), `Broken or noncanonical link ${route} -> ${href}`);
            if (!queue.has(url.pathname)) queue.set(url.pathname, depth + 1);
        }
    }
    assert.equal(played.size, games.size);
    for (const route of publicPages) assert.ok(queue.has(route), 'Unlinked ' + route);
    t.diagnostic(`${submitted.length} submitted, ${played.size} playable, ${queue.size} reachable in at most ${Math.max(...queue.values())} links`);
});

test('legacy links use a single destination and player-only shells stay out of search', () => {
    assert.match(page('/game/'), /location\.replace\(path\)/);
    for (const route of ['/gameView/', '/gameFullScreen/']) assert.match(page(route), /name="robots" content="noindex"/);
    assert.doesNotMatch(read('js/discover.js') + read('js/catalog.js') + read('game/script.js'), /\/game\/?\?id=|\/gameView\?id=|document\.title\s*=/);
    assert.match(read('game/script.js'), /share\(.+canonical\)/);
    for (const post of JSON.parse(read('blog/list.json'))) {
        if (post.featuredGameId) assert.ok(page(post.url).includes(sharePath(post.featuredGameId)));
    }
});

test('catalog rendering treats metadata as text and rejects malformed snapshots', () => {
    const special = 'A & B </script> "$&" %%NAME%%';
    assert.equal(JSON.parse(json(special)), special);
    assert.ok(!json(special).includes('<'));
    assert.equal(fill('%%TITLE%%', {TITLE:escape(special)}), 'A &amp; B &lt;/script&gt; &quot;$&amp;&quot; %%NAME%%');
    const game = games.values().next().value;
    const input = record => ({games:{[record.id]:record}, count:1});
    assert.throws(() => prepare(input({...game, id:'../bad'})));
    assert.throws(() => prepare(input({...game, url:'javascript:void(0)'})));
    assert.throws(() => prepare({games:{},count:0}));
    assert.throws(() => prepare({...input(game),count:2}));
});
