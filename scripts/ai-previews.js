// Cache small copies of public screenshots. Normal builds only read the cache.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {ROOT, read} = require('./site');
const {publicImage} = require('./sync-ai-games');
const {validId} = require('../ai-games/artifact.mjs');
const {lineup} = require('./bio');

const directory = path.join(ROOT, 'assets/ai-previews');
function filename({id, image}, large) {
    if (!validId(id) || !image || publicImage(image) !== image) return;
    const version = createHash('sha256').update(image).digest('hex').slice(0,12);
    return id + '-' + version + (large ? '-cover.webp' : '.webp');
}

function preview(game, large = false) {
    const name = filename(game, large);
    return name && fs.existsSync(path.join(directory, name))
        ? '/assets/ai-previews/' + name : game.image || '/assets/brand/full-mark.webp';
}

async function download(url, large) {
    const response = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(15000)});
    const limit = 8 * 1024 * 1024;
    if (!response.ok || Number(response.headers.get('content-length')) > limit) throw new Error('Screenshot unavailable');
    let size = 0;
    const chunks = [];
    for await (const chunk of response.body) {
        size += chunk.length;
        if (size > limit) throw new Error('Oversized screenshot');
        chunks.push(chunk);
    }
    const image = require('sharp')(Buffer.concat(chunks), {limitInputPixels:16_000_000});
    if (!['jpeg','png','webp'].includes((await image.metadata()).format)) throw new Error('Invalid screenshot');
    return image.rotate().resize(large ? 1200 : 416, large ? 900 : 520, {fit:'inside', withoutEnlargement:true})
        .webp({quality:large ? 88 : 80, effort:5}).toBuffer();
}

async function refresh() {
    const games = JSON.parse(read('scripts/ai-games.json'));
    const {lead} = lineup(games);
    const keep = new Set();
    fs.mkdirSync(directory, {recursive:true});
    const pending = games.values();
    async function worker() {
        for (const game of pending) {
            const large = game === lead;
            const name = filename(game, large);
            if (!name) continue;
            keep.add(name);
            const file = path.join(directory, name);
            if (fs.existsSync(file)) continue;
            const bytes = await download(game.image, large).catch(() => null);
            if (bytes) fs.writeFileSync(file, bytes);
            else console.warn('Using public screenshot for', game.id);
        }
    }
    await Promise.all([worker(),worker(),worker()]);
    if (!keep.size) throw new Error('Missing public screenshots');
    for (const name of fs.readdirSync(directory)) {
        if (/^[\w-]+-[0-9a-f]{12}(?:-cover)?\.webp$/.test(name) && !keep.has(name)) {
            fs.unlinkSync(path.join(directory, name));
        }
    }
}

module.exports = {preview};
if (require.main === module) refresh().catch(error => { console.error(error); process.exitCode = 1; });
