# SafalFrom2050.github.io

https://gamesp.xyz

## Publishing the catalog

Use Node.js 24 and run `npm ci`. The site is served from the root of `master` on GitHub Pages.

- `npm run build` rebuilds the HTML, blog, genre directory and sitemaps from the checked-in snapshot without database access.
- `npm run build:full` refreshes the public Firestore snapshot first. This also runs weekly in the Build Game Pages workflow.
- `npm test` walks the static links from the homepage and checks the generated pages, sitemap coverage, metadata and player behavior.

Edit game markup in `scripts/game-page-template.html`, game-specific tips and title qualifiers in `scripts/game-notes.json`, and reviews in `blog/posts/`. The build replaces marked sections of the hand-authored landing pages. Commit the generated output with the sources.

Edit the site name, short name and homepage description in `favicons/site.webmanifest`. Edit landing page titles, descriptions and shared preview tags in `scripts/metadata.js`, then run `npm run build`. The AI player uses a generic preview until it loads a published game. Its canonical URL includes the game ID.

Link to classic games at `/game/<id>/`. The old `/game/?id=<id>` route redirects in the browser because this host cannot route by query string. The AI player uses `/ai-games/?gameId=<id>`.

Submit [the sitemap index](https://gamesp.xyz/sitemap.xml) to search engines. The build also lists its child sitemaps directly in `robots.txt` so crawlers can find them independently. Keep manual crawl rules outside the generated section. Games without descriptions or editorial tips stay playable in the directory and are omitted from the game sitemaps until their content is ready. The build omits modification dates because the catalog has no reliable content revision timestamp.
