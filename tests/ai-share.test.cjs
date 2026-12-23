const test = require('node:test');
const assert = require('node:assert/strict');
const { read, ORIGIN, escape } = require('../scripts/site');
const { render } = require('../scripts/build-ai-games');
const { publicGame, snapshot } = require('../scripts/sync-ai-games');
const { shareIds } = require('../ai-games/share-ids.mjs');
const { sharePath } = require('../ai-games/share-link.mjs');
const games = require('../scripts/ai-games.json');

const image = 'https://firebasestorage.googleapis.com/v0/b/dif-instantgames.appspot.com/o/ai_game_media%2Ffixture%2Fpreview.png?alt=media';
function record(id) {
    return {
        name:'projects/dif-instantgames/databases/(default)/documents/ai_games/' + id,
        fields: {
            title:{stringValue:'A & B <test> "$&"'},
            description:{stringValue:'Play </script><script>alert(1)</script> safely.'},
            isPublished:{booleanValue:true}, publishStatus:{stringValue:'complete'},
            originalPrompt:{stringValue:'hidden'},
            screenshotUrls:{arrayValue:{values:[{stringValue:'https://unrelated.example/picture.png'}, {stringValue:image + '&token=secret'}]}}
        }
    };
}

test('every generated share URL has game-specific metadata before JavaScript', () => {
    assert.deepEqual([...shareIds], games.map(g => g.id));
    const listing = read('ai-games/library/index.html');
    for (const game of games) {
        const route = sharePath(game.id);
        assert.equal(route, '/ai-games/play/' + game.id + '/');
        assert.ok(listing.includes('href="' + route + '"'));
        const html = read(route.slice(1) + 'index.html');
        assert.ok(html.includes('<body data-game-id="' + game.id + '">'));
        const head = html.split('</head>')[0];
        assert.ok(head.includes('property="og:url" content="' + ORIGIN + route + '"'));
        assert.ok(head.includes('property="og:title" content="' + escape(game.title)));
        if (game.description) assert.ok(head.includes('property="og:description" content="' + escape(game.description) + '"'));
        if (game.image) {
            assert.ok(head.includes('property="og:image" content="' + escape(game.image) + '"'));
            assert.ok(head.includes('name="twitter:image" content="' + escape(game.image) + '"'));
            assert.doesNotMatch(head, /og:image:(width|height|type)|alt-games-skyloop-v1/);
        }
        assert.doesNotMatch(head, /token=|originalPrompt|htmlContent/);
    }
    assert.equal(sharePath('new-unbuilt-game'), '/ai-games/?gameId=new-unbuilt-game');
    assert.throws(() => sharePath('../unsafe'));
});

test('keep game text literal, remove tokens and reject unpublished records', () => {
    const doc = record('fixture');
    const game = publicGame(doc);
    assert.equal(game.image, image);
    const html = render(read('ai-games/index.html'), game, ORIGIN + '/ai-games/play/fixture/');
    assert.ok(html.includes('A &amp; B &lt;test&gt; &quot;$&amp;&quot;'));
    assert.doesNotMatch(html, /<script>alert|token=|originalPrompt|unrelated\.example/);
    const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([^]*?)<\/script>/)[1]);
    assert.equal(schema.description, game.description);
    delete doc.fields.screenshotUrls;
    const fallback = render(read('ai-games/index.html'), publicGame(doc), ORIGIN + '/ai-games/play/fixture/');
    assert.ok(fallback.includes('alt-games-skyloop-v1.jpg'));
    doc.fields.isPublished.booleanValue = false;
    assert.throws(() => publicGame(doc), /unpublished/);
    doc.fields.isPublished.booleanValue = true;
    doc.fields.publishStatus.stringValue = 'pending';
    assert.throws(() => publicGame(doc), /unpublished/);
});

test('snapshot paginates and fails closed on query errors', async () => {
    const rows = Array.from({length:101}, (_, i) => ({document:record('id' + String(i).padStart(3,'0'))}));
    const result = await snapshot(async (_, options) => {
        const {structuredQuery:q} = JSON.parse(options.body);
        assert.ok(!JSON.stringify(q.select).includes('originalPrompt'));
        if (q.startAt) assert.equal(q.startAt.values[0].referenceValue, rows[99].document.name);
        return Response.json(q.startAt ? rows.slice(100) : rows.slice(0,100));
    });
    assert.equal(result.length, 101);
    await assert.rejects(snapshot(async () => Response.json([{readTime:'now'}])), /Empty/);
    await assert.rejects(snapshot(async () => Response.json([rows[0],{error:{}}])), /Incomplete/);
    await assert.rejects(snapshot(async () => new Response(null,{status:503})), /503/);
});
