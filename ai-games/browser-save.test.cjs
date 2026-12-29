const assert = require('node:assert/strict');

// The caller supplies its local site server. No production game, SDK, or
// remote storage is used. Both parent and sandbox exercise real DOM events.
module.exports = async function testBrowserSaves(browser, base) {
  const context = await browser.newContext();
  const first = 'gw7TEG3FwHeL9UfPDfOt';
  const second = 'VAIiWJDXlnauOyoJEDf1';
  const racing = 'OWwfxDdB9THjaTaM8hXG';
  const collection = new Map([
    ['yR3bYkbUp2RB4xpqKpQb', 1048576], // Voltbreak
    ['1vl5IdOZ39nc77UJvMEE', 65536], // Abysslight
    ['DvULMItGteWqvFp2pHXw', 65536], // Ironbloom
    ['fOlIpulVvK24N2oDJXdY', 65536], // Emberwild
    ['tbjUILYp0Ds0f44yITHQ', 65536], // Orbit Blitz
  ]);
  const slot = id => 'alt-games:progress:v1:' + id;
  const origin = 'https://skyloop-play-pilot.skyloop-shared-game-assets.workers.dev';
  const errors = [];
  context.setDefaultTimeout(5000);
  await context.route(base + '/progress-test', route => route.fulfill({
    contentType: 'text/html',
    body: '<div class="controls"><button>Close</button><button>Expand</button></div><div id="host"></div>'
  }));
  await context.route(origin + '/play/**', route => {
    const url = route.request().url();
    if (url.endsWith('/scored/index.html')) {
      return route.fulfill({ contentType: 'text/html',
        body: '<iframe sandbox="allow-scripts" src="' + url + '?skyloop=game"></iframe>' });
    }
    return route.fulfill({
      contentType: 'text/html',
      body: `<script>
    const { port1: channel, port2 } = new MessageChannel();
    window.responses = [];
    channel.onmessage = ({data}) => {
      responses.push(data);
      if (data === 'checkpoint') {
        if (window.checkpoint) channel.postMessage(window.checkpoint);
        channel.postMessage('flushed');
      }
    };
    const portal = location.search ? parent.parent : parent;
    portal.postMessage('alt-games:progress:v1', ${JSON.stringify(base)}, [port2]);
    <\/script>`
    });
  });
  async function tab() {
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/progress-test');
    return page;
  }
  async function play(page, id, releaseId = 'v1', register = true) {
    await page.evaluate(async ({ id, releaseId, origin, register }) => {
      const { createGameFrame } = await import('/ai-games/published-player.mjs');
      const playUrl = origin + '/play/' + id + '/' + releaseId + '/index.html';
      const guestScoreBoard = releaseId === 'scored' ? { metric: 'points' } : null;
      const frame = register ? await createGameFrame({ releaseId, playUrl, guestScoreBoard }, id) : document.createElement('iframe');
      if (!register) { frame.sandbox = 'allow-scripts'; frame.src = playUrl; }
      const loaded = new Promise(resolve => frame.onload = resolve);
      document.getElementById('host').replaceChildren(frame);
      await loaded;
    }, { id, releaseId, origin, register });
    const frame = page.frames().find(f => f.url().includes('/play/') &&
      (releaseId !== 'scored' || f.url().endsWith('?skyloop=game')));
    assert(frame);
    if (register && ([first, second, racing].includes(id) || collection.has(id))) {
      await frame.waitForFunction(() => window.responses[0]?.type === 'ready');
    }
    return frame;
  }
  const read = (page, id) => page.evaluate(key => localStorage.getItem(key), slot(id));
  const ready = frame => frame.evaluate(() => window.responses[0]);
  const write = (frame, value) => frame.evaluate(text => channel.postMessage(text), value);
  const checkpoint = async page => page.evaluate(async () => {
    const { flushBrowserSave } = await import('/ai-games/browser-save.mjs');
    await flushBrowserSave(document.querySelector('iframe'));
  });

  try {
    const a = await tab();
    await a.evaluate(() => localStorage.setItem('cookieConsent', 'essential'));
    let game = await play(a, first);
    assert.equal((await ready(game)).value, null);
    const record = JSON.stringify({ eggs: 3, sound: false });
    await write(game, record);
    await checkpoint(a);
    assert.equal(await read(a, first), record);
    assert.equal(await read(a, second), null);
    const b = await tab();
    const stale = await play(b, first);
    assert.equal((await ready(stale)).value, record);
    const newer = JSON.stringify({ eggs: 7 });
    await game.evaluate(text => { window.checkpoint = text; }, newer);
    await checkpoint(a);
    assert.equal(await read(a, first), newer);
    await write(stale, JSON.stringify({ eggs: 1 }));
    await checkpoint(b);
    assert.equal(await read(b, first), newer);
    assert.match(await b.locator('.browser-save').textContent(), /Reopen/);
    await b.close();
    await a.reload();
    game = await play(a, first, 'v2');
    assert.equal((await ready(game)).value, newer);
    for (const bad of [{ key: slot(second), value: '{}' }, 'bad', 'null', '[]', '"string"', JSON.stringify({ x: 'Z'.repeat(70000) })]) {
      await write(game, bad);
    }
    await checkpoint(a);
    assert.equal(await read(a, first), newer);
    assert.equal(await read(a, second), null);
    assert.equal(await a.evaluate(() => localStorage.getItem('cookieConsent')), 'essential');
    const other = await play(a, second, 'scored');
    assert.equal((await ready(other)).value, null);
    await write(other, '{"gold":91}');
    await checkpoint(a);
    assert.equal(await read(a, first), newer);
    assert.equal(await read(a, second), '{"gold":91}');
    assert.equal((await ready(await play(a, second, 'scored'))).value, '{"gold":91}');
    const drive = await play(a, racing, 'scored');
    const fresh = await ready(drive);
    assert.equal(fresh.value, null);
    assert.equal(fresh.limit, 524288);
    const album = JSON.stringify({ stamps: 255, cards: Array(11).fill('X'.repeat(30000)) });
    await write(drive, album);
    await checkpoint(a);
    assert.equal(await read(a, racing), album);
    await write(drive, JSON.stringify({ cards: ['Y'.repeat(fresh.limit)] }));
    await checkpoint(a);
    await a.reload();
    assert.equal((await ready(await play(a, racing, 'scored'))).value, album);
    assert.equal(await read(a, first), newer);
    assert.equal(await read(a, second), '{"gold":91}');
    await a.evaluate(() => document.getElementById('host').replaceChildren());
    assert.equal(await a.locator('.browser-save').count(), 0);
    // Each unscored title has its own bounded save across releases.
    const records = new Map();
    for (const [id, limit] of collection) {
      const frame = await play(a, id);
      const state = await ready(frame);
      assert.equal(state.value, null);
      assert.equal(state.limit, limit);
      const value = JSON.stringify({ id, record: 'x'.repeat(limit > 65536 ? 76000 : 32) });
      await write(frame, value);
      await checkpoint(a);
      records.set(id, value);
      assert.equal(await read(a, id), value);
      await write(frame, JSON.stringify({ oversized: 'x'.repeat(limit) }));
      await checkpoint(a);
      assert.equal(await read(a, id), value);
    }
    await a.reload();
    for (const [id, value] of records) {
      assert.equal((await ready(await play(a, id, 'v2'))).value, value);
    }
    assert.equal(await read(a, racing), album);
    for (const [id, registered] of [['other', true], [first, false]]) {
      const unrelated = await play(a, id, 'v1', registered);
      await a.waitForTimeout(90);
      assert.deepEqual(await unrelated.evaluate(() => window.responses), []);
    }
    await a.evaluate(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Quota', 'QuotaExceededError'); };
    });
    game = await play(a, first);
    assert.equal((await ready(game)).value, newer);
    await write(game, '{"eggs":15}');
    await checkpoint(a);
    assert.equal(await read(a, first), newer);
    assert.match(await a.locator('.browser-save').textContent(), /Storage full/);
    await a.evaluate(() => {
      Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('Denied', 'SecurityError'); } });
    });
    game = await play(a, first);
    assert.equal((await ready(game)).writable, false);
    assert.equal((await ready(game)).value, null);
    await write(game, '{"eggs":0}');
    await checkpoint(a);
    await a.reload();
    assert.equal(await read(a, first), newer);
    assert.deepEqual(errors, []);
    console.log('PASS: browser save isolation, reload, cross-release restore, close, malformed records, stale tabs, quota and denied storage');
  } finally { await context.close(); }
};
