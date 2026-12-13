const fs = require('node:fs');
const path = require('node:path');
const { ROOT, ORIGIN, escape, write } = require('./site');

const chunkSize = 5000;
function sitemap(file, paths, index = false) {
    const [root, tag] = index ? ['sitemapindex', 'sitemap'] : ['urlset', 'url'];
    const urls = paths.map(item => `  <${tag}><loc>${escape(ORIGIN + item)}</loc></${tag}>`);
    // A build time is not a modification date. Only publish loc until the source has reliable revision dates.
    write(file, `<?xml version="1.0" encoding="UTF-8"?>
<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</${root}>`);
}

function staticSitemap() {
    const posts = JSON.parse(fs.readFileSync(path.join(ROOT, 'blog/list.json'), 'utf8'));
    const list = ['/', '/library/', '/ai-games/library/', '/bio/', '/about/', '/contact/', '/privacy/', '/terms/',
        '/delete-account/', '/blog/', ...posts.map(post => post.url)];
    sitemap('sitemap-static.xml', list);
}

function generateSitemaps(games, genres) {
    staticSitemap();
    sitemap('sitemap-genres.xml', genres);
    const children = ['/sitemap-static.xml','/sitemap-genres.xml'];
    for (let i = 0; i < games.length; i += chunkSize) {
        const file = `sitemap-games-${1 + i / chunkSize}.xml`;
        sitemap(file, games.slice(i, i + chunkSize));
        children.push('/' + file);
    }
    for (const file of fs.readdirSync(ROOT)) {
        if (/^sitemap-games-\d+\.xml$/.test(file) && !children.includes('/' + file)) fs.unlinkSync(path.join(ROOT, file));
    }
    sitemap('sitemap.xml', children, true);
}

module.exports = { generateSitemaps, staticSitemap };
// Preserve the old CLI without a second source of game URLs.
if (require.main === module) require('./generate-game-pages').build();
