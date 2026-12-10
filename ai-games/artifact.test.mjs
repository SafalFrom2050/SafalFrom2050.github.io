import test from 'node:test';
import assert from 'node:assert/strict';
import { manifestFor, loadArtifact, validId, MAX_FILE, MAX_TOTAL } from './artifact.mjs';
import { publishedPlayUrl } from './published-player.mjs';

test('only the advertised canonical URL can navigate the sandboxed release frame', () => {
  const expected = 'https://skyloop-play-pilot.skyloop-shared-game-assets.workers.dev/play/game/r1/index.html';
  const release = { releaseId: 'r1' };
  assert.equal(publishedPlayUrl(release, 'game'), null);
  assert.equal(publishedPlayUrl({ ...release, playUrl: expected }, 'game'), expected);
  for (const playUrl of [expected + '?v=1', expected.replace('/r1/', '/old/'), expected.replace('.dev/', '.dev.example/'), '', 'data:text/html,unavailable']) {
    assert.throws(() => publishedPlayUrl({ ...release, playUrl }, 'game'));
  }
  assert.throws(() => publishedPlayUrl({ ...release, playUrl: expected }, 'another'));
});

test('camera players accept only their own reviewed release, origin and entry point', () => {
  const gameId = 'oVXfHVxRFo55saZAqoKj';
  const releaseId = 'legacy-8a66f7aa44c76994789251dcac7736392071b151b23c6a23a34d8faa6cdde62d';
  const origin = 'https://skyloop-camera-food.skyloop-shared-game-assets.workers.dev';
  const playUrl = `${origin}/play/${gameId}/${releaseId}/index.html`;
  assert.equal(publishedPlayUrl({ releaseId, playUrl }, gameId), playUrl);
  for (const wrong of [
    playUrl.replace('camera-food', 'camera-vitreous'), playUrl.replace('camera-food', 'play-pilot'),
    playUrl.replace('.dev/', '.dev.example/'), playUrl.replace('index.html', 'preview.html')
  ]) assert.throws(() => publishedPlayUrl({ releaseId, playUrl: wrong }, gameId));
  assert.throws(() => publishedPlayUrl({ releaseId: 'replacement', playUrl: playUrl.replace(releaseId, 'replacement') }, gameId));
  assert.throws(() => publishedPlayUrl({ releaseId, playUrl: playUrl.replace(gameId, 'other') }, 'other'));
});

test('public IDs and published paths cannot address private artifacts', () => {
  for (const id of ['', '../draft', 'a/b', 'a?b', 'a'.repeat(129)]) assert.equal(validId(id), false);
  assert.equal(validId('oVXfHVxRFo55saZAqoKj'), true);
  assert.throws(() => manifestFor({ fileManifest: [{name:'index.html'}], storageBasePath: 'games/private' }, 'public'));
});
test('released files resolve only inside the listed game and release', async () => {
  const game = {
    fileManifest: [{ name: 'index.html' }, { name: 'game.js' }],
    releaseId: 'release_1',
    storageBasePath: 'ai_game_releases/public/release_1/files',
  };
  const fetched = [];
  await loadArtifact(game, 'public', async path => {
    fetched.push(path);
    return new Response('ready');
  });
  assert.deepEqual(fetched, ['ai_game_releases/public/release_1/files/index.html', 'ai_game_releases/public/release_1/files/game.js']);
  for (const location of [
    'ai_game_releases/another/release_1/files',
    'ai_game_releases/public/another/files',
    'ai_game_releases/public/release_1/files/private',
  ]) {
    assert.throws(() => manifestFor({ ...game, storageBasePath: location }, 'public'), /Unexpected game location/);
  }
  assert.throws(() => manifestFor({ ...game, releaseId: '../draft' }, 'public'), /Unexpected game location/);
  assert.throws(() => manifestFor({ ...game, releaseId: undefined }, 'public'), /Unexpected game location/);
});
test('manifest requires an entrypoint and safe unique bounded files', () => {
  for (const name of ['../main.js', '/main.js', '.hidden.js', 'a//main.js', 'a\\main.js', 'a/.hidden.js', 'main.exe']) {
    assert.throws(() => manifestFor({fileManifest:[{name:'index.html'},{name}]},'public'));
  }
  assert.throws(() => manifestFor({fileManifest:[{name:'main.js'}]},'public'));
  assert.throws(() => manifestFor({fileManifest:[{name:'index.html'},{name:'index.html'}]},'public'));
  assert.throws(() => manifestFor({fileManifest:Array.from({length:33},(_,i)=>({name:`${i}.js`}))},'public'));
  assert.deepEqual(manifestFor({fileManifest:[{name:'index.html'},{name:'js/main.js'}]},'public').names,['index.html','js/main.js']);
});
test('legacy HTML stays bounded and never needs a Storage read', async () => {
  const files = await loadArtifact({htmlContent:'<h1>Legacy</h1>'},'public',()=>assert.fail('No download expected'));
  assert.equal(new TextDecoder().decode(files[0].body),'<h1>Legacy</h1>');
  assert.throws(()=>manifestFor({htmlContent:'x'.repeat(MAX_FILE+1)},'public'));
});
test('legacy preview caches are skipped while real binary assets are kept', () => {
  const manifest = manifestFor({fileManifest:[{name:'index.html'},{name:'preview_v3.png'},{name:'preview.png'},{name:'assets/sprite.png'}]},'public');
  assert.deepEqual(manifest.names,['index.html','assets/sprite.png']);
});
test('downloads reject HTTP failures and enforce file and total byte limits', async () => {
  const game = {fileManifest:[{name:'index.html'}]};
  await assert.rejects(loadArtifact(game,'public',async()=>new Response('missing',{status:404})));
  await assert.rejects(loadArtifact(game,'public',async()=>new Response(new Uint8Array(MAX_FILE+1))));
  let calls=0;
  await assert.rejects(loadArtifact({fileManifest:[{name:'index.html'},...Array.from({length:5},(_,i)=>({name:`${i}.js`}))]},'public',async()=>{calls++; return new Response(new Uint8Array(MAX_FILE));}));
  assert.equal(calls,Math.floor(MAX_TOTAL/MAX_FILE)+1);
});
