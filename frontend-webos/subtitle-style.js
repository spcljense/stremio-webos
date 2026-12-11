(function (root, factory) {
    var api = factory();
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    if (root && root.document) {
        root.StremioSubtitleStyles = api;
        api.install(root);
    }
}(typeof window !== "undefined" ? window : null, function () {
    "use strict";

    var FONT_SIZE_BY_PERCENT = { 100: 44, 125: 47, 150: 56, 175: 62, 200: 67 };
    var POSITION_FINE_TUNE_KEY = "stremio-webos-subtitle-position-fine-tune";
    var SHADOW_KEY = "stremio-webos-subtitle-shadow";
    var OUTLINE_WIDTH = 2.2;

    function finite(value, fallback) {
        var n = Number(value);
        return isFinite(n) ? n : fallback;
    }

    function subtitlePixels(percent) {
        var key = Math.round(finite(percent, 100));
        return FONT_SIZE_BY_PERCENT[key] || FONT_SIZE_BY_PERCENT[100];
    }

    function fineTunePercent(value) {
        var n = Math.round(finite(value, 0));
        return Math.max(-5, Math.min(5, n));
    }

    function effectiveOffset(baseOffset, fineTune) {
        var base = finite(baseOffset, 0);
        return Math.max(0, Math.min(95, base + fineTunePercent(fineTune)));
    }

    function readLocal(storage, key, fallback) {
        try {
            var value = storage.getItem(key);
            return value === null ? fallback : value;
        } catch (_) {
            return fallback;
        }
    }

    function profileSettings(win) {
        try {
            var profile = JSON.parse(win.localStorage.getItem("profile") || "{}");
            return profile && profile.settings ? profile.settings : {};
        } catch (_) {
            return {};
        }
    }

    function shadowList(shadow, outlineColor) {
        var points = [
            [-OUTLINE_WIDTH, -OUTLINE_WIDTH], [0, -OUTLINE_WIDTH], [OUTLINE_WIDTH, -OUTLINE_WIDTH],
            [-OUTLINE_WIDTH, 0], [OUTLINE_WIDTH, 0],
            [-OUTLINE_WIDTH, OUTLINE_WIDTH], [0, OUTLINE_WIDTH], [OUTLINE_WIDTH, OUTLINE_WIDTH]
        ];
        var values = points.map(function (p) {
            return p[0] + "px " + p[1] + "px 0 " + outlineColor;
        });
        if (shadow === "soft") values.push("1.2px 1.2px 0 rgba(0,0,0,0.42)");
        if (shadow === "strong") values.push("1.8px 1.8px 0 rgba(0,0,0,0.60)");
        return values.join(", ");
    }

    function install(win) {
        var doc = win.document;
        var style = doc.getElementById("stremio-subtitle-style-overrides");
        if (!style) {
            style = doc.createElement("style");
            style.id = "stremio-subtitle-style-overrides";
            (doc.head || doc.documentElement).appendChild(style);
        }

        function selectedShadow() {
            var value = readLocal(win.localStorage, SHADOW_KEY, "off");
            return value === "soft" || value === "strong" ? value : "off";
        }

        function selectedFineTune() {
            return fineTunePercent(readLocal(win.localStorage, POSITION_FINE_TUNE_KEY, "0"));
        }

        function updateCuePositions(settings, fine) {
            var videos = doc.getElementsByTagName("video");
            var totalOffset = effectiveOffset(settings.subtitlesOffset, fine);
            for (var vi = 0; vi < videos.length; vi += 1) {
                var tracks;
                try { tracks = videos[vi].textTracks; } catch (_) { tracks = null; }
                if (!tracks) continue;
                for (var ti = 0; ti < tracks.length; ti += 1) {
                    var track = tracks[ti];
                    if (!track.__stremioSubtitleCueListener) {
                        track.__stremioSubtitleCueListener = true;
                        try { track.addEventListener("cuechange", function () { updateCuePositions(profileSettings(win), selectedFineTune()); }); } catch (_) {}
                    }
                    var cues;
                    try { cues = track.cues; } catch (_) { cues = null; }
                    if (!cues) continue;
                    for (var ci = 0; ci < cues.length; ci += 1) {
                        var cue = cues[ci];
                        try {
                            if (!Object.prototype.hasOwnProperty.call(cue, "__stremioBaseLine")) {
                                cue.__stremioBaseLine = cue.line;
                                cue.__stremioBaseSnap = cue.snapToLines;
                            }
                            var originalLine = cue.__stremioBaseLine;
                            var originalSnap = cue.__stremioBaseSnap;
                            if (totalOffset === 0) {
                                cue.snapToLines = originalSnap;
                                cue.line = originalLine;
                            } else if (originalLine === "auto" || originalLine === null || originalSnap === false) {
                                var baseLine = originalLine === "auto" || originalLine === null ? 90 : finite(originalLine, 90);
                                cue.snapToLines = false;
                                cue.line = Math.max(0, Math.min(100, baseLine - totalOffset));
                            }
                        } catch (_) {}
                    }
                }
            }
        }

        function applyOverlayPosition() {
            var overlay = doc.getElementById("pgs92EmbeddedHtmlSubtitles");
            if (!overlay) return;
            var base = finite(overlay.getAttribute("data-subtitle-base-offset"), 0);
            var bottom = Math.max(0, Math.min(95, effectiveOffset(base, selectedFineTune()) + 3.5));
            overlay.style.bottom = bottom + "%";
        }

        function apply(sizePercent, offsetPercent) {
            var settings = profileSettings(win);
            if (sizePercent !== undefined && sizePercent !== null) settings.subtitlesSize = sizePercent;
            if (offsetPercent !== undefined && offsetPercent !== null) settings.subtitlesOffset = offsetPercent;
            var px = subtitlePixels(settings.subtitlesSize);
            var shadow = selectedShadow();
            var outlineColor = settings.subtitlesOutlineColor;
            if (typeof outlineColor !== "string" || /rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)/i.test(outlineColor)) {
                outlineColor = "rgba(0,0,0,0.85)";
            }
            var textShadow = shadowList(shadow, outlineColor);
            style.textContent =
                "video::cue{font-family:'Source Sans 3',sans-serif!important;font-size:" + px + "px!important;font-weight:400!important;text-shadow:" + textShadow + "!important;}" +
                "#pgs92EmbeddedHtmlSubtitles{font-family:'Source Sans 3',sans-serif!important;font-size:" + px + "px!important;font-weight:400!important;text-shadow:" + textShadow + "!important;}";
            updateCuePositions(settings, selectedFineTune());
            applyOverlayPosition();
        }

        win.__stremioApplySubtitleStyle = apply;
        win.__stremioApplySubtitlePosition = apply;

        function bindVideos() {
            var videos = doc.getElementsByTagName("video");
            for (var i = 0; i < videos.length; i += 1) {
                if (videos[i].__stremioSubtitleEvents) continue;
                videos[i].__stremioSubtitleEvents = true;
                var update = function () { apply(); };
                videos[i].addEventListener("loadedmetadata", update);
                videos[i].addEventListener("loadstart", update);
                try { videos[i].textTracks.addEventListener("addtrack", update); } catch (_) {}
            }
            apply();
        }

        if (win.MutationObserver && doc.documentElement) {
            new win.MutationObserver(bindVideos).observe(doc.documentElement, { childList: true, subtree: true });
        }
        if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", bindVideos);
        else bindVideos();
        win.addEventListener("storage", function () { apply(); });
        apply();
    }

    return {
        subtitlePixels: subtitlePixels,
        fineTunePercent: fineTunePercent,
        effectiveOffset: effectiveOffset,
        shadowList: shadowList,
        install: install,
        positionFineTuneKey: POSITION_FINE_TUNE_KEY,
        shadowKey: SHADOW_KEY
    };
}));
