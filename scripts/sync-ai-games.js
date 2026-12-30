// Public Firestore projection only. Never write prompts, identities, game files or download tokens.
const { validId } = require('../ai-games/artifact.mjs');
const { syncShowcase } = require('./bio');
const { write } = require('./site');

const base = 'projects/dif-instantgames/databases/(default)/documents';
const media = 'https://firebasestorage.googleapis.com/v0/b/dif-instantgames.appspot.com/o/';
const text = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

function publicImage(raw) {
    if (typeof raw !== 'string' || !raw.startsWith(media)) return;
    const object = raw.slice(media.length).split(/[?#]/)[0];
    if (!/^(?:ai_game_media|ai_games)%2F[\w-]+%2F[\w.-]+\.(?:jpe?g|png|webp)$/i.test(object)) return;
    return media + object + '?alt=media';
}

function publicGame(doc) {
    const id = doc.name?.split('/').pop();
    const fields = doc.fields;
    if (!validId(id) || doc.name !== base + '/ai_games/' + id ||
        fields?.isPublished?.booleanValue !== true || fields.publishStatus?.stringValue !== 'complete') {
        throw new Error('Invalid or unpublished AI game in query');
    }
    const title = text(fields.title?.stringValue) || 'Untitled AI game';
    const description = text(fields.description?.stringValue);
    const images = fields.screenshotUrls?.arrayValue?.values || [];
    const image = images.map(value => publicImage(value.stringValue)).find(Boolean);
    const category = text(fields.category?.stringValue).slice(0,40).replace(/\b3d\b/ig,'3D') || undefined;
    const created = Date.parse(fields.createdAt?.timestampValue);
    const releaseDay = Number.isFinite(created) ? Math.floor(created / 86400000) : undefined;
    return { id, title, description, image, category, releaseDay };
}

async function snapshot(request = fetch) {
    const batchSize = 100;
    const query = {
        from: [{collectionId:'ai_games'}],
        select: {fields:['title','description','screenshotUrls','category','createdAt','isPublished','publishStatus'].map(fieldPath => ({fieldPath}))},
        where: {compositeFilter:{op:'AND', filters:[
            {fieldFilter:{field:{fieldPath:'isPublished'}, op:'EQUAL', value:{booleanValue:true}}},
            {fieldFilter:{field:{fieldPath:'publishStatus'}, op:'EQUAL', value:{stringValue:'complete'}}}
        ]}},
        orderBy: [{field:{fieldPath:'__name__'}, direction:'ASCENDING'}],
        limit: batchSize
    };
    const games = [];
    for (;;) {
        const response = await request('https://firestore.googleapis.com/v1/' + base + ':runQuery', {
            method:'POST', headers:{'content-type':'application/json'},
            body:JSON.stringify({structuredQuery:query}), signal:AbortSignal.timeout(30000)
        });
        if (!response.ok) throw new Error('AI game query failed, HTTP ' + response.status);
        const rows = await response.json();
        if (!Array.isArray(rows) || rows.some(row => row.error || (!row.document && !row.readTime))) {
            throw new Error('Incomplete AI game query');
        }
        const docs = rows.filter(row => row.document).map(row => row.document);
        for (const doc of docs) {
            const game = publicGame(doc);
            if (games.length && game.id <= games.at(-1).id) throw new Error('Out-of-order AI game results');
            games.push(game);
        }
        if (docs.length < batchSize) break;
        query.startAt = {values:[{referenceValue:docs.at(-1).name}], before:false};
    }
    if (!games.length) throw new Error('Empty AI game snapshot');
    return games;
}

module.exports = { publicGame, publicImage, snapshot };
if (require.main === module) snapshot().then(async games => {
    const selected = await syncShowcase(games).catch(() => {
        console.warn('Showcase unavailable. Keeping the last public selections.');
    });
    if (selected) write('scripts/ai-showcase.json', JSON.stringify(selected, null, 2));
    write('scripts/ai-games.json', JSON.stringify(games, null, 2));
    console.log('Synced', games.length, 'published AI games with', games.filter(g => g.image).length, 'public screenshots.');
}).catch(error => { console.error(error); process.exitCode = 1; });
