const {sections, showcase} = require('../ai-games/library/feed.mjs');
const {read} = require('./site');

// Set to null when the Instagram feature ends. Never link to a withdrawn game.
const pinnedId = 'OWwfxDdB9THjaTaM8hXG'; // Sundial GT

function lineup(games, {featured, picks} = JSON.parse(read('scripts/ai-showcase.json')), pin = pinnedId) {
    const recent = [...games].sort((a,b) => (b.releaseDay || 0) - (a.releaseDay || 0));
    const card = id => ({id});
    const {label, slides, editors, built, rest} = sections(recent, {
        featured:featured.map(card), picks:picks.map(card)
    });
    const lead = games.find(game => game.id === pin) || slides[0] || editors[0] || recent[0];
    const others = game => game !== lead;
    return {lead, trending:!!lead && lead.id === pin, label, featured:slides.filter(others), picks:editors.filter(others),
        more:[...built,...rest].filter(others)};
}

// Only copy ordered IDs from discovery. Titles, images and links must all
// come from the same published snapshot as the generated players.
async function syncShowcase(games, load = showcase) {
    const ids = new Set(games.map(game => game.id));
    const published = list => list.map(game => game.id).filter(id => ids.has(id));
    const {featured, picks} = await load();
    return {featured:published(featured), picks:published(picks)};
}

module.exports = {lineup, syncShowcase};
