(function (root, factory) {
    "use strict";
    var api = factory();
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    if (root) root.StremioAudioPreferences = api;
}(typeof window !== "undefined" ? window : null, function () {
    "use strict";

    var MEMORY_PREFIX = "stremio-webos-track-choice:v1:";
    var ANIME_AUDIO_LANGUAGE_KEY = "stremio-webos-anime-audio-language";
    var MEMORY_TTL = 30 * 24 * 60 * 60 * 1000;
    var LANGUAGE_ALIASES = {
        ara: "ar", chi: "zh", zho: "zh", cze: "cs", ces: "cs", dan: "da",
        dut: "nl", nld: "nl", eng: "en", fin: "fi", fre: "fr", fra: "fr",
        ger: "de", deu: "de", gre: "el", ell: "el", heb: "he", hin: "hi",
        hun: "hu", ita: "it", jpn: "ja", kor: "ko", nor: "no", pol: "pl",
        por: "pt", ron: "ro", rum: "ro", rus: "ru", spa: "es", swe: "sv",
        tur: "tr", ukr: "uk", vie: "vi"
    };

    function ready(meta) {
        return meta && meta.ready ? meta.ready : meta || {};
    }

    function language(value) {
        if (typeof value !== "string") return null;
        value = value.trim();
        return /^[A-Za-z0-9_-]{1,24}$/.test(value) ? value : null;
    }

    function seriesKey(meta) {
        meta = ready(meta);
        var id = meta.id || meta.imdb_id || meta.imdbId || meta._id;
        if (typeof id !== "string" || !id || id.length > 128) return null;
        var type = typeof meta.type === "string" ? meta.type.toLowerCase() : "series";
        return type + ":" + id;
    }

    function isAnime(meta) {
        meta = ready(meta);
        if (String(meta.type || "").toLowerCase() === "anime") return true;
        var genres = Array.isArray(meta.genres) ? meta.genres : [];
        return genres.some(function (genre) {
            return typeof genre === "string" && genre.toLowerCase().replace(/[^a-z]/g, "") === "anime";
        });
    }

    function storageKey(meta, kind) {
        var key = seriesKey(meta);
        if (!key || (kind !== "audio" && kind !== "subtitle")) return null;
        return MEMORY_PREFIX + kind + ":" + encodeURIComponent(key);
    }

    function remember(storage, meta, kind, lang, now) {
        var key = storageKey(meta, kind);
        if (!key || !storage) return false;
        try {
            if (!lang) {
                storage.removeItem(key);
                return true;
            }
            lang = language(lang);
            if (!lang) return false;
            storage.setItem(key, JSON.stringify({ lang: lang, expires: (now || Date.now()) + MEMORY_TTL }));
            return true;
        } catch (_) {
            return false;
        }
    }

    function remembered(storage, meta, kind, now) {
        var key = storageKey(meta, kind);
        if (!key || !storage) return null;
        try {
            var value = JSON.parse(storage.getItem(key) || "null");
            if (!value || !language(value.lang) || !isFinite(value.expires) || value.expires <= (now || Date.now())) {
                storage.removeItem(key);
                return null;
            }
            return value.lang;
        } catch (_) {
            return null;
        }
    }

    function unique(values) {
        var seen = Object.create(null);
        return values.map(language).filter(function (value) {
            if (!value) return false;
            var key = value.toLowerCase();
            if (seen[key]) return false;
            seen[key] = true;
            return true;
        });
    }

    function animeAudioLanguage(storage) {
        if (!storage) return null;
        try {
            return language(storage.getItem(ANIME_AUDIO_LANGUAGE_KEY));
        } catch (_) {
            return null;
        }
    }

    function setAnimeAudioLanguage(storage, code) {
        if (!storage) return false;
        try {
            code = language(code);
            if (!code) storage.removeItem(ANIME_AUDIO_LANGUAGE_KEY);
            else storage.setItem(ANIME_AUDIO_LANGUAGE_KEY, code);
            return true;
        } catch (_) {
            return false;
        }
    }

    function context(storage, meta, settings, now) {
        settings = settings || {};
        var anime = isAnime(meta);
        var manualAudio = remembered(storage, meta, "audio", now);
        var manualSubtitle = remembered(storage, meta, "subtitle", now);
        var animeAudio = anime ? language(settings.animeAudioLanguage) || animeAudioLanguage(storage) : null;
        return {
            seriesKey: seriesKey(meta),
            isAnime: anime,
            manualAudioLanguage: manualAudio,
            manualSubtitleLanguage: manualSubtitle,
            animeAudioLanguage: animeAudio,
            audioLanguages: unique([manualAudio, animeAudio, settings.audioLanguage, settings.secondaryAudioLanguage]),
            subtitleLanguages: unique([manualSubtitle, settings.subtitlesLanguage, settings.secondarySubtitlesLanguage])
        };
    }

    function normalizedLanguage(value) {
        var parts;
        value = language(value);
        if (!value) return "";
        parts = value.toLowerCase().replace(/_/g, "-").split("-");
        value = parts[0];
        return LANGUAGE_ALIASES[value] || value.slice(0, 2);
    }

    function matchTrackIndex(tracks, preferences, getLanguage, skipCommentary) {
        tracks = Array.isArray(tracks) ? tracks : [];
        preferences = Array.isArray(preferences) ? preferences : [preferences];
        getLanguage = typeof getLanguage === "function" ? getLanguage : function (track) { return track && track.lang; };
        for (var p = 0; p < preferences.length; p += 1) {
            var wanted = normalizedLanguage(preferences[p]);
            if (!wanted) continue;
            for (var i = 0; i < tracks.length; i += 1) {
                var track = tracks[i] || {};
                var description = (String(track.label || "") + " " + String(track.kind || "")).toLowerCase();
                if (skipCommentary && /commentary|description|audio desc|director/.test(description)) continue;
                if (normalizedLanguage(getLanguage(track)) === wanted) return i;
            }
        }
        return -1;
    }

    return {
        animeAudioLanguage: animeAudioLanguage,
        setAnimeAudioLanguage: setAnimeAudioLanguage,
        context: context,
        isAnime: isAnime,
        matchTrackIndex: matchTrackIndex,
        remember: remember,
        remembered: remembered,
        seriesKey: seriesKey
    };
}));
