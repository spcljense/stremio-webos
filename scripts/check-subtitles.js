"use strict";
const assert = require("assert");
const styles = require("../frontend-webos/subtitle-style.js");
const ass = require("../service/srt-ass.js");
const sizes = [100, 125, 150, 175, 200];
assert.deepStrictEqual(sizes.map(styles.subtitlePixels), [44, 47, 56, 62, 67]);
assert.deepStrictEqual([-9, -5, -1, 0, 1, 5, 9].map(styles.fineTunePercent), [-5, -5, -1, 0, 1, 5, 5]);
assert.strictEqual(styles.effectiveOffset(10, -5), 5);
assert.strictEqual(styles.effectiveOffset(10, 5), 15);
assert.strictEqual(styles.effectiveOffset(0, -5), 0);
assert.strictEqual(styles.effectiveOffset(95, 5), 95);
assert.ok(styles.shadowList("soft", "black").indexOf("1.2px 1.2px 0 rgba(0,0,0,0.42)") >= 0);
assert.ok(styles.shadowList("strong", "black").indexOf("1.8px 1.8px 0 rgba(0,0,0,0.60)") >= 0);

const header = ass.assHeader(1920, 1080, { sizePercent: 150, shadow: "strong" });
assert.ok(header.includes("Style: Default,Source Sans 3,56,"));
assert.ok(header.includes("&H26000000,&H65000000"));
assert.ok(header.includes(",2.2,1.8,2,360,360,"));

const srt = [
  "1", "00:00:01,000 --> 00:00:04,000",
  "A long sentence begins", "and continues across an authored break", "before ending here."
].join("\n");
const converted = ass.srtToAss(srt, 1920, 1080);
assert.ok(converted.includes(",,A long sentence begins and continues across an authored break before ending here."));
assert.ok(converted.includes(",360,360,"));

const twoLines = [
  "1", "00:00:01,000 --> 00:00:04,000", "First line", "Second line"
].join("\n");
assert.ok(ass.srtToAss(twoLines, 1920, 1080).includes("First line\\NSecond line"));

const speakerCue = [
  "1", "00:00:01,000 --> 00:00:04,000", "First thought", "ALICE:", "Second thought", "[door closes]"
].join("\n");
const speakerAss = ass.srtToAss(speakerCue, 1920, 1080);
assert.ok(speakerAss.includes("First thought\\NALICE: Second thought\\N[door closes]"));

const singingCue = [
  "1", "00:00:01,000 --> 00:00:04,000", "♪ first lyric", "second lyric", "third lyric"
].join("\n");
assert.ok(ass.srtToAss(singingCue, 1920, 1080).includes("♪ first lyric\\Nsecond lyric\\Nthird lyric"));

const index = require("fs").readFileSync(require("path").join(__dirname, "../frontend-webos/index.html"), "utf8");
assert.ok(index.includes("SourceSans3-Regular.ttf"));
assert.ok(index.includes("subtitle-style.js?v=1"));
const settings = require("fs").readFileSync(require("path").join(__dirname, "../frontend-webos/settings.chunk.js"), "utf8");
assert.ok(settings.includes("label: \"Subtitle position fine-tune\""));
assert.ok(!settings.includes("POSITION_FINE_TUNE"));
assert.ok(settings.includes("label: \"SHADOW\""));
const player = require("fs").readFileSync(require("path").join(__dirname, "../frontend-webos/player.chunk.js"), "utf8");
assert.ok(player.includes("label: \"Subtitle position fine-tune\""));
assert.ok(!player.includes("POSITION_FINE_TUNE"));
assert.ok(player.includes("SHADOW"));
assert.ok(player.includes("subtitlesPositionFineTune"));
const themeMode = require("../frontend-webos/theme-mode.js");
const themeClasses = {};
const theme = themeMode.create({ getItem: () => "1", setItem: () => {} }, {
    documentElement: { classList: {
        add: (name) => { themeClasses[name] = true; },
        remove: (name) => { delete themeClasses[name]; }
    } }
});
theme.install();
assert.strictEqual(theme.isOledBlack(), true);
assert.strictEqual(themeClasses["stremio-oled-black"], true);
const themeCss = require("fs").readFileSync(require("path").join(__dirname, "../frontend-webos/theme-overrides.css"), "utf8");
assert.ok(themeCss.includes("#0b0b0b"));
assert.ok(themeCss.includes("#1a1a1a"));
assert.ok(themeCss.includes("#202020"));
assert.ok(themeCss.includes("stremio-oled-black"));
assert.ok(!themeCss.includes("skip-segment-marker"));
const appearanceSettings = require("fs").readFileSync(require("path").join(__dirname, "../frontend-webos/settings.chunk.js"), "utf8");
assert.ok(appearanceSettings.includes("label: \"OLED Black\""));
assert.ok(appearanceSettings.includes("label: \"Enter key with phone (QR)\""));
const main = require("fs").readFileSync(require("path").join(__dirname, "../frontend-webos/main.js"), "utf8");
assert.ok(main.includes("StremioMdblistRatings.update"));
const launch = require("fs").readFileSync(require("path").join(__dirname, "../service/launch.js"), "utf8");
assert.ok(launch.includes("var isMutableAsset = ext === '.js' || ext === '.css' || ext === '.wasm';"));
assert.ok(launch.includes("var cacheControl = isEntry || isMutableAsset ? 'no-cache' : 'max-age=31536000';"));
assert.ok(launch.includes("lazyStreamingServer.ensure"));
assert.ok(launch.includes("require('./server.js')"));
assert.ok(!launch.includes("setImmediate(function() {\n        try {\n            require('./server.js')"));
const createLazy = require("../service/streaming-server-lifecycle.js");
let startCount = 0;
let completeStart;
const lazy = createLazy((done) => { startCount += 1; completeStart = done; });
assert.strictEqual(lazy.state(), "idle");
let completed = 0;
lazy.ensure((err) => { assert.ifError(err); completed += 1; });
lazy.ensure((err) => { assert.ifError(err); completed += 1; });
assert.strictEqual(startCount, 1);
assert.strictEqual(lazy.state(), "starting");
completeStart(null);
assert.strictEqual(completed, 2);
assert.strictEqual(lazy.state(), "ready");
lazy.ensure((err) => { assert.ifError(err); completed += 1; });
assert.strictEqual(completed, 3);
console.log("Subtitle and on-demand streaming-server checks passed.");
