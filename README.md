# SafalFrom2050.github.io

https://gamesp.xyz

## Publishing the catalog

Use Node.js 24 and run `npm ci`. The site is served from the root of `master` on GitHub Pages.

- `npm run build` rebuilds the HTML, AI game previews, blog, genre directory and sitemaps from checked-in snapshots without database access.
- `npm run sync:ai` refreshes the public AI game snapshot, the ordered Featured and Editor’s Picks IDs and the small WebP previews for [Game Lab](https://gamesp.xyz/bio/). Run `npm run build` and `npm test` after a refresh. Build Game Pages checks both snapshots hourly.
- `npm run build:full` refreshes both Firestore snapshots first. This also runs weekly in the Build Game Pages workflow.
- `npm test` walks the static links from the homepage and checks the generated pages, sitemap coverage, metadata and player behavior.

Edit game markup in `scripts/game-page-template.html`, game-specific tips and title qualifiers in `scripts/game-notes.json`, and reviews in `blog/posts/`. The build replaces marked sections of the hand-authored landing pages. Commit the generated output with the sources.

To change the first game on `/bio/`, set `pinnedId` in `scripts/bio.js` to a published game ID or `null` to follow the library order. Run `node scripts/ai-previews.js` to resize the new cover, then rebuild and test. The remaining games follow the library’s curated selections, then release day. Each game appears once. A failed showcase request keeps the last selections and the build skips withdrawn games.

Edit the site name, short name and homepage description in `favicons/site.webmanifest`. Edit landing page titles, descriptions and shared preview tags in `scripts/metadata.js`, then run `npm run build`. The main site and Skyloop use separate 1200 × 630 JPEG banners. Individual games use their own artwork.

Link to classic games at `/game/<id>/` and published AI games at `/ai-games/play/<id>/`. The legacy `/game/?id=<id>` and `/ai-games/?gameId=<id>` links still work in browsers. Use the new links for social previews because GitHub Pages cannot select HTML by query string. See [AI game sharing](ai-games/README.md).

Submit [the sitemap index](https://gamesp.xyz/sitemap.xml) to search engines. The build also lists its child sitemaps directly in `robots.txt` so crawlers can find them independently. Keep manual crawl rules outside the generated section. Games without descriptions or editorial tips stay playable in the directory and are omitted from the game sitemaps until their content is ready. The build omits modification dates because the catalog has no reliable content revision timestamp.
