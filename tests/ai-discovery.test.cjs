const assert = require('node:assert/strict');
const test = require('node:test');
const {cards, feed, sections, surprise} = require('../ai-games/library/feed.mjs');

const games = Array.from({length:40}, (_,i) => ({id:'game' + i, title:'Game ' + i}));
const ids = list => list.map(game => game.id);

test('use public cards only and keep the first occurrence of each ID', () => {
  const items = cards([
    null, {id:'../x'}, {id:'__internal__'}, {id:'hidden',isPublished:false},
    {id:'pending',publishStatus:'pending'}, {id:'gone',isAvailable:false}, {id:'bad',isPublished:'false'},
    {id:'ok', title:' Public ', categoryKey:'Puzzle', screenshotUrls:['image'], htmlContent:'unused'},
    {id:'ok', title:'Copy'}, {id:'ready', isPublished:true,publishStatus:'complete'}
  ]);
  assert.deepEqual(ids(items), ['ok','ready']);
  assert.equal(items[0].title, 'Public');
  assert.equal(items[0].category, 'Puzzle');
  assert.equal(items[0].imageUrl, 'image');
  assert.equal('htmlContent' in items[0], false);
});

test('give the ordered collections priority over recent, ranked and later pages', () => {
  const selected = {featured:[games[28], ...games.slice(0,9)], picks:[games[28],games[6],games[1],games[8]]};
  const ranked = [games[28],games[6],games[9],games[26],games[11], ...games.slice(10,22)];
  const first = sections(games.slice(0,20),selected,ranked,true);
  const all = sections(games,selected,ranked);
  for (const result of [first, all]) {
    assert.equal(result.label, 'Featured');
    assert.deepEqual(ids(result.slides), ['game28','game0','game1','game2','game3','game4']);
    assert.deepEqual(ids(result.editors), ['game6','game8']);
    assert.deepEqual(ids(result.built), ['game5','game7','game9']);
    assert.deepEqual(ids(result.popular), ['game26','game11','game10','game12','game13','game14']);
    const ordered = [...result.slides,...result.editors,...result.built,...result.popular,...result.rest];
    assert.equal(new Set(ids(ordered)).size, ordered.length);
  }
  assert.deepEqual(all.rest.slice(0,first.rest.length),first.rest);
  assert.deepEqual(all.rest,games.slice(15).filter(item=>item !== games[26] && item !== games[28]));
});

test('New reserves the picks and leaves recent games in the feed, including tiny catalogs', () => {
  for (let n = 0; n <= 12; n++) {
    const group = sections(games.slice(0,n), {featured:[games[39]], picks:[games[1]]});
    assert.equal(group.label,'New');
    assert.deepEqual(group.editors, n>1 ? [games[1]] : []);
    const left = games.slice(0,n).filter(item => item !== games[1]);
    assert.equal(group.slides.length,Math.max(0,Math.min(4,left.length-1)));
    assert.equal(group.popular.length,0);
    assert.deepEqual([...group.slides,...group.built,...group.rest],left);
  }
  assert.deepEqual(sections([games[0]]).built,[games[0]]);
  assert.deepEqual(sections([], {featured:games}, games).rest,[]);
});

test('Surprise Me has no immediate repeats within a filtered pool', () => {
  assert.equal(surprise([], 'x'),undefined);
  assert.equal(surprise([games[2]], 'game2'),games[2]);
  assert.equal(surprise([games[3],games[7]], 'game3'),games[7]);
});

test('overlapping reads share a cursor and retry a failed page without restarting', async () => {
  const next = {id:'game19'};
  const calls = [];
  const list = feed('fresh', assert.fail, async (sort, cursor) => {
    calls.push(cursor);
    assert.equal(sort, 'fresh');
    if (!cursor) return {games:games.slice(0,20),next};
    if (calls.length === 2) throw new TypeError('offline');
    return {games:games.slice(19),next:null};
  });
  await Promise.all([list.read(20),list.read(20)]);
  await assert.rejects(list.read(40), /offline/);
  assert.equal(list.games.length,20);
  await list.read(40);
  assert.deepEqual(list.games,games);
  assert.equal(list.more,false);
  assert.deepEqual(calls,[undefined,next,next]);
});

test('only an initial transport failure can use the existing catalog fallback', async () => {
  const load = async () => { throw new TypeError('offline'); };
  const list = feed('fresh',async () => games,load);
  await list.read(20);
  assert.deepEqual(list.games,games);
  const denied = feed('fresh',assert.fail,async () => { throw new Error('denied'); });
  await assert.rejects(denied.read(20), /denied/);
  const stuck = feed('fresh',assert.fail,async () => ({games:[],next:{id:'repeat'}}));
  await assert.rejects(stuck.read(20), /Repeated/);
});
