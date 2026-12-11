"use strict";

const assert = require("assert");
const fs = require("fs");
const EventEmitter = require("events");
const os = require("os");
const path = require("path");
const mdblist = require("../service/mdblist.js");
const crypto = require("crypto");
const vm = require("vm");
const dependencies = require("../ci/dependencies.json");
const qrPath = path.join(__dirname, "../frontend-webos/qrcode-generator.js");
const qrBytes = fs.readFileSync(qrPath);
assert.strictEqual(crypto.createHash("sha256").update(qrBytes).digest("hex"), dependencies.qrcode_generator.sha256);
const qrWindow = {};
qrWindow.window = qrWindow;
vm.runInNewContext(qrBytes.toString("utf8"), qrWindow);
assert.strictEqual(typeof qrWindow.qrcode, "function");
const generatedQr = qrWindow.qrcode(0, "M");
generatedQr.addData("http://192.168.1.2:49173/#0123456789abcdef0123456789abcdef0123456789abcdef", "Byte");
generatedQr.make();
assert.ok(generatedQr.getModuleCount() > 0);

const ratingUi = fs.readFileSync(path.join(__dirname, "../frontend-webos/mdblist-ratings.js"), "utf8");
const settingsUi = fs.readFileSync(path.join(__dirname, "../frontend-webos/mdblist-settings.js"), "utf8");
const ratingCss = fs.readFileSync(path.join(__dirname, "../frontend-webos/theme-overrides.css"), "utf8");
assert.ok(/key\s*===\s*"tomatoes"\s*\?\s*"RT"/.test(ratingUi));
assert.ok(/setAttribute\(\s*"aria-label",\s*label\s*\+\s*" rating "\s*\+\s*value\s*\)/.test(ratingUi));
assert.ok(ratingCss.includes('.mdblist-rating-source[data-source="tomatoes"]::before'));
assert.ok(ratingCss.includes('.mdblist-rating-source[data-source="tmdb"]'));
assert.ok(ratingUi.includes("MutationObserver"), "badges must self-heal when Solid recreates the preview subtree");
assert.ok(ratingUi.includes("imdb-icon-cqAlI"), "meta IMDb badge must be detected to avoid duplication");
assert.ok(ratingUi.includes("metaSources"), "sources already shown by the meta must be skipped");
assert.ok(!/Array\.isArray\(obj\.ratings\)/.test(ratingUi), "meta ratings data that the hero does not render must not suppress MDBList badges");
assert.ok(ratingUi.includes("configuredFalseAt"), "missing key status must be retried, not cached forever");
assert.ok(/rating\.value\s*===\s*null/.test(ratingUi), "null MDBList values must not render as 0");
const ratingsHtml = fs.readFileSync(path.join(__dirname, "../frontend-webos/index.html"), "utf8");
assert.strictEqual(ratingsHtml.split("mdblist-ratings.js?v=3").length - 1, 1, "updated ratings script must load once with a fresh cache key");
assert.ok(settingsUi.includes('input.type = "text"'));
assert.ok(settingsUi.includes('input.setAttribute("inputmode", "text")'));


function fakeRequest(handler, pairing, payload) {
    return new Promise((resolve) => {
        const request = new EventEmitter();
        request.method = "POST";
        request.url = "/key";
        request.headers = {
            origin: "http://127.0.0.1:" + pairing.port,
            host: "127.0.0.1:" + pairing.port,
            "content-type": "application/json",
            "x-pairing-token": pairing.url.split("#")[1]
        };
        const response = {
            headers: {},
            status: 0,
            setHeader(name, value) { this.headers[name] = value; },
            writeHead(status) { this.status = status; },
            end(body) { this.body = body; resolve(this); }
        };
        handler(request, response);
        request.emit("data", Buffer.from(payload));
        request.emit("end");
    });
}

async function main() {
    assert.strictEqual(mdblist.validKey(" fake-test-key "), true);
    assert.strictEqual(mdblist.validKey("bad&key"), false);
    assert.strictEqual(mdblist.validKey(""), false);
    assert.strictEqual(mdblist.validKey("x".repeat(129)), false);
    assert.deepStrictEqual(mdblist.lookupSpec("movie", "tt12345"), { provider: "imdb", media: "movie", id: "tt12345" });
    assert.deepStrictEqual(mdblist.lookupSpec("series", "tmdb:123"), { provider: "tmdb", media: "show", id: "123" });
    assert.strictEqual(mdblist.lookupSpec("movie", "tvdb:123"), null);
    assert.strictEqual(mdblist.lookupSpec("anime", "tt12345").media, "show");
    assert.strictEqual(mdblist.privateIPv4("192.168.1.2"), true);
    assert.strictEqual(mdblist.privateIPv4("8.8.8.8"), false);

    const normalized = mdblist.normalizeRatings({
        score: 88,
        ratings: [
            { source: "imdb", value: 8.4, score: 84 },
            { source: "tomatoes", value: 91 },
            { source: "tomatoesaudience", value: 87 },
            { source: "letterboxd", value: 4.2 },
            { source: "metacritic", value: 101 },
            { source: "unknown", value: 75 },
            { source: "myanimelist", value: 8.6 }
        ]
    });
    assert.deepStrictEqual(normalized, [
        { source: "imdb", value: 8.4, max: 10 },
        { source: "tomatoes", value: 91, max: 100 },
        { source: "popcorn", value: 87, max: 100 },
        { source: "letterboxd", value: 4.2, max: 5 },
        { source: "myanimelist", value: 8.6, max: 10 },
        { source: "mdblist", value: 88, max: 100 }
    ]);

    const aliased = mdblist.normalizeRatings({
        ratings: [
            { source: "rottentomatoes", value: 91 },
            { source: "audiencescore", value: 87 },
            { source: "themoviedb", value: 84 },
            { source: "tomatoes", value: 10 },
            { source: "letterboxd", value: null },
            { source: "metacriticuser", value: null }
        ]
    });
    assert.deepStrictEqual(aliased, [
        { source: "tomatoes", value: 91, max: 100 },
        { source: "popcorn", value: 87, max: 100 },
        { source: "tmdb", value: 84, max: 100 }
    ], "source aliases must normalize and null values must be dropped");

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stremio-mdblist-check-"));
    const keyFile = path.join(dir, "mdblist-key.json");
    let requests = 0;
    let pairingHandler;
    const fakeServer = {
        once: function (_event, _callback) {},
        listen: function (port, _host, callback) { assert.strictEqual(port, 0, "pairing should ask the OS for a free port"); setImmediate(callback); },
        address: function () { return { port: 49173 }; },
        close: function () {}
    };
    const manager = mdblist.createManager({
        keyFile,
        allowLoopbackForTests: true,
        createHttpServer: function (handler) { pairingHandler = handler; return fakeServer; },
        requestRatings: (_spec, key, callback) => {
            requests += 1;
            assert.strictEqual(key, "fake-test-key");
            setImmediate(() => callback(null, normalized));
        }
    });
    try {
        assert.strictEqual(manager.configured(), false);
        assert.strictEqual(manager.setKey("bad&key"), false);
        assert.strictEqual(manager.setKey("fake-test-key"), true);
        assert.strictEqual(fs.statSync(keyFile).mode & 0o777, 0o600);
        await new Promise((resolve, reject) => manager.ratings("movie", "tt12345", (error, result) => {
            if (error) return reject(error);
            assert.strictEqual(result.configured, true);
            assert.deepStrictEqual(result.ratings, normalized);
            resolve();
        }));
        await new Promise((resolve, reject) => manager.ratings("movie", "tt12345", (error, result) => {
            if (error) return reject(error);
            assert.deepStrictEqual(result.ratings, normalized);
            resolve();
        }));
        assert.strictEqual(requests, 1, "ratings should be cached");

        const pairing = await new Promise((resolve, reject) => manager.startPairing((error, result) => error ? reject(error) : resolve(result)));
        const parsed = new URL(pairing.url);
        assert.strictEqual(pairing.port, Number(parsed.port));
        assert.strictEqual(pairing.port, 49173);
        const token = parsed.hash.slice(1);
        assert.strictEqual(token.length, 48);
        assert.ok(pairing.expiresAt > Date.now());
        const payload = JSON.stringify({ key: "phone-test-key" });
        const saved = await fakeRequest(pairingHandler, pairing, payload);
        assert.strictEqual(saved.status, 200);
        assert.strictEqual(manager.configured(), true);
        assert.ok(manager.generation() > pairing.generation);
        const duplicate = await fakeRequest(pairingHandler, pairing, payload);
        assert.strictEqual(duplicate.status, 403, "pairing token must be one-use");
        assert.deepStrictEqual(JSON.parse(fs.readFileSync(keyFile, "utf8")), { key: "phone-test-key" });
        manager.stopPairing();

        manager.clearKey();
        assert.strictEqual(manager.configured(), false);
        assert.strictEqual(fs.existsSync(keyFile), false);
    } finally {
        manager.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }

    console.log("MDBList validation, ratings, cache, storage, and one-time LAN pairing checks passed.");
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
