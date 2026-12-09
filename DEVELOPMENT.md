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
class instead. The observer watches child-list changes only and does not poll.

## Release 1.1.7 notes

- Subtitle WebVTT cues use the bundled Source Sans 3 Medium font (`frontend-webos/SourceSans3-Medium.ttf`).
- The existing subtitle-size control remains unchanged.
- Chromium 68 source-screen styling uses `source-screen-compat.js` instead of CSS `:has()`.
