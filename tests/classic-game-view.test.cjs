const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const source = fs.readFileSync(require('node:path').join(__dirname, '../gameView/script.js'), 'utf8');

function run(query, { game, sdkFailure = false, neverLoad = false } = {}) {
    const nodes = new Map();
    const scripts = [];
    const timers = new Map();
    function element(tag) {
        return { tag, style: {}, children: [], attributes: {},
            setAttribute(k, v) { this.attributes[k] = v; },
            replaceChildren(...items) { this.children = items; for (const item of items) if (item.id) nodes.set(item.id, item); },
            append(...items) { this.children.push(...items); },
        };
    }
    for (const id of ['gameView', 'loaderContainer', 'floatingControls']) nodes.set(id, element('div'));
    const appCheck = () => ({ activate() {} });
    appCheck.ReCaptchaEnterpriseProvider = class {};
    const context = vm.createContext({ URL, URLSearchParams,
        window: { location: { search: query, reload() {} } },
        navigator: {}, screen: {}, console: { error() {} },
        setTimeout(fn) { const id = timers.size + 1; timers.set(id, fn); return id; },
        clearTimeout(id) { timers.delete(id); },
        firebase: { initializeApp() {}, appCheck,
            firestore: () => ({ collection: () => ({ doc: () => ({ get: async () => ({ exists: !!game, data: () => game }) }) }) }) },
        document: { title: '', addEventListener() {},
            getElementById: id => nodes.get(id), createElement: element,
            head: { append(script) { scripts.push(script.src); if (!neverLoad) queueMicrotask(() => sdkFailure ? script.onerror() : script.onload()); } },
        },
    });
    vm.runInContext(source, context);
    return { nodes, scripts, timers, context };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('known URL creates iframe immediately, without SDK downloads or splash timers', () => {
    const url = 'https://play.example.com/embed?sid=x&mode=y';
    const name = 'Jump & Run + Fun';
    const result = run('?' + new URLSearchParams({ id: 'game-1', url, name }));
    assert.equal(result.nodes.get('gameFrame').src, url);
    assert.equal(result.context.document.title, name + ' | Alt Games Portal');
    assert.equal(result.nodes.get('gameFrame').title, name);
    assert.equal(result.nodes.get('loaderContainer').style.display, 'none');
    assert.equal(result.nodes.get('floatingControls').style.display, 'block');
    assert.deepEqual(result.scripts, []);
    assert.equal(result.timers.size, 0);
});

test('ID-only links still resolve through Firebase with App Check', async () => {
    const result = run('?id=game-1', { game: { url: 'https://play.example.com/game', name: 'Legacy' } });
    await settle();
    assert.equal(result.nodes.get('gameFrame').src, 'https://play.example.com/game');
    assert.equal(result.scripts.length, 3);
    assert.ok(result.scripts.some(src => src.includes('app-check')));
    assert.equal(result.timers.size, 0);
});

test('unsafe direct URLs are rejected and fall back to ID lookup', async () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,hello', 'https://user:password@example.com', 'http://example.com']) {
        const result = run('?' + new URLSearchParams({ id: 'game-1', url }), {
            game: { url: 'https://play.example.com/safe', name: 'Safe' },
        });
        await settle();
        assert.equal(result.nodes.get('gameFrame').src, 'https://play.example.com/safe');
    }
});

test('missing games and network failures dismiss loader and offer a retry', async () => {
    for (const options of [{}, { sdkFailure: true }]) {
        const result = run('?id=game-1', options);
        await settle();
        assert.equal(result.nodes.has('gameFrame'), false);
        assert.equal(result.nodes.get('loaderContainer').style.display, 'none');
        assert.equal(result.nodes.get('floatingControls').style.display, 'none');
        assert.equal(result.nodes.get('gameView').children[0].children[2].textContent, 'Try again');
    }
});

test('stalled legacy lookup times out instead of leaving a permanent loader', async () => {
    const result = run('?id=game-1', { neverLoad: true });
    for (const callback of result.timers.values()) callback();
    await settle();
    assert.equal(result.nodes.get('loaderContainer').style.display, 'none');
    assert.equal(result.nodes.has('gameFrame'), false);
});

test('fullscreen safely tolerates unsupported browser APIs', async () => {
    const result = run('?url=https%3A%2F%2Fplay.example.com%2Fgame');
    await vm.runInContext('goFullScreen()', result.context);
});
