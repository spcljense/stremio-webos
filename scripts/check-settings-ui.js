"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const count = (text, value) => text.split(value).length - 1;
const html = read("frontend-webos/index.html");
const settings = read("frontend-webos/settings.chunk.js");
const player = read("frontend-webos/player.chunk.js");
const main = read("frontend-webos/main.js");
const themeCss = read("frontend-webos/theme-overrides.css");
const layoutCss = read("frontend-webos/layout-overlap-fix.css");

assert.strictEqual(count(settings, 'label: "OLED Black"'), 1, "OLED Black must appear once in global settings");
assert.strictEqual(count(settings, 'label: "MDBList"'), 1, "MDBList must appear once in global settings");
assert.strictEqual(count(html, 'href="theme-overrides.css?v=5"'), 1, "updated theme stylesheet must load once with a fresh cache key");
assert.strictEqual(count(html, 'src="runtime.js?v=skip-fix-2"'), 1, "runtime must load once with the fresh chunk cache key");
const runtimeJs = read("frontend-webos/runtime.js");
assert.ok(runtimeJs.includes('.chunk.js?v=skip-fix-2'), "lazy chunks must use the fresh cache key so a stale Discover chunk cannot be reused");
assert.ok(!runtimeJs.includes('.chunk.js?v=skip-fix-1'), "old chunk cache key must not remain in runtime");
const discoverChunk = read("frontend-webos/discover.chunk.js");
assert.ok(discoverChunk.includes("(e() || {}).types"), "Discover types must tolerate a missing selectable state");
assert.ok(discoverChunk.includes("(e() || {}).catalogs"), "Discover catalogs must tolerate a missing selectable state");
assert.ok(discoverChunk.includes("(e() || {}).extra"), "Discover extra filters must tolerate a missing selectable state");
assert.ok(/\.settings-jvCLz\s*\{[^}]*background-color:\s*var\(--stremio-menu-surface\)\s*!important/.test(themeCss), "settings root must paint the full-height page inner surface so no black bar shows below the menu panel");
assert.ok(!/\.settings-jvCLz\s+\.menu-wrO8D/.test(themeCss), "settings menu must not be height-forced (bundled scroll columns keep original sizing on Chromium 68)");
assert.ok(!/item-preview-nq13h\s+\.info-container-iIxop[\s\S]*?background-color/.test(themeCss), "preview info must not use the raised card surface");
assert.ok(/\.item-preview-nq13h\s+\.info-container-iIxop\s*\{[^}]*background:\s*transparent\s*!important/.test(layoutCss), "preview description must sit transparently over fanart");
assert.strictEqual(count(html, 'href="layout-overlap-fix.css?v=3"'), 1, "updated layout stylesheet must load once with a fresh cache key");
assert.ok(!html.includes('layout-overlap-fix.css?v=2'), "stale layout stylesheet cache key must not remain");
assert.ok(/\.item-preview-nq13h\s+\.info-container-iIxop\s*\{[^}]*padding:\s*0\s+0\s+0\s+3rem\s*!important/.test(layoutCss), "hero text must keep a gap after the sidebar");
assert.ok(/\.item-preview-nq13h\s+\.info-container-iIxop\s+\.title-Y5wf0\s*\{[^}]*font-size:\s*3rem\s*!important/.test(layoutCss), "hero title must use the reduced font size so longer titles fit");
assert.ok(/\.item-preview-nq13h\s+\.cast-Iq4eA\s*\{[^}]*color:\s*rgba\(255,\s*255,\s*255,\s*0\.88\)\s*!important/.test(layoutCss), "cast text must not use the washed-out bundled colour");
assert.ok(/\.item-preview-nq13h\s+\.cast-Iq4eA\s*\{[^}]*text-shadow:\s*0\s+0\.12rem/.test(layoutCss), "cast text must have a shadow for bright fanart");
assert.strictEqual(count(html, 'src="mdblist-settings.js?v=2"'), 1, "updated MDBList UI must load once with a fresh cache key");
const modalCss = themeCss.match(/\.mdblist-modal-backdrop\s*\{([\s\S]*?)\}/);
assert.ok(modalCss, "MDBList modal styles must exist");
for (const edge of ["top", "right", "bottom", "left"]) {
    assert.ok(new RegExp("\\b" + edge + "\\s*:\\s*0").test(modalCss[1]), `modal must set ${edge}: 0 for Chromium 68`);
}
assert.ok(!/\binset\s*:/.test(themeCss), "avoid unsupported inset shorthand in Chromium 68");
assert.ok(!/overflow-wrap\s*:\s*anywhere/.test(themeCss), "avoid unsupported overflow-wrap:anywhere in Chromium 68");
assert.ok(/word-wrap\s*:\s*break-word/.test(themeCss), "long phone URLs must wrap in Chromium 68");
assert.strictEqual(count(settings, 'label: "Subtitle position fine-tune"'), 1, "global subtitle offset control must appear once");
assert.strictEqual(count(settings, 'label: "POSITION_FINE_TUNE"'), 0, "raw fine-tune label must not be shown in settings");
assert.strictEqual(count(settings, 'label: "SHADOW"'), 1, "global subtitle shadow control must appear once");
assert.strictEqual(count(settings, 'label: "Anime audio language"'), 1, "anime language control must appear once");
assert.strictEqual(count(player, 'label: "Subtitle position fine-tune"'), 1, "player subtitle offset control must appear once");
assert.strictEqual(count(player, 'label: "POSITION_FINE_TUNE"'), 0, "raw fine-tune label must not be shown in the player");
assert.strictEqual(count(player, 'label: "SHADOW"'), 1, "player subtitle shadow control must appear once");
assert.ok(settings.includes('window.StremioThemeMode && window.StremioThemeMode.set(true)'), "OLED Black On must be guarded");
assert.ok(settings.includes('window.StremioThemeMode && window.StremioThemeMode.set(false)'), "OLED Black Off must be guarded");
assert.ok(settings.includes('window.StremioThemeMode && window.StremioThemeMode.isOledBlack()'), "OLED helper must guard StremioThemeMode");
assert.ok(settings.includes('stremioOledBlack = () => {'), "OLED helper must exist");
assert.strictEqual(count(html, 'src="theme-mode.js?v=2"'), 1, "theme-mode must load once with a fresh cache key");
assert.ok(!html.includes('theme-mode.js?v=1'), "stale theme-mode cache key must not remain");
assert.ok(settings.includes('onClick: () => window.StremioMdblistSettings.openManual()'));
assert.ok(main.includes('(0,x.q2)(i,"press",e.onPress)'), "remote OK must reach settings callbacks");
assert.ok(main.includes('i.$$click=()=>{n(),e.onClick&&e.onClick()}'), "pointer click must reach settings callbacks");
assert.ok(main.includes('D={theme:"default",animations:!1,backgroundBlur:!1}'), "animations must default off for webOS");

const themeMode = require(path.join(root, "frontend-webos/theme-mode.js"));
const saved = Object.create(null);
const classes = Object.create(null);
const theme = themeMode.create({
    getItem: key => Object.prototype.hasOwnProperty.call(saved, key) ? saved[key] : null,
    setItem: (key, value) => { saved[key] = value; }
}, { documentElement: { classList: {
    add: name => { classes[name] = true; },
    remove: name => { delete classes[name]; }
} } });
const themeOnCode = settings.match(/onClick: \(\) => \{ try \{ window\.StremioThemeMode && window\.StremioThemeMode\.set\(true\); \} catch \(_\) \{\} stremioRerender\(\); \}/);
const themeOffCode = settings.match(/onClick: \(\) => \{ try \{ window\.StremioThemeMode && window\.StremioThemeMode\.set\(false\); \} catch \(_\) \{\} stremioRerender\(\); \}/);
assert.ok(themeOnCode && themeOffCode, "both OLED Black choices must have real callbacks");
const themeWindow = { StremioThemeMode: theme, stremioRerender: () => {} };
const themeOn = vm.runInNewContext("(" + themeOnCode[0].replace("onClick: ", "") + ")", { window: themeWindow, stremioRerender: () => {} });
const themeOff = vm.runInNewContext("(" + themeOffCode[0].replace("onClick: ", "") + ")", { window: themeWindow, stremioRerender: () => {} });
const themePointerChoice = { click: themeOn };
themePointerChoice.click();
assert.strictEqual(saved[themeMode.key], "1", "OLED Black On must persist through its settings callback");
assert.strictEqual(classes["stremio-oled-black"], true, "OLED Black On must update the document class immediately");
themeOff();
assert.strictEqual(saved[themeMode.key], "0", "OLED Black Off must persist through its settings callback");
assert.strictEqual(classes["stremio-oled-black"], undefined, "OLED Black Off must update the document class immediately");

// Regression: if window.StremioThemeMode is missing (failed/stale script),
// selected()/onClick must not throw inside Solid effects or the press handler.
const oledOffSelected = settings.match(/selected: \(\) => \{ g\.animations\(\); return !stremioOledBlack\(\); \}/);
const oledOnSelected = settings.match(/selected: \(\) => \{ g\.animations\(\); return stremioOledBlack\(\); \}/);
assert.ok(oledOffSelected && oledOnSelected, "OLED selected() must subscribe to the theme signal via the guarded helper");
const oledMissingSandbox = { window: {}, g: { animations: () => false }, stremioOledBlack: () => false, stremioRerender: () => {} };
const oledOffSelMissing = vm.runInNewContext("(" + oledOffSelected[0].replace("selected: ", "") + ")", oledMissingSandbox);
const oledOnSelMissing = vm.runInNewContext("(" + oledOnSelected[0].replace("selected: ", "") + ")", oledMissingSandbox);
assert.strictEqual(oledOffSelMissing(), true, "OLED Off must read selected when StremioThemeMode is missing");
assert.strictEqual(oledOnSelMissing(), false, "OLED On must not read selected when StremioThemeMode is missing");
let oledRerenders = 0;
const oledClickSandbox = { window: {}, stremioRerender: () => { oledRerenders += 1; } };
const oledOnClickMissing = vm.runInNewContext("(" + themeOnCode[0].replace("onClick: ", "") + ")", oledClickSandbox);
oledOnClickMissing();
assert.strictEqual(oledRerenders, 1, "OLED onClick must still re-render when StremioThemeMode is missing");
const oledLiveSandbox = { window: themeWindow, g: { animations: () => false }, stremioOledBlack: () => theme.isOledBlack(), stremioRerender: () => {} };
const oledOnSelLive = vm.runInNewContext("(" + oledOnSelected[0].replace("selected: ", "") + ")", oledLiveSandbox);
assert.strictEqual(oledOnSelLive(), false, "OLED On must not be selected after Off");
themeOn();
assert.strictEqual(oledOnSelLive(), true, "OLED On selected() must reflect persisted state after click");
themeOff();
// POSITION_FINE_TUNE / SHADOW / Anime audio language are webOS-only custom
// options. The Stremio core has no settings fields for them, so
// updateSettings() strips the keys and core state never changes: selected()
// must read localStorage, subscribe to a signal that onClick flips (the theme
// animations signal in Settings, a local revision signal in the Player), and
// the anime language must persist in localStorage for audio-preferences.js.
function customOptionCallback(source, pattern, label) {
    const match = source.match(pattern);
    assert.ok(match, label);
    return match[0].replace(/^(onClick|selected):\s*/, "");
}
function makeCustomOptionSandbox(kind, settingsAccessor) {
    const store = Object.create(null);
    const theme = { value: false };
    const applied = [];
    let revision = 0;
    const sandbox = {
        localStorage: {
            getItem: key => Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null,
            setItem: (key, value) => { store[key] = String(value); },
            removeItem: key => { delete store[key]; }
        },
        b: settingsAccessor,
        p: settingsAccessor,
        v: () => {},
        setStremioCustomOptionRev: value => { revision = value; },
        stremioCustomOptionRev: () => revision,
        stremioRerender: () => {
            const a = theme.value;
            theme.value = !a;
            sandbox.setTimeout(() => { theme.value = a; }, 50);
        },
        stremioAnimeLanguage: () => sandbox.localStorage.getItem("stremio-webos-anime-audio-language"),
        window: { __stremioApplySubtitleStyle: (size, offset) => applied.push([size, offset]) },
        setTimeout: fn => { fn(); return 1; }
    };
    sandbox.g = kind === "settings"
        ? { animations: () => theme.value, setAnimations: value => { theme.value = value; } }
        : () => {};
    return { sandbox, store, applied, revision: () => revision };
}
function bindOption(code, sandbox, argName, argValue) {
    const factory = vm.runInNewContext("(function (" + argName + ") { return (" + code + "); })", sandbox);
    return factory(argValue);
}
const fakeSettings = () => ({ subtitlesSize: 100, subtitlesOffset: 10 });
assert.ok(settings.includes("const stremioRerender = () => {"), "settings must define the localStorage re-render helper");
assert.ok(/const a = g\.animations\(\);\s*g\.setAnimations\(!a\);/.test(settings), "re-render helper must flip the theme animations signal");
const settingsBox = makeCustomOptionSandbox("settings", fakeSettings);
const sFineSelected = bindOption(customOptionCallback(settings, /selected: \(\) => \{ g\.animations\(\); return \(parseInt\(localStorage\.getItem\("stremio-webos-subtitle-position-fine-tune"\) \|\| "0", 10\) \|\| 0\) === e; \}/, "global fine-tune selected() must subscribe to the theme signal and read localStorage"), settingsBox.sandbox, "e", 2);
const sFineClick = bindOption(customOptionCallback(settings, /onClick: \(\) => \{\s*localStorage\.setItem\("stremio-webos-subtitle-position-fine-tune", String\(e\)\);\s*stremioRerender\(\);\s*v\(\{ subtitlesPositionFineTune: e \}\);[\s\S]*?__stremioApplySubtitleStyle\(b\(\)\.subtitlesSize, b\(\)\.subtitlesOffset\);\s*\}/, "global fine-tune onClick must persist, re-render, forward, and apply the style"), settingsBox.sandbox, "e", 2);
assert.strictEqual(sFineSelected(), false, "fine-tune 2% UP must not start selected");
sFineClick();
assert.strictEqual(settingsBox.store["stremio-webos-subtitle-position-fine-tune"], "2", "fine-tune click must persist to localStorage");
assert.strictEqual(settingsBox.sandbox.g.animations(), false, "re-render helper must restore the animations signal");
assert.strictEqual(sFineSelected(), true, "fine-tune selection must move after click");
assert.deepStrictEqual(settingsBox.applied, [[100, 10]], "fine-tune click must re-apply subtitle style");
const sShadowSelected = bindOption(customOptionCallback(settings, /selected: \(\) => \{ g\.animations\(\); return \(localStorage\.getItem\("stremio-webos-subtitle-shadow"\) \|\| "off"\) === e; \}/, "global shadow selected() must subscribe to the theme signal and read localStorage"), settingsBox.sandbox, "e", "soft");
const sShadowClick = bindOption(customOptionCallback(settings, /onClick: \(\) => \{\s*localStorage\.setItem\("stremio-webos-subtitle-shadow", e\);\s*stremioRerender\(\);\s*v\(\{ subtitlesShadow: e \}\);[\s\S]*?\}/, "global shadow onClick must persist and re-render"), settingsBox.sandbox, "e", "soft");
assert.strictEqual(sShadowSelected(), false, "shadow Soft must not start selected");
sShadowClick();
assert.strictEqual(settingsBox.store["stremio-webos-subtitle-shadow"], "soft", "shadow click must persist to localStorage");
assert.strictEqual(sShadowSelected(), true, "shadow selection must move after click");
const sAnimeDefaultSelected = bindOption(customOptionCallback(settings, /selected: \(\) => \{ g\.animations\(\); return !stremioAnimeLanguage\(\); \}/, "anime default selected() must read the persisted localStorage choice"), settingsBox.sandbox, "t", "ja");
const sAnimeSelected = bindOption(customOptionCallback(settings, /selected: \(\) => \{ g\.animations\(\); return stremioAnimeLanguage\(\) === t; \}/, "anime language selected() must read the persisted localStorage choice"), settingsBox.sandbox, "t", "ja");
const sAnimeClick = bindOption(customOptionCallback(settings, /onClick: \(\) => \{\s*try \{ localStorage\.setItem\("stremio-webos-anime-audio-language", t\); \} catch \(_\) \{\}\s*v\(\{ animeAudioLanguage: t \}\);\s*stremioRerender\(\);\s*\}/, "anime language onClick must persist to localStorage"), settingsBox.sandbox, "t", "ja");
const sAnimeDefaultClick = bindOption(customOptionCallback(settings, /onClick: \(\) => \{\s*try \{ localStorage\.removeItem\("stremio-webos-anime-audio-language"\); \} catch \(_\) \{\}\s*v\(\{ animeAudioLanguage: null \}\);\s*stremioRerender\(\);\s*\}/, "anime default onClick must clear the persisted choice"), settingsBox.sandbox, "t", "ja");
assert.strictEqual(sAnimeDefaultSelected(), true, "anime default must start selected");
assert.strictEqual(sAnimeSelected(), false, "anime language must not start selected");
sAnimeClick();
assert.strictEqual(settingsBox.store["stremio-webos-anime-audio-language"], "ja", "anime language click must persist to localStorage");
assert.strictEqual(sAnimeSelected(), true, "anime language selection must stick after click");
assert.strictEqual(sAnimeDefaultSelected(), false, "anime default must deselect after choosing a language");
sAnimeDefaultClick();
assert.strictEqual(sAnimeDefaultSelected(), true, "anime default must reselect after clearing");
assert.ok(player.includes("const stremioCreateSignal = o.n5;"), "player must alias the Solid createSignal export");
assert.ok(player.includes("[stremioCustomOptionRev, setStremioCustomOptionRev] = stremioCreateSignal(0)"), "player options builder must own a revision signal");
const playerBox = makeCustomOptionSandbox("player", fakeSettings);
const pFineSelected = bindOption(customOptionCallback(player, /selected: \(\) => \{ stremioCustomOptionRev\(\); return \(parseInt\(localStorage\.getItem\("stremio-webos-subtitle-position-fine-tune"\) \|\| "0", 10\) \|\| 0\) === e; \}/, "player fine-tune selected() must subscribe to the revision signal"), playerBox.sandbox, "e", -3);
const pFineClick = bindOption(customOptionCallback(player, /onClick: \(\) => \{\s*localStorage\.setItem\("stremio-webos-subtitle-position-fine-tune", String\(e\)\);\s*setStremioCustomOptionRev\(stremioCustomOptionRev\(\) \+ 1\);\s*g\(\{ subtitlesPositionFineTune: e \}\);[\s\S]*?__stremioApplySubtitleStyle\(p\(\)\.subtitlesSize, p\(\)\.subtitlesOffset\);\s*\}/, "player fine-tune onClick must persist, bump the revision signal, and apply the style"), playerBox.sandbox, "e", -3);
assert.strictEqual(pFineSelected(), false, "player fine-tune must not start selected at -3");
const playerRevisionBefore = playerBox.revision();
pFineClick();
assert.strictEqual(playerBox.store["stremio-webos-subtitle-position-fine-tune"], "-3", "player fine-tune click must persist to localStorage");
assert.ok(playerBox.revision() > playerRevisionBefore, "player fine-tune click must bump the revision signal");
assert.strictEqual(pFineSelected(), true, "player fine-tune selection must move after click");
assert.deepStrictEqual(playerBox.applied, [[100, 10]], "player fine-tune click must re-apply subtitle style");
const pShadowSelected = bindOption(customOptionCallback(player, /selected: \(\) => \{ stremioCustomOptionRev\(\); return \(localStorage\.getItem\("stremio-webos-subtitle-shadow"\) \|\| "off"\) === e; \}/, "player shadow selected() must subscribe to the revision signal"), playerBox.sandbox, "e", "strong");
const pShadowClick = bindOption(customOptionCallback(player, /onClick: \(\) => \{\s*localStorage\.setItem\("stremio-webos-subtitle-shadow", e\);\s*setStremioCustomOptionRev\(stremioCustomOptionRev\(\) \+ 1\);\s*g\(\{ subtitlesShadow: e \}\);[\s\S]*?\}/, "player shadow onClick must persist and bump the revision signal"), playerBox.sandbox, "e", "strong");
assert.strictEqual(pShadowSelected(), false, "player shadow Strong must not start selected");
pShadowClick();
assert.strictEqual(playerBox.store["stremio-webos-subtitle-shadow"], "strong", "player shadow click must persist to localStorage");
assert.strictEqual(pShadowSelected(), true, "player shadow selection must move after click");

class Element {
    constructor(tagName, ownerDocument) {
        this.tagName = tagName.toUpperCase();
        this.ownerDocument = ownerDocument;
        this.children = [];
        this.listeners = Object.create(null);
        this.parentNode = null;
        this.value = "";
        this.hidden = false;
        this.disabled = false;
        this.textContent = "";
        this.className = "";
        this.attributes = Object.create(null);
    }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    removeChild(child) { this.children = this.children.filter(value => value !== child); child.parentNode = null; }
    addEventListener(name, listener) { (this.listeners[name] || (this.listeners[name] = [])).push(listener); }
    dispatch(name, event) { (this.listeners[name] || []).forEach(listener => listener(event || {})); }
    setAttribute(name, value) { this.attributes[name] = value; }
    focus() { this.ownerDocument.activeElement = this; }
}
const document = { activeElement: null, createElement: tag => new Element(tag, document) };
document.body = new Element("body", document);
const requests = [];
const window = {
    document,
    fetch: (url, options) => {
        options = options || {};
        const method = options.method || "GET";
        requests.push({ url, method, body: options.body && JSON.parse(options.body) });
        let data = {};
        if (url === "/mdblist/status") data = { configured: false, generation: 0 };
        if (url === "/mdblist/pairing" && method === "POST") data = {
            url: "http://192.168.1.2:49173/#0123456789abcdef0123456789abcdef0123456789abcdef",
            port: 49173,
            expiresAt: Date.now() + 300000,
            generation: 0
        };
        return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
    },
    qrcode: () => ({ addData() {}, make() {}, createDataURL: () => "data:image/png;base64,AA==" }),
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 2,
    clearInterval() {}
};
window.window = window;
vm.runInNewContext(read("frontend-webos/mdblist-settings.js"), { window });
function descendants(node) { return node.children.reduce((all, child) => all.concat(child, descendants(child)), []); }
function byTag(node, tag) { return descendants(node).filter(child => child.tagName === tag); }
function byButtonText(node, label) { return byTag(node, "BUTTON").find(child => child.textContent === label); }
function flush() { return new Promise(resolve => setImmediate(resolve)); }

async function run() {
    const manualCode = settings.match(/onClick: \(\) => window\.StremioMdblistSettings\.openManual\(\)/);
    const phoneCode = settings.match(/onClick: \(\) => window\.StremioMdblistSettings\.openPhone\(\)/);
    assert.ok(manualCode && phoneCode, "both MDBList entry methods must have real settings callbacks");
    const openManual = vm.runInNewContext("(" + manualCode[0].replace("onClick: ", "") + ")", { window });
    const openPhone = vm.runInNewContext("(" + phoneCode[0].replace("onClick: ", "") + ")", { window });
    const manual = openManual();
    const input = byTag(manual, "INPUT")[0];
    const saveButton = byButtonText(manual, "Save key");
    input.value = "fake-test-key";
    const enter = {
        key: "Enter", keyCode: 13, defaultPrevented: false, propagationStopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.propagationStopped = true; }
    };
    saveButton.dispatch("keydown", enter);
    if (!enter.defaultPrevented) saveButton.dispatch("click", enter);
    await flush();
    await flush();
    assert.strictEqual(enter.defaultPrevented, true, "Enter must suppress the browser's duplicate native click");
    assert.strictEqual(enter.propagationStopped, true, "modal Enter must not activate the settings row behind it");
    assert.strictEqual(requests.filter(request => request.url === "/mdblist/key" && request.method === "POST").length, 1,
        "Enter must save an MDBList key exactly once");

    const pointerManual = openManual();
    byTag(pointerManual, "INPUT")[0].value = "pointer-test-key";
    byButtonText(pointerManual, "Save key").dispatch("click", {});
    await flush();
    await flush();
    assert.strictEqual(requests.filter(request => request.url === "/mdblist/key" && request.method === "POST").length, 2,
        "pointer click must save an MDBList key exactly once");

    const phone = openPhone();
    await flush();
    await flush();
    const qr = byTag(phone, "IMG")[0];
    const address = byTag(phone, "P").find(node => node.className === "mdblist-pairing-address");
    assert.strictEqual(qr.src, "data:image/png;base64,AA==", "phone flow must render a QR code");
    assert.strictEqual(address.textContent, "http://192.168.1.2:49173/", "phone flow must show its dynamic LAN URL without the secret token");
    byButtonText(phone, "Cancel").dispatch("click", {});
    await flush();
    assert.ok(requests.some(request => request.url === "/mdblist/pairing" && request.method === "DELETE"),
        "cancel must stop the temporary pairing server");
    console.log("Settings UI uniqueness, OLED callbacks, MDBList keyboard/pointer, and phone pairing UI checks passed.");
}

run().catch(error => { console.error(error); process.exitCode = 1; });
