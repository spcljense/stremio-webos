# Stremio webOS

Custom Stremio app for LG webOS TVs. Uses a locally maintained webOS-only Stremio Theater v1.9.2 frontend with the official Stremio streaming server.

## Important: Build artifacts

Several files are **downloaded/generated at build time** and will not exist in a fresh clone:

- `service/server.js` — downloaded from `dl.strem.io` (Stremio streaming server, webOS build) and patched for larger remote-stream buffering
- `service/www/` — built from Vidaa frontend tarball + patches

Run `make build` to generate these before inspecting or modifying them.

## Structure

```
app/                  # webOS app shell — starts service, redirects to http://127.0.0.1:<dynamic-port>
  appinfo.json        # webOS app manifest (id: io.strem.tv)
  index.html          # Starts server via Luna, polls :8080, redirects when ready
  services.json       # Links to server service
  icon.png

service/              # webOS service
  launch.js           # Entry point: serves www/ on an OS-assigned loopback port, proxies API to streaming server on :11470
  index.html          # Theater entry point for webOS (sets __STREMIO_SERVER_URL__ to :8080)
  package.json        # Service manifest (main: launch.js)
  services.json       # Luna service registration
  server.js           # [downloaded] Official Stremio streaming server
  www/                # [built] Vidaa frontend + patches applied

patches/              # Patches applied to Vidaa frontend files during build
  video.chunk.js.patch
```

## How it works

1. `make build` downloads the Vidaa frontend (pinned to a specific commit) and Stremio server, copies frontend files into `service/www/`, applies patches
2. `make deploy` packages the IPK via `ares-package` and installs via `ares-install`
3. On launch: `app/index.html` starts the server service via Luna, polls `a dynamically assigned loopback port` with an `<img>` load, redirects when ready
4. `service/launch.js` serves the Theater frontend on `a dynamically assigned loopback port` and proxies all non-static requests to the streaming server on `:11470`

The proxy exists because the app loads from `file://` which cannot XHR/fetch to `http://` origins (CORS restriction on webOS Chrome 68). Serving everything from `a dynamically assigned loopback port` makes all requests same-origin.

## Patches

Patches in `patches/` are applied to Vidaa frontend files during `make build`. They are unified diffs against the pinned Vidaa commit. The Stremio server compatibility patch in `scripts/patch-server.js` is applied to the downloaded server bundle during the same build.

### video.chunk.js.patch

Adds an `addtrack` event handler to the WebOsVideo player's `<video>` element. This:

1. **Builds the audio track list from the native `audioTracks` API** — the native API returns tracks in Luna's internal order, so `selectTrack` indices match correctly (the original code used `getTracksData` from the streaming server which returns tracks in ffprobe order — a different order)
2. **Enriches track labels** from the streaming server's `/tracks/` endpoint when available
3. **Auto-selects the preferred audio language** from the user's Stremio profile settings (`profile.settings.audioLanguage`)

## Regression checks

`make package` runs the focused subtitle, MDBList, anime-audio, server-patch, and settings-UI checks before creating the IPK. To run the application-level checks alone, use:

```sh
make check-subtitles check-mdblist check-audio-preferences check-settings-ui
```

The settings-UI check guards against duplicate global options, verifies OLED Black applies immediately, and exercises the MDBList TV-key and phone-pairing interactions with pointer and Enter events.

## Deploy

Requires `@webosose/ares-cli` (install with `npm i -g @webosose/ares-cli`, needs Node 20 for SSH compatibility). The TV must be configured as device `tv` in ares (`ares-setup-device`).

```sh
make deploy    # build + package + install + launch
make build     # download dependencies + build service/www/
make package   # build + create IPK
make restart   # close + relaunch on TV
make clean     # remove all build artifacts
```


### Legacy webOS CSS compatibility

LG webOS 5 uses Chromium 68, which does not support the CSS `:has()` relational
pseudo-class. Do not use `:has()` in the shipped frontend. For the compact source
selection layout, `source-screen-compat.js` mirrors the presence of the streams
container onto the page root as `stremio-source-screen`; `index.html` styles that
class instead. The observer watches child-list changes only and does not poll. The same Chromium 68 check forbids CSS `inset` and
`overflow-wrap: anywhere`; use explicit edge offsets and `word-wrap: break-word`.

## Release 1.1.7 notes

- Subtitle text uses bundled Source Sans 3 Regular (`frontend-webos/SourceSans3-Regular.ttf`, weight 400).
- The 100/125/150/175/200% size picks map to 44/47/56/62/67 px. Keep the 2.2 px outline and Off/Soft 1.2 px/Strong 1.8 px shadow values in `subtitle-style.js` and `srt-ass.js`.
- Vertical position fine tuning ranges from 5% down to 5% up in 1% steps. Native hardware subtitle positioning remains limited to the platform API steps; exact adjustment applies to browser cues and the app-rendered overlay.
- Cue handling follows Native: 1200 px wrap width on a 1920 px canvas; only fragmented prose cues are reflowed, while one/two-line cues, speaker changes, music, and marked captions are preserved.
- Chromium 68 source-screen styling uses `source-screen-compat.js` instead of CSS `:has()`.

- Streaming server runs in Auto mode: the static app and subtitle proxy start first; the heavy Stremio server is loaded only when a request is forwarded to port 11470.

## Reproducible FFmpeg build

See docs/ffmpeg-build.md for the pinned FFmpeg 7.1.6 source build, the independently downloaded webOS NDK, ARMv7 remux-only profile, and the host tool requirements.

## Dark appearance and MDBList ratings

- The default app surfaces use #0f0f0f for the main background, #212121 for menus and dialogs, and #272727 for raised controls and cards. OLED Black changes the app background to #000000; video letterboxing stays black in either mode.
- The appearance rules are loaded by frontend-webos/index.html, so the player, source selection, library, and later-loaded chunks share the same palette. Focus accents and intro/outro timeline colors remain unchanged.
- MDBList is optional. Its key is stored locally in the webOS service data file and is ignored by Git. Ratings are requested only after a title has a supported public ID; requests are cached by the local service for six hours.
- Enter the key with the LG text keyboard or open the one-time phone page from Settings > MDBList. The temporary server binds to one private LAN address and an OS-selected free port, uses a random one-use token, accepts a bounded key payload, and closes after success or five minutes.
- The phone pairing page sends the key only to the TV over the local network. The TV service sends the key and public title ID to api.mdblist.com over HTTPS. No title or key is written to app logs.

## Episode audio and subtitle carry-over

- Anime audio has a separate language preference. The app applies it only when Stremio metadata marks the title as Anime or includes the Anime genre; otherwise the normal audio language applies.
- Manual audio and subtitle track choices are remembered per series for 30 days and carried to following episodes. If a selected audio language is unavailable, the anime preference and then the normal audio preference are tried.
