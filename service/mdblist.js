"use strict";

var fs = require("fs");
var path = require("path");
var os = require("os");
var http = require("http");
var https = require("https");
var crypto = require("crypto");
var PAIRING_TTL_MS = 5 * 60 * 1000;
var MAX_RESPONSE_BYTES = 256 * 1024;

function validKey(value) {
    return typeof value === "string" &&
        value.trim().length > 0 &&
        value.trim().length <= 128 &&
        /^[A-Za-z0-9._~-]+$/.test(value.trim());
}

function lookupSpec(type, id) {
    if (type !== "movie" && type !== "series" && type !== "anime") return null;
    if (typeof id !== "string" || id.length > 25) return null;
    var media = type === "movie" ? "movie" : "show";
    if (/^tt[0-9]+$/.test(id)) return { provider: "imdb", media: media, id: id };
    var match = /^(tmdb|tvdb):([0-9]+)$/.exec(id);
    if (!match) return null;
    if (match[1] === "tvdb" && media !== "show") return null;
    return { provider: match[1], media: media, id: match[2] };
}

function normalizeRatings(payload) {
    var sources = [
        "imdb", "tomatoes", "popcorn", "metacritic", "letterboxd",
        "tmdb", "trakt", "metacriticuser", "myanimelist", "rogerebert", "mdblist"
    ];
    var maxima = {
        imdb: 10, metacriticuser: 10, myanimelist: 10,
        letterboxd: 5, rogerebert: 4
    };
    var output = [];
    var seen = Object.create(null);
    var list = payload && Array.isArray(payload.ratings) ? payload.ratings : [];
    list.forEach(function (item) {
        if (!item || typeof item.source !== "string") return;
        var source = item.source.toLowerCase().replace(/[^a-z]/g, "");
        if (source === "tomatoesaudience" || source === "audience" || source === "audiencescore") source = "popcorn";
        if (source === "mal") source = "myanimelist";
        if (source === "rottentomatoes") source = "tomatoes";
        if (source === "themoviedb") source = "tmdb";
        if (sources.indexOf(source) < 0 || seen[source]) return;
        var raw = source === "mdblist" ? (item.score !== undefined && item.score !== null ? item.score : item.value) : item.value;
        if (raw === null || raw === undefined || raw === "") return;
        var value = typeof raw === "number" ? raw : Number(raw);
        var max = maxima[source] || 100;
        if (!isFinite(value) || value < 0 || value > max) return;
        seen[source] = true;
        output.push({ source: source, value: value, max: max });
    });
    if (!seen.mdblist && payload && typeof payload.score === "number" && isFinite(payload.score) && payload.score >= 0 && payload.score <= 100) {
        output.push({ source: "mdblist", value: payload.score, max: 100 });
    }
    return output;
}

function privateIPv4(address) {
    var parts = String(address || "").split(".").map(Number);
    if (parts.length !== 4 || parts.some(function (part) { return !isFinite(part) || part < 0 || part > 255; })) return false;
    return parts[0] === 10 ||
        (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
        (parts[0] === 192 && parts[1] === 168);
}

function firstPrivateIPv4(interfaces) {
    var names = Object.keys(interfaces || {});
    for (var i = 0; i < names.length; i += 1) {
        var list = interfaces[names[i]] || [];
        for (var j = 0; j < list.length; j += 1) {
            var item = list[j] || {};
            if ((item.family === "IPv4" || item.family === 4) &&
                !item.internal && privateIPv4(item.address)) return item.address;
        }
    }
    return null;
}

function constantTimeEqual(left, right) {
    if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
    var diff = 0;
    for (var i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
    return diff === 0;
}

function apiFetch(spec, key, callback) {
    var requestUrl = "https://api.mdblist.com/" + spec.provider + "/" + spec.media + "/" +
        encodeURIComponent(spec.id) + "/?apikey=" + encodeURIComponent(key);
    var request = https.get(requestUrl, { headers: { Accept: "application/json" } }, function (response) {
        var chunks = [];
        var bytes = 0;
        response.on("data", function (chunk) {
            bytes += chunk.length;
            if (bytes > MAX_RESPONSE_BYTES) {
                request.abort();
                callback(new Error("response_too_large"));
                return;
            }
            chunks.push(chunk);
        });
        response.on("end", function () {
            if (bytes > MAX_RESPONSE_BYTES) return;
            if (response.statusCode === 401 || response.statusCode === 403) return callback(new Error("invalid_api_key"));
            if (response.statusCode === 404) return callback(new Error("title_not_found"));
            if (response.statusCode === 429) return callback(new Error("rate_limited"));
            if (response.statusCode < 200 || response.statusCode >= 300) return callback(new Error("mdblist_unavailable"));
            var data;
            try { data = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
            catch (_) { return callback(new Error("invalid_response")); }
            callback(null, normalizeRatings(data));
        });
    });
    request.setTimeout(10000, function () {
        request.abort();
        callback(new Error("request_timeout"));
    });
    request.on("error", function () { callback(new Error("mdblist_unavailable")); });
}

var PAIR_PAGE = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Save MDBList key</title><style>body{font:18px sans-serif;background:#0f0f0f;color:#fff;margin:2rem}main{max-width:36rem;margin:10vh auto;background:#212121;padding:2rem;border-radius:1rem}input,button{box-sizing:border-box;font:inherit;width:100%;margin:.6rem 0;padding:.9rem;border:0;border-radius:.4rem}input{background:#272727;color:#fff}button{background:#e83d32;color:#fff;font-weight:bold}p{opacity:.8}</style><main><h1>MDBList</h1><p>Paste your API key. It is sent only to your TV on this local network.</p><form id="form"><input id="key" type="password" maxlength="128" autocomplete="off" required aria-label="MDBList API key"><button>Save key</button></form><p id="status" role="status"></p></main><script>(function(){var form=document.getElementById("form"),input=document.getElementById("key"),status=document.getElementById("status"),token=location.hash.slice(1);form.addEventListener("submit",function(event){event.preventDefault();status.textContent="Saving…";fetch("/key",{method:"POST",headers:{"Content-Type":"application/json","X-Pairing-Token":token},body:JSON.stringify({key:input.value})}).then(function(response){return response.json().then(function(body){if(!response.ok)throw new Error(body.error||"Could not save key");return body})}).then(function(){form.style.display="none";status.textContent="Key saved. You can close this page and return to your TV."}).catch(function(error){status.textContent=error.message})})}());</script></html>';

function createManager(options) {
    options = options || {};
    var keyFile = options.keyFile || path.join(__dirname, "mdblist-key.json");
    var now = options.now || Date.now;
    var requestRatings = options.requestRatings || apiFetch;
    var interfaces = options.networkInterfaces || os.networkInterfaces;
    var createHttpServer = options.createHttpServer || http.createServer;
    var cache = Object.create(null);
    var pending = Object.create(null);
    var apiKey = null;
    var keyGeneration = 0;
    var pairing = null;

    try {
        var saved = JSON.parse(fs.readFileSync(keyFile, "utf8"));
        if (saved && validKey(saved.key)) { apiKey = saved.key.trim(); keyGeneration = 1; }
    } catch (_) {}

    function saveKey(value) {
        if (!validKey(value)) return false;
        var key = value.trim();
        var temp = keyFile + ".tmp";
        fs.writeFileSync(temp, JSON.stringify({ key: key }), { mode: 384 });
        try { fs.chmodSync(temp, 384); } catch (_) {}
        fs.renameSync(temp, keyFile);
        apiKey = key;
        keyGeneration += 1;
        cache = Object.create(null);
        pending = Object.create(null);
        return true;
    }

    function clearKey() {
        apiKey = null;
        keyGeneration += 1;
        cache = Object.create(null);
        pending = Object.create(null);
        try { fs.unlinkSync(keyFile); } catch (_) {}
        try { fs.unlinkSync(keyFile + ".tmp"); } catch (_) {}
    }

    function getRatings(type, id, callback) {
        var spec = lookupSpec(type, id);
        if (!spec) return callback(new Error("unsupported_title"));
        if (!apiKey) return callback(null, { configured: false, ratings: [] });
        var cacheKey = spec.media + ":" + spec.provider + ":" + spec.id;
        var hit = cache[cacheKey];
        if (hit && hit.expires > now()) return callback(null, { configured: true, ratings: hit.ratings });
        if (pending[cacheKey]) {
            pending[cacheKey].push(callback);
            return;
        }
        pending[cacheKey] = [callback];
        var usedKey = apiKey;
        requestRatings(spec, usedKey, function (error, ratings) {
            var callbacks = pending[cacheKey] || [];
            delete pending[cacheKey];
            if (!error && apiKey === usedKey) {
                cache[cacheKey] = { expires: now() + 6 * 60 * 60 * 1000, ratings: ratings.slice(0) };
                var keys = Object.keys(cache);
                if (keys.length > 256) delete cache[keys[0]];
            }
            callbacks.forEach(function (done) {
                if (error) done(error);
                else done(null, { configured: apiKey === usedKey, ratings: ratings });
            });
        });
    }

    function stopPairing() {
        if (!pairing) return;
        clearTimeout(pairing.timer);
        var server = pairing.server;
        pairing = null;
        try { server.close(); } catch (_) {}
    }

    function startPairing(callback) {
        stopPairing();
        var ip = options.allowLoopbackForTests ? "127.0.0.1" : firstPrivateIPv4(interfaces());
        if (!ip) return callback(new Error("lan_address_unavailable"));
        var token = crypto.randomBytes(24).toString("hex");
        var used = false;
        var attempts = 0;
        var origin = null;
        var server = createHttpServer(function (request, response) {
            response.setHeader("Cache-Control", "no-store");
            response.setHeader("X-Content-Type-Options", "nosniff");
            response.setHeader("Referrer-Policy", "no-referrer");
            if (request.method === "GET" && request.url === "/") {
                response.setHeader("Content-Type", "text/html; charset=utf-8");
                response.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'");
                return response.end(PAIR_PAGE);
            }
            if (request.method !== "POST" || request.url !== "/key") {
                response.writeHead(404);
                return response.end();
            }
            attempts += 1;
            if (used || attempts > 5 || request.headers.origin !== origin ||
                request.headers.host !== ip + ":" + server.address().port ||
                !constantTimeEqual(request.headers["x-pairing-token"], token) ||
                !/^application\/json(?:;|$)/i.test(request.headers["content-type"] || "")) {
                response.writeHead(403, { "Content-Type": "application/json" });
                return response.end(JSON.stringify({ error: "pairing_expired_or_invalid" }));
            }
            var body = "";
            var bytes = 0;
            request.on("data", function (chunk) {
                bytes += chunk.length;
                if (bytes > 1024) {
                    used = true;
                    response.writeHead(413, { "Content-Type": "application/json" });
                    response.end(JSON.stringify({ error: "request_too_large" }));
                    request.destroy();
                    stopPairing();
                    return;
                }
                body += chunk.toString("utf8");
            });
            request.on("end", function () {
                if (used) return;
                var data;
                try { data = JSON.parse(body); } catch (_) { data = null; }
                if (!data || !saveKey(data.key)) {
                    response.writeHead(400, { "Content-Type": "application/json" });
                    return response.end(JSON.stringify({ error: "invalid_api_key" }));
                }
                used = true;
                response.writeHead(200, { "Content-Type": "application/json" });
                response.end(JSON.stringify({ saved: true }));
                setTimeout(stopPairing, 50);
            });
        });
        pairing = { server: server, token: token, ip: ip, timer: null };
        server.once("error", function () {
            if (pairing && pairing.server === server) stopPairing();
            callback(new Error("pairing_server_unavailable"));
        });
        server.listen(0, ip, function () {
            if (!pairing || pairing.server !== server) return;
            var port = server.address().port;
            origin = "http://" + ip + ":" + port;
            pairing.timer = setTimeout(stopPairing, PAIRING_TTL_MS);
            callback(null, {
                url: origin + "/#" + token,
                expiresAt: now() + PAIRING_TTL_MS,
                generation: keyGeneration,
                port: port
            });
        });
    }

    function json(response, status, value) {
        response.writeHead(status, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff"
        });
        response.end(JSON.stringify(value));
    }

    function readBody(request, callback) {
        var body = "";
        var bytes = 0;
        var settled = false;
        request.on("data", function (chunk) {
            bytes += chunk.length;
            if (bytes > 1024) {
                if (!settled) { settled = true; callback(new Error("request_too_large")); }
                request.destroy();
                return;
            }
            body += chunk.toString("utf8");
        });
        request.on("end", function () {
            if (settled) return;
            settled = true;
            try { callback(null, JSON.parse(body)); }
            catch (_) { callback(new Error("invalid_json")); }
        });
    }

    function handle(request, response, pathname, query) {
        if (pathname === "/mdblist/status" && request.method === "GET") {
            return json(response, 200, { configured: !!apiKey, generation: keyGeneration });
        }
        if (pathname === "/mdblist/key" && request.method === "POST") {
            return readBody(request, function (error, body) {
                if (error) return json(response, 400, { error: error.message });
                if (!saveKey(body && body.key)) return json(response, 400, { error: "invalid_api_key" });
                json(response, 200, { saved: true });
            });
        }
        if (pathname === "/mdblist/key" && request.method === "DELETE") {
            clearKey();
            return json(response, 200, { saved: false });
        }
        if (pathname === "/mdblist/pairing" && request.method === "POST") {
            return startPairing(function (error, result) {
                if (error) return json(response, 503, { error: error.message });
                json(response, 200, result);
            });
        }
        if (pathname === "/mdblist/pairing" && request.method === "DELETE") {
            stopPairing();
            return json(response, 200, { stopped: true });
        }
        if (pathname === "/mdblist/ratings" && request.method === "GET") {
            return getRatings(query.type, query.id, function (error, result) {
                if (error) return json(response, error.message === "unsupported_title" ? 400 : 502, { error: error.message });
                json(response, 200, result);
            });
        }
        json(response, 404, { error: "not_found" });
    }

    return {
        configured: function () { return !!apiKey; },
        generation: function () { return keyGeneration; },
        setKey: saveKey,
        clearKey: clearKey,
        ratings: getRatings,
        startPairing: startPairing,
        stopPairing: stopPairing,
        handle: handle,
        close: stopPairing
    };
}

module.exports = {
    validKey: validKey,
    lookupSpec: lookupSpec,
    normalizeRatings: normalizeRatings,
    privateIPv4: privateIPv4,
    firstPrivateIPv4: firstPrivateIPv4,
    createManager: createManager,
    pairingTtlMs: PAIRING_TTL_MS
};
