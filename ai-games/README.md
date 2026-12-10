# Shared AI games

`/ai-games/index.html` handles the Android app's existing
`/ai-games?gameId=<public-id>` links. GitHub Pages redirects the directory URL
to `/ai-games/`, preserving the query. No app URL change or server rewrite is
required. Publish this directory with the existing GitHub Pages deployment.

The page reads the public `ai_games` document and displays complete,
published games. The share page and library open the exact versioned `playUrl`
advertised for each game. Ordinary games run in an opaque sandbox. Vitreous
Keys AR, Catch The Food and Velocity Vestige each have a separate Cloudflare
origin for their reviewed release. Only those three exact URLs receive camera
delegation. The browser asks the player for permission and processes the video
on the device. Microphone access is disabled. Each open
revalidates publication at the Worker. An unavailable release shows its error
inside the frame. When the URL is absent, the player checks the current
listing again and opens its Firebase files or legacy inline HTML.
The public Firebase configuration is the same one used by `/ai-games/library/`.

`artifact.mjs` validates and downloads bounded published manifests (32 files,
500 KiB per file, 2 MiB total). Legacy `htmlContent` games are supported.
Old `preview.png` / `preview_vN.png` thumbnail caches are skipped, matching the
Android player. Binary game assets remain byte-preserving data URLs.

`memory-player.mjs` packages files into an opaque sandboxed iframe. Relative
scripts, CSS, module imports, and fetch/XHR requests resolve against the
validated in-memory files. Acorn 8.18.0 is vendored with its MIT license to
rewrite JavaScript imports using syntax locations. Closing either player
destroys its frame and resources.

The Firebase player offers temporary in-frame storage for game preferences.
Games that require camera access can use their reviewed Cloudflare release or
the Android app.
This browser player does not emulate Android bridge APIs.

The share page reuses the site's sprite logo, fonts, Skyloop blue accent, and
warm brand details. The Play Store download action appears only when the browser
reports Android through User-Agent Client Hints or its user-agent string.

`player-display.mjs` uses native fullscreen when available. Otherwise, or when
the browser rejects the request, it expands the existing player to the visible
viewport using `100dvh` and safe-area padding. The close and exit controls remain
visible, gameplay is preserved, and leaving expansion restores page scrolling.
This fallback cannot hide Safari's browser toolbar. It does not require camera
permissions or relax the game iframe sandbox.

## Checks

Run the artifact checks with Node.js:

```sh
node --test ai-games/artifact.test.mjs
```

For the browser regression suite, make the `playwright` package available to
Node (or set `PLAYWRIGHT_MODULE` to its absolute module path), and run:

```sh
node ai-games/browser.test.cjs
```

Use `CHROME_PATH` for an existing Chrome executable if Playwright's browser
is not installed. Tests start an ephemeral local server and use public-data
fixtures; they do not write to Firebase. They cover redirect/query retention,
reloads, scripts and dynamic imports, styles, relative JSON reads, sandbox and
storage isolation, closing the player, mobile overflow, legacy games, and errors.
It also covers native fullscreen, simulated unsupported/rejected fullscreen,
viewport rotation, scroll restoration, and Android-only download visibility.

The production Storage CORS policy permits `https://gamesp.xyz`; local origins
may be denied. Test real assets with a production-origin browser route override
that serves local page files, or on the deployed site. Do not broaden the
bucket's CORS policy merely to make localhost work.

Updates must be published through the repository's GitHub Pages deployment.
