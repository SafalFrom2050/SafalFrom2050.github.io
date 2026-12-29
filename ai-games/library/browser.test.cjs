const assert = require('node:assert/strict');

module.exports = async function libraryTests(browser, base) {
  const context = await browser.newContext({baseURL:base, viewport:{width:1280,height:920},hasTouch:true});
  context.setDefaultTimeout(7000);
  const errors = [];
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const url = '/ai-games/library/';
  const games = Array.from({length:44}, (_, i) => ({
    id:'id' + i, title:(i >= 38 ? 'Finder ' : 'Game ') + i, category:i % 2 ? 'Action' : 'Puzzle',
    stats:{playCount:i, averageRating:i === 38 ? 5 : 3}
  }));
  const select = (...indices) => indices.map(i => games[i]);
  const picks = {
    carousel:select(25,1,2,3,4,0),
    editorsPicks:[...select(0,7,8,7), {id:'draft',isPublished:false}]
  };
  const ranks = select(0,25,1,7,5,9,11,29,14,12,16,18);
  let collection = games, curated = picks, relevant = ranks;
  const gate = Promise.withResolvers();
  const rankings = Promise.withResolvers();
  const preview = Promise.withResolvers();
  let fresh = Promise.withResolvers();
  let offline = false;
  let failed = false;
  await page.addInitScript(() => localStorage.setItem('cookieConsent','essential'));
  await page.route(/^https:\/\//, async route => {
    const request = route.request();
    const path = new URL(request.url());
    if (path.hostname === 'www.gstatic.com') await preview.promise;
    if (path.hostname === 'www.gstatic.com') return route.fulfill({
      contentType:'text/javascript', body:`window.firebase={apps:[], initializeApp(){},
        firestore:()=>({collection:()=>({doc:id=>({get:async()=>({exists:id!=='id32',data:()=>({
          title:'Public preview',isPublished:true,publishStatus:'complete',htmlContent:'<p>Ready</p>'
        })})})})})}`
    });
    if (!path.hostname.endsWith('.cloudfunctions.net')) return route.abort();
    if (failed && path.pathname === '/getAiGameShowcase') return route.abort();
    if (path.pathname === '/getAiGameShowcase') {
      await gate.promise;
      return route.fulfill({json:{result:curated}});
    }
    const {sort,limit,cursor} = request.postDataJSON().data;
    if (sort === 'relevant') await rankings.promise;
    if (sort === 'fresh') await fresh.promise;
    if (offline) return route.fulfill({status:400,json:{error:{status:'INVALID_ARGUMENT'}}});
    if (sort === 'relevant' && failed) return route.abort();
    const ordered = sort === 'relevant' ? relevant : sort === 'mostPlayed' ? [...collection].reverse() : collection;
    const start = cursor ? ordered.findIndex(game => game.id === cursor.id) + 1 : 0;
    const items = ordered.slice(start,start + limit);
    const nextCursor = start + limit < ordered.length ? {id:items.at(-1).id,sort,categoryKey:'all',values:[start+limit]} : null;
    return route.fulfill({json:{result:{sort,items,nextCursor}}});
  });
  const list = selector => page.locator(selector + ' > li').evaluateAll(rows => rows.map(li => li.dataset.id));
  const selected = () => page.locator('#slides [aria-pressed=true]').getAttribute('aria-label');
  const ready = () => page.locator('#grid:not([aria-busy])').waitFor({state:'attached'});
  const positions = () => page.evaluate(() => ['surprise','grid'].map(id =>
    Math.round(document.getElementById(id).getBoundingClientRect().top + scrollY)));
  const close = async () => {
    await page.locator('#modalPlayBtn:enabled').waitFor();
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.querySelector('dialog[open]') && !new URLSearchParams(location.search).has('game'));
  };
  try {
    await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
    await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    const pending = await positions();
    assert.equal(await page.locator('.games[aria-busy=true][inert][aria-hidden=true]').count(),3);
    await page.locator('.loading-scene').press('Space');
    assert.equal(await page.innerText('.star-count span:last-child'),'1');
    fresh.resolve();
    await page.locator('#grid .tile').first().waitFor();
    assert.equal(await page.isVisible('#warmup'),false);
    assert.equal(await page.getAttribute('#popularNow','aria-busy'),'true');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'spotlight');
    assert.deepEqual(await positions(),pending);
    rankings.resolve();
    await page.locator('#popularNow .tile').first().waitFor();
    assert.equal(await page.inputValue('#sort'),'fresh');
    assert.equal(await page.innerText('#collectionTitle'),'New');
    assert.equal(await page.locator('#slides button').count(),4);
    assert.equal(await page.isVisible('#collections'),false);
    gate.resolve();
    await page.locator('#collections').waitFor();
    assert.deepEqual(await positions(),pending);
    assert.equal(await page.locator('.games[aria-busy],.games[inert]').count(),0);
    assert.equal(await selected(),'Show Game 25');
    const controls = await page.locator('#slideControls').boundingBox();
    const surprise = await page.locator('#surprise').boundingBox();
    const cover = await page.locator('#featured').boundingBox();
    assert(surprise.x > controls.x + controls.width);
    assert(Math.abs(surprise.y + surprise.height/2 - controls.y - controls.height/2) < 1);
    assert(Math.abs(surprise.x + surprise.width - cover.x - cover.width) < 1);
    assert.deepEqual(await list('#justBuilt'),['id5','id6','id9']);
    assert.deepEqual(await list('#popularNow'),['id11','id29','id14','id12','id16','id18']);
    assert.deepEqual(await list('#grid'),['id10','id13','id15','id17','id19']);
    await page.clock.fastForward(5000);
    // The slide marker changes synchronously. Chrome delivers the matching
    // scroll later and the carousel restarts its idle timer in that handler.
    // Wait for this real event before advancing the simulated six seconds.
    await page.locator('#featured').evaluate(track => {
      track.addEventListener('scroll', function moved() {
        if (track.scrollLeft <= 0) return;
        track.removeEventListener('scroll', moved);
        track.dataset.slideMoved = 'true';
      });
    });
    await page.locator('#nextSlide').press('Enter');
    assert.equal(await selected(),'Show Game 1');
    await page.locator('#featured[data-slide-moved="true"]').waitFor({state:'attached'});
    await page.clock.fastForward(5999);
    assert.equal(await selected(),'Show Game 1');
    await page.clock.fastForward(1);
    assert.equal(await selected(),'Show Game 2');
    await page.click('#rotation');
    await page.clock.fastForward(7000);
    assert.equal(await selected(),'Show Game 2');
    await page.click('#rotation');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForSelector('#rotation',{state:'hidden'});
    await page.clock.fastForward(12000);
    assert.equal(await selected(),'Show Game 2');
    await page.clock.resume();
    await page.click('#editorsView');
    await page.locator('#slides button').first().press('ArrowRight');
    assert.equal(await selected(),'Show Game 8');
    await page.click('#primaryView');
    assert.equal(await selected(),'Show Game 2');
    await page.click('#editorsView');
    assert.equal(await selected(),'Show Game 8');
    await page.click('#loadMoreBtn');
    await page.waitForSelector('#grid li[data-id=id39]');
    const all = [...await list('#justBuilt'), ...await list('#popularNow'), ...await list('#grid')];
    assert.equal(all.length,32);
    assert.equal(new Set(all).size,32);
    assert(!all.some(id => [...picks.carousel,...picks.editorsPicks].some(game=>game.id===id)));
    const launch = page.locator('#grid li[data-id=id35] button');
    await launch.focus();
    const scroll = await page.evaluate(()=>scrollY);
    await launch.press('Enter');
    await page.locator('#modalDetails[aria-busy=true]').waitFor();
    assert(await page.isDisabled('#modalPlayBtn'));
    const banner = await page.locator('.banner').boundingBox();
    preview.resolve();
    await page.locator('#modalPlayBtn:enabled').waitFor();
    assert.equal((await page.locator('.banner').boundingBox()).height,banner.height);
    await close();
    assert.equal(await selected(),'Show Game 8');
    assert.equal(await page.evaluate(()=>scrollY),scroll);
    assert(await launch.evaluate(el=>el===document.activeElement));
    await page.click('#grid li[data-id=id32] button');
    await page.getByText('Game unavailable',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-id=id32]',{state:'detached'});
    await page.setViewportSize({width:390,height:840});
    await page.locator('#spotlight').scrollIntoViewIfNeeded();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const track = await page.locator('#featured').boundingBox();
    const mobileButton = await page.locator('#surprise').boundingBox();
    assert.equal(mobileButton.width,track.width);
    assert(mobileButton.y > (await page.locator('#slideControls').boundingBox()).y);
    const cdp = await context.newCDPSession(page);
    const touch = (type,x) => cdp.send('Input.dispatchTouchEvent',{type,
      touchPoints:x ? [{x:track.x+x,y:track.y+track.height/2}] : []});
    await touch('touchStart',35);
    for (const x of [80,140,210,295]) await touch('touchMove',x);
    await touch('touchEnd');
    await page.locator('#slides button[aria-label="Show Game 7"][aria-pressed=true]').waitFor();
    assert.equal(await page.isVisible('#appModal'),false);

    fresh = Promise.withResolvers();
    await page.goto(url+'?sort=popular');
    await ready();
    assert.equal(await page.isVisible('#warmup'),false);
    await page.selectOption('#sort','fresh');
    await page.locator('.loading-scene').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const mobilePending = await positions();
    assert.equal(await page.locator('.jumper').evaluate(el=>getComputedStyle(el).animationName),'none');
    await page.tap('.loading-scene');
    assert.equal(await page.innerText('.star-count span:last-child'),'1');
    fresh.resolve();
    await ready();
    await page.locator('#popularNow .tile').first().waitFor();
    assert.deepEqual(await positions(),mobilePending);
    offline = true;
    await page.goto(url+'?cat=puzzle&q=Finder&sort=popular');
    const retry = page.getByRole('button',{name:'Try again'});
    await retry.waitFor();
    assert.equal(await page.isVisible('#warmup'),false);
    assert.equal(await page.locator('.games[aria-busy],.games[inert]').count(),0);
    offline = false;
    await retry.click();
    await page.locator('#grid .tile').first().waitFor();
    assert.equal(await page.inputValue('#sort'),'popular');
    assert.equal(await page.isVisible('#spotlight'),false);
    assert.equal(await page.isVisible('#slideControls'),false);
    assert.deepEqual(await list('#grid'),['id42','id40','id38']);
    await page.evaluate(()=>{ Math.random = () => 0; });
    for (const id of ['id42','id40']) {
      await page.click('#surprise');
      await page.waitForSelector('#appModal[open]');
      assert.equal(new URL(page.url()).searchParams.get('game'),id);
      await close();
      assert.equal(new URL(page.url()).search,'?cat=puzzle&q=Finder&sort=popular');
    }
    await page.selectOption('#sort','latest');
    await ready();
    assert.deepEqual(await list('#grid'),['id38','id40','id42']);
    await page.selectOption('#sort','rating');
    await ready();
    assert.equal((await list('#grid'))[0],'id38');

    collection = select(0,1);
    curated = {carousel:[], editorsPicks:select(1)};
    relevant = [];
    await page.goto(url);
    await page.getByRole('heading',{name:'Editor’s Picks'}).waitFor();
    assert.equal(await page.isVisible('#collections'),false);
    assert.equal(await page.isVisible('#slideControls'),false);
    assert.deepEqual(await list('#justBuilt'),['id0']);
    assert.equal(await page.isVisible('#popularNow'),false);
    failed = true;
    collection = games.slice(0,12);
    await page.goto(url);
    await page.getByRole('heading',{name:'New',exact:true}).waitFor();
    assert.equal(await page.isVisible('#popularNow'),false);
    assert.deepEqual(await list('#grid'),['id7','id8','id9','id10','id11']);
    collection = [];
    await page.goto(url);
    await page.getByText('No games available yet.').waitFor();
    assert(await page.isDisabled('#surprise'));
    for (const id of ['spotlight','justBuilt','popularNow','loadMoreBtn']) assert.equal(await page.isVisible('#'+id),false);
    assert.deepEqual(errors,[]);
    console.log('PASS: AI discovery, delayed picks, idle rotation, touch, keyboard, pagination, filters and empty states');
  } finally {
    await context.close();
  }
};
