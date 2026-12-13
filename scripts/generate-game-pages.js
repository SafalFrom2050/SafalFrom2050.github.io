// Render from one complete public snapshot. 'npm run build:full' refreshes it first.
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, read, write, clean } = require('./site');
const { buildGame, buildGenres, buildShelves, variants, tips } = require('./catalog-pages');
const { generateSitemaps } = require('./generate_sitemap');

function prepare(cache) {
    const games = new Map(), groups = new Map(), names = new Set();
    const duplicateNames = new Set(), ids = new Set();
    for (const [id, source] of Object.entries(cache.games)) {
        const name = clean(source.name);
        const slug = (Array.isArray(source.category) ? source.category[0] : source.category)?.toLowerCase();
        const url = new URL(source.url);
        if (!/^[a-zA-Z0-9_-]+$/.test(id) || id !== source.id || ids.has(id.toLowerCase()) ||
            !name || !slug || !/^[a-z0-9-]+$/.test(slug) || url.protocol !== 'https:' || url.username || url.password) {
            throw new Error('Invalid catalog data for ' + id);
        }
        ids.add(id.toLowerCase());
        const key = name.toLowerCase();
        if (names.has(key)) duplicateNames.add(key);
        names.add(key);
        const label = Object.hasOwn(variants, id) ? name + ' · ' + variants[id] : name;
        const game = {...source, name, label, slug, description:clean(source.description)};
        games.set(id, game);
        if (!groups.has(slug)) groups.set(slug, []);
        groups.get(slug).push(game);
    }
    if (!games.size || games.size !== cache.count) throw new Error('Incomplete game cache');
    for (const game of games.values()) game.sameName = duplicateNames.has(game.name.toLowerCase());
    const order = new Intl.Collator('en', {numeric:true, sensitivity:'base'});
    for (const group of groups.values()) group.sort((a,b) => order.compare(a.label, b.label));
    return {games, groups:new Map([...groups].sort(([a],[b]) => order.compare(a,b)))};
}

// Only prune known generated index files, never hand-authored player files or entire directories.
function prune(games, genres) {
    for (const entry of fs.readdirSync(path.join(ROOT,'game'), {withFileTypes:true})) {
        if (!entry.isDirectory() || games.has(entry.name) || !/^[\w-]+$/.test(entry.name)) continue;
        const file = `game/${entry.name}/index.html`;
        if (fs.existsSync(path.join(ROOT, file)) && read(file).includes('href="https://gamesp.xyz/game/' + entry.name + '/"')) {
            fs.unlinkSync(path.join(ROOT, file));
        }
    }
    const keep = new Set(genres.map(url => url.slice(1) + 'index.html'));
    for (const entry of fs.readdirSync(path.join(ROOT, 'library/genres'), {recursive:true})) {
        const file = 'library/genres/' + entry.replaceAll('\\','/');
        if (!keep.has(file) && /^library\/genres\/[\w-]+\/(?:page\/\d+\/)?index\.html$/.test(file)
            && read(file).includes('class="wrap catalog-list"')) fs.unlinkSync(path.join(ROOT, file));
    }
}

function build() {
    const {games, groups} = prepare(JSON.parse(read('scripts/games-cache.json')));
    const genres = buildGenres(groups);
    buildShelves(games, groups);
    for (const group of groups.values()) {
        group.forEach((game, index) => buildGame(game, group, index));
    }
    const urls = [...games.values()].filter(game => game.description || Object.hasOwn(tips, game.id))
        .map(game => `/game/${game.id}/`).sort();
    generateSitemaps(urls, genres);
    prune(games, genres);
    const meta = {gameCount:games.size, gamesSubmitted:urls.length, missingDescriptions:games.size - urls.length,
        genres:groups.size, directoryPages:genres.length};
    write('scripts/build-meta.json', JSON.stringify(meta, null, 2));
    console.log(meta);
}

module.exports = {build, prepare};
if (require.main === module) build();
