# Shared AI games

Share `https://gamesp.xyz/ai-games/play/<public-id>/`. Each published game has
an HTML page with the title, description and screenshot embedded before any
JavaScript runs. Use `sharePath(id)` from `share-link.mjs` to select a working
link. The library, player and reviews use this helper.

The old Android links at `/ai-games?gameId=<public-id>` still open the player.
The browser switches to the game-specific address once it verifies the game
and the page exists in the published index. An unfurler that receives the old
link directly can only see the generic Skyloop artwork. New games use this
fallback until the next successful refresh and deployment.

The hourly Build Game Pages workflow projects only titles, descriptions,
screenshot references, categories, creation dates and publication flags from
the public Firestore query. It stores dates as release days.
`scripts/sync-ai-games.js` saves the preview fields without download tokens.
`scripts/build-ai-games.js` renders `play/<id>/index.html` from the shared
player shell, refreshes the share ID list and removes withdrawn pages.
Use the full workflow dispatch for an immediate refresh. A withdrawn preview
may remain visible until the next build or in a social platform's cache.
The player always rechecks publication before making the game playable.

## Browsing the library

The library opens in Fresh order. The public `listAiGames` feed provides
ordered pages for Fresh and Most Played, plus a separate relevance ranking
for Popular Now. The existing `?sort=popular`, `?sort=latest` and
`?sort=rating` links still work with `q` and `cat`. On an initial connection
failure the library can use the published Firestore listing. Later pages
retry the same cursor.

The public `getAiGameShowcase` selections take priority over Just Built,
Popular Now and the remaining Fresh results. The library shows recent games
under New while Featured is empty or unavailable. A slow response never
blocks browsing. The carousel supports swiping, arrow keys and a pause
button. Automatic rotation is off when reduced motion is requested.

## Playing a game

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

## Progress in this browser

Sundial GT, Skywake, Pocket Kaiju, Blackwater, Gravity Rushdown, Tiny World,
Voltbreak, Abysslight, Ironbloom, Emberwild, Orbit Blitz, Stormback and Overtide keep
their checkpoints, unlocks, records and preferences in this browser profile
on `gamesp.xyz`. The library and direct links use the same save for a game.
Closing the browser or updating a game preserves that save. Clearing site
data removes it. A shared browser profile also shares the save. Private
browsing or blocked storage can limit it to the current session.

The portal never uploads this progress or associates it with a user account.
Submitting a guest score is a separate, optional action.

`browser-save.mjs` binds a storage slot to the public ID of a validated
release frame. Only the thirteen listed titles can request a slot. Their entry
modules transfer a MessagePort to the portal before reading game state.
The portal checks the exact sandbox window, including the single nested game
inside the score player. A game can read only its own initial record and
send bounded JSON snapshots. The host chooses the storage key. No game
can enumerate, read or clear the portal's other storage through the port.
An older tab stops saving if another tab changed or cleared its copy.

Progress is sent at game checkpoints. Closing the player gives it a final
opportunity to save. Reloads and browser exits rely on the latest checkpoint.
Sundial GT stores its postcards with the driver’s records, paint and settings.
The racing game can save up to 524,288 characters, including 11 postcard thumbnails.
Voltbreak can store 1,048,576 characters. When space runs low it keeps campaign
progress and discards older ghost replays first. Abysslight, Ironbloom, Emberwild
and Orbit Blitz can each save up to 65,536 characters.

Stormback keeps the campaign and Quick Ride in one slot of up to 262,144
characters. If space runs low, it drops optional ghost traces before any
beacons, equipment, medals or scores.

Overtide stores the parked car, campaign, settings and one timed ghost in up
to 65,536 characters. If a new ghost is too large, the game still saves the
other progress and keeps the prior ghost.

These seven games save to localStorage. A forced browser stop on
Android can leave an earlier version on disk even after a successful write.
Where available, the portal records the latest checkpoint in a strict
IndexedDB transaction in the same browser profile. It can repair a missing
save or a known earlier version before the game starts. It leaves an
unrecognized localStorage record alone. The checkpoint contains one save
per game and up to 32 signatures of previous values. It never leaves the
device. Clearing site data removes both copies. With IndexedDB unavailable,
localStorage continues to work on its own. Compact player controls show
warnings when storage is full, blocked or changed in another tab.
Other games and the legacy Firebase fallback retain temporary in-frame storage.
Neither camera access nor the sandbox permissions change.

## Display and device support

Games that require camera access can use their reviewed Cloudflare release or
the Android app.
This browser player does not emulate Android bridge APIs.

The share page reuses the static controller and Skyloop Studio palette. The Play Store download action appears only when the browser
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
The suite also runs `browser-save.test.cjs` for reloads, new releases,
leaderboard frames, save isolation, quota errors, denied access and two tabs.
It also covers native fullscreen, simulated unsupported/rejected fullscreen,
viewport rotation, scroll restoration, and Android-only download visibility.

The production Storage CORS policy permits `https://gamesp.xyz`; local origins
may be denied. Test real assets with a production-origin browser route override
that serves local page files, or on the deployed site. Do not broaden the
bucket's CORS policy merely to make localhost work.

Updates must be published through the repository's GitHub Pages deployment.
