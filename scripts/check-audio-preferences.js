"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const preferences = require("../frontend-webos/audio-preferences.js");

const values = Object.create(null);
const storage = {
    getItem: key => Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null,
    setItem: (key, value) => { values[key] = value; },
    removeItem: key => { delete values[key]; }
};
const anime = { ready: { id: "tt12345", type: "series", genres: ["Drama", "Anime"] } };
const regular = { ready: { id: "tt54321", type: "series", genres: ["Drama"] } };
assert.strictEqual(preferences.isAnime(anime), true);
assert.strictEqual(preferences.isAnime(regular), false);
assert.strictEqual(preferences.seriesKey(anime), "series:tt12345");
assert.strictEqual(preferences.remember(storage, anime, "audio", "jpn", 1000), true);
assert.strictEqual(preferences.remember(storage, anime, "subtitle", "eng", 1000), true);
let context = preferences.context(storage, anime, { animeAudioLanguage: "ja", audioLanguage: "en", subtitlesLanguage: "en" }, 2000);
assert.deepStrictEqual(context.audioLanguages, ["jpn", "ja", "en"]);
assert.deepStrictEqual(context.subtitleLanguages, ["eng", "en"]);
context = preferences.context(storage, regular, { animeAudioLanguage: "ja", audioLanguage: "en" }, 2000);
assert.deepStrictEqual(context.audioLanguages, ["en"]);
assert.strictEqual(context.animeAudioLanguage, null);
assert.strictEqual(preferences.matchTrackIndex([
    { lang: "eng", label: "English commentary" },
    { lang: "eng", label: "English" },
    { lang: "jpn", label: "Japanese" }
], ["jpn", "en"], track => track.lang, true), 2);
assert.strictEqual(preferences.matchTrackIndex([{ lang: "ja-JP" }], ["jpn"], track => track.lang, false), 0);
assert.strictEqual(preferences.remembered(storage, anime, "audio", 1000 + 31 * 24 * 60 * 60 * 1000), null);
assert.strictEqual(preferences.remember(storage, anime, "subtitle", "", 3000), true);
assert.strictEqual(preferences.remembered(storage, anime, "subtitle", 3001), null);

const player = fs.readFileSync(path.join(__dirname, "../frontend-webos/player.chunk.js"), "utf8");
const settings = fs.readFileSync(path.join(__dirname, "../frontend-webos/settings.chunk.js"), "utf8");
const video = fs.readFileSync(path.join(__dirname, "../frontend-webos/video.chunk.js"), "utf8");
assert.ok(player.includes("StremioAudioPreferences.context"));
assert.ok(player.includes("manualSubtitleLanguage"));
assert.ok(settings.includes("Anime audio language"));
assert.ok(settings.includes("animeAudioLanguage"));
assert.ok(video.includes("audioLanguages"));
assert.strictEqual(preferences.setAnimeAudioLanguage(storage, "ja"), true);
assert.strictEqual(preferences.animeAudioLanguage(storage), "ja");
context = preferences.context(storage, anime, { audioLanguage: "en" }, 2000);
assert.deepStrictEqual(context.audioLanguages, ["ja", "en"], "persisted anime language must be used when core settings lack the field (the remembered per-series entry above has already expired)");
context = preferences.context(storage, regular, { audioLanguage: "en" }, 2000);
assert.deepStrictEqual(context.audioLanguages, ["en"], "persisted anime language must not leak into non-anime titles");
assert.strictEqual(preferences.setAnimeAudioLanguage(storage, null), true);
assert.strictEqual(preferences.animeAudioLanguage(storage), null);
assert.ok(settings.includes('localStorage.setItem("stremio-webos-anime-audio-language", t)'), "anime language option must persist to localStorage");
assert.ok(settings.includes('localStorage.removeItem("stremio-webos-anime-audio-language")'), "anime default option must clear the persisted language");

console.log("Anime audio preference and per-series next-episode track tests passed.");
