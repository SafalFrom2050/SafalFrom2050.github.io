const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {ROOT, read, escape} = require('../scripts/site');
const {lineup, syncShowcase} = require('../scripts/bio');
const {renderBio} = require('../scripts/build-ai-games');
const {sharePath} = require('../ai-games/share-link.mjs');
const games = require('../scripts/ai-games.json');

const ids = list => list.map(game => game.id);
const catalog = ['a','b','c','d','e','f'].map((id, releaseDay) => ({id, releaseDay}));

test('the bio pin wins even outside Featured and every published game appears once', () => {
    const selected = {featured:['c','b','c','withdrawn'], picks:['b','a','e']};
    const result = lineup(catalog, selected, 'e');
    assert.equal(result.lead.id, 'e');
    assert.equal(result.trending, true);
    assert.deepEqual(ids(result.featured), ['c','b']);
    assert.deepEqual(ids(result.picks), ['a']);
    assert.deepEqual(ids(result.more), ['f','d']);
    const unpinned = lineup(catalog, selected, 'withdrawn');
    assert.equal(unpinned.trending, false);
    assert.equal(unpinned.lead.id, 'c');
    assert.deepEqual(ids(unpinned.featured), ['b']);
    assert.deepEqual(ids(unpinned.picks), ['a','e']);
});

test('empty selections fall back to recent games and keep even a single title playable', () => {
    const selected = {featured:[], picks:[]};
    for (let n = 1; n <= catalog.length; n++) {
        const items = catalog.slice(0,n);
        const {lead, label, featured, picks, more} = lineup(items, selected, null);
        assert.equal(label, 'New');
        assert.deepEqual([lead,...featured,...picks,...more], items.reverse());
    }
    const html = renderBio([{id:'a', title:'A & B <test>', description:'A <b>game</b>.'}], sharePath);
    assert.match(html, /<h1>A &amp; B &lt;test&gt;<\/h1>/);
    assert.doesNotMatch(html, /<section|Trending on Instagram|<b>/);
});

test('the showcase snapshot stores ordered IDs from the published catalog only', async () => {
    const result = await syncShowcase(catalog, async () => ({
        featured:[{id:'e',title:'Ignored'}, {id:'unlisted'}, {id:'a'}],
        picks:[{id:'b'}, {id:'e'}]
    }));
    assert.deepEqual(result, {featured:['e','a'], picks:['b','e']});
    await assert.rejects(syncShowcase(catalog, async () => { throw new Error('offline'); }), /offline/);
});

test('the built bio has permanent links for the entire catalog ahead of Skyloop', () => {
    const html = read('bio/index.html');
    const main = html.split('<main')[1].split('<section class="studio"')[0];
    const {lead, featured, picks, more} = lineup(games);
    const links = Array.from(main.matchAll(/href="(\/ai-games\/play\/[\w-]+\/)"/g), m => m[1]);
    assert.deepEqual(links, [lead,...featured,...picks,...more].map(game => sharePath(game.id)));
    assert.equal(new Set(links).size, games.length);
    assert.equal(links.length, games.length);
    assert.ok(main.includes('<h1>' + escape(lead.title) + '</h1>'));
    if (lead.image) assert.ok(html.includes('property="og:image" content="' + escape(lead.image) + '"'));
    assert.equal((main.match(/fetchpriority="high"/g) || []).length, 1);
    assert.equal((main.match(/loading="lazy"/g) || []).length, games.length - 1);
    assert.doesNotMatch(html, /token=|\/library\/\?game=/);
    for (const [,src] of main.matchAll(/<img [^>]*src="(\/[^"]+)"/g)) {
        assert.ok(fs.existsSync(path.join(ROOT, src)), src);
    }
});
