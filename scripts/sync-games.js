// Read the public collection in the same bounded batches as the library.
// Count queries are not public, and a count cannot detect edits or replacements.
const { initializeApp, deleteApp } = require('firebase/app');
const { getFirestore, collection, query, orderBy, documentId, startAfter, limit, getDocsFromServer } = require('firebase/firestore');
const fs = require('node:fs');
const path = require('node:path');

const cacheFile = path.join(__dirname, 'games-cache.json');
const batchSize = 24;
const config = {
    apiKey: 'AIzaSyCa21G1mEhrJKmoPLRZ8hbJikyI4lGdY5Y',
    projectId: 'dif-instantgames',
    appId: '1:555879374010:web:405a0d17f2b1b20e85b683'
};

function publicGame(doc) {
    const data = doc.data();
    const stats = {};
    for (const key of ['playCount', 'favoriteCount', 'averageRating', 'ratingCount']) {
        if (Number.isFinite(data.stats?.[key])) stats[key] = data.stats[key];
    }
    return {
        id: doc.id, name: data.name || data.title || '', description: data.description || '',
        imageUrl: data.imageUrl || '', category: data.category || [], url: data.url || '',
        isPortrait: typeof data.isPortrait === 'boolean' ? data.isPortrait : null,
        stats
    };
}

async function sync() {
    const app = initializeApp(config);
    const games = Object.create(null);
    try {
        const source = collection(getFirestore(app), 'games');
        let cursor;
        let count = 0;
        for (;;) {
            const constraints = [orderBy(documentId()), limit(batchSize)];
            if (cursor) constraints.push(startAfter(cursor));
            const batch = await getDocsFromServer(query(source, ...constraints));
            for (const doc of batch.docs) games[doc.id] = publicGame(doc);
            count += batch.size;
            if (count % 1200 === 0) console.log('Fetched', count);
            if (batch.size < batchSize) break;
            cursor = batch.docs.at(-1);
        }
        if (!count || count !== Object.keys(games).length) throw new Error('Incomplete game snapshot');
        const previous = fs.existsSync(cacheFile) && JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
        if (previous && count < previous.count * 0.9) {
            throw new Error('Unexpected catalog shrinkage. Review before replacing the published games.');
        }
        // Never merge a partial read into the previous build or retain removed games.
        const contents = JSON.stringify({ games, count });
        if (contents !== JSON.stringify(previous)) {
            fs.writeFileSync(cacheFile + '.tmp', contents);
            fs.renameSync(cacheFile + '.tmp', cacheFile);
        }
        console.log('Synced', count, 'public games');
    } finally {
        await deleteApp(app);
    }
}

sync().catch(error => { console.error(error); process.exitCode = 1; });
