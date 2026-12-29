// Run with Playwright installed, or set PLAYWRIGHT_MODULE to its absolute path.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const publishedId = require('../scripts/ai-games.json')[0].id;
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    if (!url.pathname.endsWith('/')) return res.writeHead(301, { location: url.pathname + '/' + url.search }).end();
    file = path.join(file, 'index.html');
  }
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  res.setHeader('Content-Type', ({'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript'})[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    const screenshot = 'https://example.test/game-preview.svg';
    await context.route(screenshot, route => route.fulfill({
      contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"/>'
    }));
    const deliveryUrl = 'https://skyloop-play-pilot.skyloop-shared-game-assets.workers.dev/play/edge/current/index.html';
    let published = true;
    let edgeOpens = 0;
    let storageRequests = 0;
    await context.route(deliveryUrl, route => {
      edgeOpens++;
      return route.fulfill({ status: published ? 200 : 404, contentType: 'text/html',
        headers: { 'cache-control': 'no-store' }, body: published ? '<h1>Edge game</h1>' : '<h1>Game unavailable</h1>' });
    });
    page.on('pageerror', error => errors.push(error.message));
    const files = {
      'index.html': '<!doctype html><link rel="stylesheet" href="css/style.css"><h1 id="game">Starting</h1><script type="module" src="js/main.js"></script>',
      'js/main.js': 'import {greeting} from "./helper.mjs"; const again = await import("./helper.mjs"); localStorage.setItem("test", "ok"); const data = await (await fetch("data.json")).json(); document.querySelector("#game").textContent = greeting === again.greeting && data.title === greeting ? greeting : "failed";',
      'js/helper.mjs': 'export const greeting = "Game is running";',
      'css/style.css': 'h1 { color: rgb(1, 2, 3); }',
      'data.json': '{"title":"Game is running"}'
    };
    const gameDetails = Promise.withResolvers();
    await page.exposeFunction('getDetails', () => gameDetails.promise);
    await context.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({ contentType:'text/javascript', body: `window.firebase={apps:[],initializeApp(){},firestore(){return {collection(){return {doc(id){return {async get(){
      if (id==='fixture' && window.getDetails) await window.getDetails();
      if(id==='private')throw {code:'permission-denied'};
      if(id==='network')throw {code:'unavailable'};
      return {exists:id!=='missing',data:()=>({title:'Shared test game',description:'A multi-file game',isPublished:true,publishStatus:'complete',
        screenshotUrls:id==='fixture'?[${JSON.stringify(screenshot)}]:[],
        ...(id==='edge'?{releaseId:'current',playUrl:${JSON.stringify(deliveryUrl)}}:{}),...(id==='legacy'?{htmlContent:'<h1>Legacy game</h1>'}:{fileManifest:${JSON.stringify(Object.keys(files).map(name => ({name})))}})})};
    }}}}}}}};` }));
    const gameFiles = Promise.withResolvers();
    await context.route('https://firebasestorage.googleapis.com/**', async route => {
      storageRequests++;
      await gameFiles.promise;
      const name = decodeURIComponent(new URL(route.request().url()).pathname.split('/o/')[1]).split('/').slice(2).join('/');
      return route.fulfill({contentType:'text/plain',body:files[name],headers:{'access-control-allow-origin':'*'}});
    });
    await page.goto(`${base}/ai-games?gameId=fixture`);
    const play = page.getByRole('button', {name:'Play game',exact:true});
    await page.locator('#details[aria-busy=true][inert]').waitFor();
    assert.equal(await play.count(),0);
    gameDetails.resolve();
    await play.waitFor();
    assert.equal(await page.getAttribute('#details','aria-busy'),null);
    assert.match(page.url(), /ai-games\/\?gameId=fixture$/);
    const url = 'https://gamesp.xyz/ai-games/?gameId=fixture';
    const title = 'Shared test game | Alt Games Portal';
    assert.equal(await page.title(), title);
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), url);
    assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'), url);
    for (const [prefix, attribute] of [['og','property'], ['twitter','name']]) {
      const meta = key => page.locator(`meta[${attribute}="${prefix}:${key}"]`).getAttribute('content');
      assert.equal(await meta('title'), title);
      assert.equal(await meta('description'), 'A multi-file game');
      assert.equal(await meta('image'), screenshot);
      assert.equal(await meta('image:alt'), 'Game preview for Shared test game');
    }
    assert.equal(await page.locator('meta[property="og:image:width"]').count(), 0);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', {value: async data => { window.shared = data; }}));
    await page.locator('#share').click();
    assert.deepEqual(await page.evaluate(() => window.shared), {title, url});
    assert.equal(await page.locator('#android-download').isVisible(), false);
    await play.click();
    await page.locator('#play[aria-busy=true]:disabled').waitFor();
    gameFiles.resolve();
    await page.frameLocator('iframe').getByText('Game is running',{exact:true}).waitFor();
    assert.equal(await page.getAttribute('#play','aria-busy'),null);
    const frame = page.frames()[1];
    assert.equal(await frame.locator('h1').evaluate(el=>getComputedStyle(el).color),'rgb(1, 2, 3)');
    assert.equal(await frame.evaluate(()=>localStorage.getItem('test')),'ok');
    assert.equal(await page.evaluate(()=>localStorage.getItem('test')),null);
    assert.equal(await frame.evaluate(()=>{try{return !!parent.document;}catch{return false;}}),false);
    if (await page.evaluate(() => document.fullscreenEnabled)) {
      await page.locator('#fullscreen').click();
      await page.waitForFunction(() => document.fullscreenElement?.id === 'player');
      assert.equal(await page.locator('#stop').isVisible(), true);
      await page.getByRole('button', {name:'Exit full screen',exact:true}).click();
      await page.waitForFunction(() => !document.fullscreenElement);
    }
    await page.getByRole('button',{name:'Close game',exact:true}).click();
    await play.waitFor();
    assert.equal(await page.locator('iframe').count(),0);
    await page.reload();
    await play.waitFor();
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    for(const [id,title,retry] of [['missing','Game unavailable',false],['private','Game unavailable',false],['network','Could not open game',true],['','Choose an AI game',false]]) {
      await page.goto(`${base}/ai-games/?gameId=${id}`);
      await page.getByRole('heading',{name:title,exact:true}).waitFor();
      assert.equal(await page.isVisible('#details'),false);
      assert.equal(await page.getByRole('button',{name:'Try again'}).isVisible(),retry);
      assert.equal(await page.locator('link[rel="canonical"], meta[property="og:url"]').count(), 0);
    }
    await page.goto(`${base}/ai-games/?gameId=legacy`);
    await play.click();
    assert.equal(await page.locator('meta[property="og:image"]').getAttribute('content'), 'https://gamesp.xyz/images/alt-games-skyloop-v1.jpg');
    await page.frameLocator('iframe').getByText('Legacy game',{exact:true}).waitFor();
    // An old Android link upgrades to a static, shareable URL. Reload that
    // URL with a conflicting query and check that the path still wins.
    const sharePath = '/ai-games/play/' + publishedId + '/';
    const shareUrl = 'https://gamesp.xyz' + sharePath;
    await page.goto(base + '/ai-games/?gameId=' + publishedId);
    await play.waitFor();
    assert.equal(page.url(), base + sharePath);
    await page.goto(base + sharePath + '?gameId=missing');
    await play.waitFor();
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), shareUrl);
    assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'), shareUrl);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', {value: async data => { window.shared = data; }}));
    await page.locator('#share').click();
    assert.deepEqual(await page.evaluate(() => window.shared), {title, url: shareUrl});
    await play.click();
    await page.frameLocator('iframe').getByText('Game is running',{exact:true}).waitFor();
    const beforeEdge = storageRequests;
    await page.goto(`${base}/ai-games/?gameId=edge`);
    await play.click();
    await page.frameLocator('iframe').getByRole('heading', {name:'Edge game'}).waitFor();
    assert.equal(await page.locator('iframe').getAttribute('src'), deliveryUrl);
    assert.equal(await page.frames()[1].evaluate(() => self.origin), 'null');
    assert.equal(await page.frames()[1].evaluate(() => document.featurePolicy.allowsFeature('camera')), false);
    assert.equal(await page.locator('iframe').getAttribute('allow'), "fullscreen; camera 'none'; microphone 'none'");
    const cameraFrame = await page.evaluate(async () => {
      const { createGameFrame } = await import('/ai-games/published-player.mjs');
      const id = 'oVXfHVxRFo55saZAqoKj';
      const releaseId = 'legacy-8a66f7aa44c76994789251dcac7736392071b151b23c6a23a34d8faa6cdde62d';
      const origin = 'https://skyloop-camera-food.skyloop-shared-game-assets.workers.dev';
      const frame = await createGameFrame({ releaseId, playUrl: `${origin}/play/${id}/${releaseId}/index.html` }, id);
      return { origin, sandbox: frame.sandbox.value, allow: frame.allow, referrer: frame.referrerPolicy };
    });
    assert.equal(cameraFrame.sandbox, 'allow-scripts allow-same-origin');
    assert.equal(cameraFrame.allow, `fullscreen; camera ${cameraFrame.origin}; microphone 'none'`);
    assert.equal(cameraFrame.referrer, 'no-referrer');
    await page.getByRole('button',{name:'Close game',exact:true}).click();
    published = false;
    await play.click();
    await page.frameLocator('iframe').getByRole('heading', {name:'Game unavailable'}).waitFor();
    assert.equal(edgeOpens, 2);
    assert.equal(storageRequests, beforeEdge);
    const library = await context.newPage();
    library.on('pageerror', error => errors.push(error.message));
    // Exercise the published Firestore fallback with the discovery service offline.
    await library.route('https://*.cloudfunctions.net/**', route => route.abort());
    await library.emulateMedia({reducedMotion:'reduce'});
    await library.addInitScript(game => {
      // The library may have cached cards from before the migration.
      if (location.pathname !== '/ai-games/library/') return;
      localStorage.setItem('cookieConsent','essential');
      localStorage.setItem('bio_games_cache', JSON.stringify({games:[game]}));
    }, { id:'edge', title:'Shared test game', storageBasePath:'ai_games_files/edge', fileManifest:[{name:'index.html'}] });
    await library.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({contentType:'text/javascript', body:
      `(() => {
        const data = () => ({title:'Shared test game',category:'Puzzle',isPublished:true,
          publishStatus:'complete',releaseId:'current',playUrl:${JSON.stringify(deliveryUrl)}});
        const query = {
          where(){return this}, orderBy(){return this}, limit(){return this},
          get:async () => [
            {id:'edge',data},
            {id:'draft',data:()=>({...data(),isPublished:false})}
          ],
          doc:()=>({get:async()=>({exists:true,data})})
        };
        window.firebase={initializeApp(){},firestore:()=>({collection:()=>query})};
      })();` }));
    published = true;
    await library.goto(base + '/ai-games/library/?game=' + publishedId, {waitUntil:'domcontentloaded'});
    await library.evaluate(() => Object.defineProperty(navigator, 'share', {value: async data => { window.shared = data; }}));
    await library.locator('#share:enabled').click();
    assert.deepEqual(await library.evaluate(() => window.shared), {title, url: shareUrl});
    assert.equal(library.url(), base + sharePath);
    await library.getByRole('button', {name:'Close preview'}).click();
    await library.waitForURL('**/ai-games/library/');
    await library.goto(`${base}/ai-games/library/?game=edge`, {waitUntil:'domcontentloaded'});
    await library.locator('#modalPlayBtn').click();
    await library.frameLocator('#modalPlayer iframe').getByRole('heading', {name:'Edge game'}).waitFor();
    await library.getByRole('button', {name:'Close preview'}).click();
    // The native dialog close event tears down the frame and clears the preview URL.
    await library.waitForURL('**/ai-games/library/');
    assert.equal(await library.locator('#modalPlayer iframe').count(), 0);
    assert.equal(edgeOpens, 3);
    assert.equal(storageRequests, beforeEdge);
    await library.locator('#justBuilt .tile').first().waitFor();
    assert.equal(await library.locator('#justBuilt .tile').count(), 1);
    assert.equal(await library.locator('#grid .tile').count(), 0);
    // Rendering a short page must not consume the pool of playable games.
    await library.locator('[data-cat="puzzle"]').click();
    await library.locator('#surprise').click();
    await library.locator('#modalPlayBtn:enabled').waitFor();
    assert.equal(new URL(library.url()).searchParams.get('game'), 'edge');
    await library.goBack();
    await library.locator('#appModal').waitFor({state:'hidden'});
    assert.equal(new URL(library.url()).searchParams.get('cat'), 'puzzle');
    await library.goForward();
    await library.locator('#modalPlayBtn:enabled').waitFor();
    await library.keyboard.press('Escape');
    await library.waitForURL('**/library/?cat=puzzle');
    await library.locator('#grid .tile').focus();
    await library.keyboard.press('Enter');
    await library.locator('#modalPlayBtn:enabled').waitFor();
    await library.keyboard.press('Escape');
    await library.waitForFunction(() => document.activeElement.matches('#grid .tile'));
    await library.close();
    // Model browsers without element fullscreen (including iPhone Safari).
    await page.addInitScript(() => {
      Object.defineProperty(document, 'fullscreenEnabled', {configurable:true, get:()=>false});
      Object.defineProperty(navigator, 'userAgentData', {value:undefined});
      Object.defineProperty(navigator, 'userAgent', {value:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1'});
    });
    await page.goto(`${base}/ai-games/?gameId=fixture`);
    await play.click();
    await page.frameLocator('iframe').getByText('Game is running',{exact:true}).waitFor();
    assert.equal(await page.locator('#android-download').isVisible(),false);
    const priorScroll = await page.evaluate(()=>scrollY);
    await page.getByRole('button',{name:'Expand game',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#player').classList.contains('expanded'));
    assert.equal(await page.locator('.site-header').evaluate(el=>el.inert),true);
    let bounds = await page.locator('#player').boundingBox();
    assert.equal(Math.round(bounds.height),844);
    assert.equal(Math.round(bounds.y),0);
    await page.setViewportSize({width:844,height:390});
    bounds = await page.locator('#player').boundingBox();
    assert.equal(Math.round(bounds.height),390);
    assert.equal(await page.frames()[1].evaluate(()=>localStorage.getItem('test')),'ok');
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'Exit expanded view',exact:true}).click();
    assert.equal(await page.locator('.site-header').evaluate(el=>el.inert),false);
    assert.ok(Math.abs(await page.evaluate(()=>scrollY)-priorScroll)<2);
    // A rejected native request must also expand instead of displaying an error.
    await page.evaluate(()=>{
      Object.defineProperty(document,'fullscreenEnabled',{get:()=>true});
      document.querySelector('#player').requestFullscreen=()=>Promise.reject(new Error('Denied'));
    });
    await page.locator('#fullscreen').click();
    await page.getByRole('button',{name:'Exit expanded view',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#player').evaluate(el=>el.classList.contains('expanded')),false);
    await page.locator('#fullscreen').click();
    await page.getByRole('button',{name:'Exit expanded view',exact:true}).waitFor();
    await page.getByRole('button',{name:'Close game',exact:true}).click();
    await play.waitFor();
    assert.equal(await page.locator('body').evaluate(el=>el.classList.contains('player-expanded')),false);
    const androidPage = await context.newPage();
    await androidPage.addInitScript(()=>Object.defineProperty(navigator,'userAgentData',{value:{platform:'Android'}}));
    await androidPage.goto(`${base}/ai-games/?gameId=fixture`);
    await androidPage.getByRole('link',{name:'Download app for Android',exact:true}).waitFor();
    assert.equal(await androidPage.locator('#android-download').getAttribute('href'),'https://play.google.com/store/apps/details?id=dif.instantgames');
    await androidPage.close();
    assert.deepEqual(errors,[]);
    await require('./library/browser.test.cjs')(browser, base);
    await require('./browser-save.test.cjs')(browser, base);
    console.log('PASS: share routes, library filters and history, player isolation, game resources, native fullscreen, fallback expansion, rotation, scroll restoration, Android CTA, errors, legacy HTML');
  } finally { await browser?.close(); server.close(); }
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
