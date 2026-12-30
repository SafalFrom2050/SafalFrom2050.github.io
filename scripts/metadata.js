const { ORIGIN, read, write, insert, escape, json, breadcrumbs } = require('./site');

const app = JSON.parse(read('favicons/site.webmanifest'));
const brand = app.name;
const brandedTitle = name => name.includes(brand) ? name : name + ' | ' + brand;
const cover = ORIGIN + '/images/alt-games-arcade-v1.jpg';
const skyloop = ORIGIN + '/images/alt-games-skyloop-v1.jpg';
const coverAlts = new Map([
    [cover, 'Alt Games Portal — Play free games. A red rally car jumps through a glowing blue portal.'],
    [skyloop, 'Alt Games Portal — AI games by Skyloop. Skyloop builds a floating island with a star gate.']
]);
const website = { '@id': ORIGIN + '/#website' };
const {lead} = require('./bio').lineup(JSON.parse(read('scripts/ai-games.json')));
const publisher = {
    '@type': 'Organization', '@id': ORIGIN + '/#organization',
    name: brand, url: ORIGIN + '/',
    logo: { '@type': 'ImageObject', url: ORIGIN + '/assets/brand/brand-logo.png' },
    sameAs: ['https://play.google.com/store/apps/details?id=dif.instantgames']
};

// Each entry supplies the browser title, search snippet, social cards and structured data.
const pages = {
    '/': {
        title: brand + ' | Play Free Online Games',
        description: app.description
    },
    '/library/': {
        type: 'CollectionPage', name: 'Free Online Game Library',
        description: 'Search 10,000+ free browser games by name or browse by genre. Find arcade games, puzzles, sports and two-player games you can play without a download.'
    },
    '/ai-games/library/': {
        type: 'CollectionPage', name: 'AI Games Made with Skyloop', studio: true,
        description: 'Play AI games made by the Alt Games Portal community. Try a game in your browser, then make and share your own with Skyloop on Android.'
    },
    '/bio/': {
        type: 'CollectionPage', name: 'Game Lab – Featured Games & Editor’s Picks', studio: true,
        image: lead?.image || cover, imageAlt: lead && 'Game preview for ' + lead.title,
        description: 'Play featured games and editor’s picks in your browser. Discover new games from the community and create your own with Skyloop on Android.'
    },
    '/about/': {
        type: 'AboutPage', name: 'About ' + brand,
        description: 'Learn how Alt Games Portal started in 2017, where our browser games come from and how players create games with Skyloop on Android.'
    },
    '/contact/': {
        type: 'ContactPage', name: 'Contact ' + brand,
        description: 'Contact the Alt Games Portal team to report a game that won’t load, suggest a feature or ask for help with the website or Android app.'
    },
    '/privacy/': {
        name: 'Privacy Policy',
        description: 'Learn what data Alt Games Portal collects on the website and Android app, how we use it and how to manage your privacy and advertising choices.'
    },
    '/terms/': {
        name: 'Terms of Service',
        description: 'Read the rules for playing, creating and sharing games on Alt Games Portal, including community guidelines and terms for AI-generated games.'
    },
    '/delete-account/': {
        name: 'Delete Your Account',
        description: 'Sign in with your linked Google account to permanently delete your Alt Games Portal account and profile. Review what happens to your saved progress.'
    },
    '/blog/': {
        type: 'Blog', name: 'The Game Pulse', title: brandedTitle('The Game Pulse – AI Game Reviews'),
        description: 'Read game reviews and stories from Alt Games Portal. Find AI games to play and see how creators turn their ideas into playable games.'
    }
};

function metadata({ title, description, url, studio, image = studio ? skyloop : cover, imageAlt, published }) {
    const alt = coverAlts.get(image) || imageAlt;
    const banner = coverAlts.has(image);
    const tags = [
        `<title>${escape(title)}</title>`,
        `<meta name="description" content="${escape(description)}">`,
        url && `<link rel="canonical" href="${escape(url)}">`,
        `<meta name="application-name" content="${escape(brand)}">`,
        `<meta name="apple-mobile-web-app-title" content="${escape(app.short_name)}">`,
        `<meta name="theme-color" content="${studio ? '#0A1020' : app.theme_color}">`,
        `<meta property="og:type" content="${published ? 'article' : 'website'}">`,
        `<meta property="og:site_name" content="${escape(brand)}">`,
        `<meta property="og:title" content="${escape(title)}">`,
        `<meta property="og:description" content="${escape(description)}">`,
        url && `<meta property="og:url" content="${escape(url)}">`,
        `<meta property="og:image" content="${escape(image)}">`,
        banner && '<meta property="og:image:type" content="image/jpeg">',
        banner && '<meta property="og:image:width" content="1200">',
        banner && '<meta property="og:image:height" content="630">',
        `<meta property="og:image:alt" content="${escape(alt)}">`,
        published && `<meta property="article:published_time" content="${escape(published)}">`,
        '<meta name="twitter:card" content="summary_large_image">',
        `<meta name="twitter:title" content="${escape(title)}">`,
        `<meta name="twitter:description" content="${escape(description)}">`,
        `<meta name="twitter:image" content="${escape(image)}">`,
        `<meta name="twitter:image:alt" content="${escape(alt)}">`,
        '<link rel="apple-touch-icon" sizes="180x180" href="/favicons/apple-touch-icon.png">',
        '<link rel="icon" type="image/png" href="/images/favicon-rounded.png">',
        '<link rel="manifest" href="/favicons/site.webmanifest">'
    ];
    return tags.filter(Boolean).map(tag => '  ' + tag).join('\n');
}

function landingSchema(route, page) {
    if (route === '/') return [{
        '@type': 'WebSite', ...website, url: ORIGIN + '/', name: brand, alternateName: app.short_name,
        inLanguage: app.lang, description: page.description, publisher: { '@id': publisher['@id'] },
        potentialAction: {
            '@type': 'SearchAction',
            target: { '@type': 'EntryPoint', urlTemplate: ORIGIN + '/library/?q={search_term_string}' },
            'query-input': 'required name=search_term_string'
        }
    }, publisher];

    const item = {
        '@type': page.type || 'WebPage', name: page.name, url: ORIGIN + route,
        description: page.description, inLanguage: app.lang, isPartOf: website
    };
    if (page.type === 'AboutPage') item.about = { '@id': publisher['@id'] };
    if (page.type === 'Blog') item.publisher = publisher;
    return [item, breadcrumbs([['Home', '/'], [page.name, route]]).schema];
}

function build() {
    for (const [route, page] of Object.entries(pages)) {
        const file = route.slice(1) + 'index.html';
        const tags = metadata({ ...page, title: page.title || brandedTitle(page.name), url: ORIGIN + route });
        const schema = { '@context': 'https://schema.org', '@graph': landingSchema(route, page) };
        write(file, insert(read(file), 'metadata', tags + '\n  <script type="application/ld+json">' + json(schema) + '</script>'));
    }
    // Legacy query links have no game-specific URL until the player verifies the ID.
    const player = 'ai-games/index.html';
    write(player, insert(read(player), 'metadata', metadata({
        title: brandedTitle('Play an AI Game'), studio: true,
        description: 'Play a community game made with Skyloop on Alt Games Portal. Open the game in your browser or explore more AI games.'
    })));
}

module.exports = { brand, brandedTitle, cover, metadata, pages, publisher, website };
if (require.main === module) build();
