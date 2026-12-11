"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const count = (text, value) => text.split(value).length - 1;
const html = read("frontend-webos/index.html");
const settings = read("frontend-webos/settings.chunk.js");
const player = read("frontend-webos/player.chunk.js");
const main = read("frontend-webos/main.js");
const themeCss = read("frontend-webos/theme-overrides.css");
const layoutCss = read("frontend-webos/layout-overlap-fix.css");

assert.strictEqual(
  count(settings, 'label: "OLED Black"'),
  1,
  "OLED Black must appear once in global settings",
);
assert.strictEqual(
  count(settings, 'label: "MDBList"'),
  1,
  "MDBList must appear once in global settings",
);
assert.strictEqual(
  count(html, 'href="theme-overrides.css?v=3"'),
  1,
  "updated theme stylesheet must load once with a fresh cache key",
);
assert.ok(
  !/item-preview-nq13h\s+\.info-container-iIxop[\s\S]*?background-color/.test(
    themeCss,
  ),
  "preview info must not use the raised card surface",
);
assert.ok(
  /\.item-preview-nq13h\s+\.info-container-iIxop\s*\{[^}]*background:\s*transparent\s*!important/.test(
    layoutCss,
  ),
  "preview description must sit transparently over fanart",
);
assert.strictEqual(
  count(html, 'src="mdblist-settings.js?v=2"'),
  1,
  "updated MDBList UI must load once with a fresh cache key",
);
const modalCss = themeCss.match(/\.mdblist-modal-backdrop\s*\{([\s\S]*?)\}/);
assert.ok(modalCss, "MDBList modal styles must exist");
for (const edge of ["top", "right", "bottom", "left"]) {
  assert.ok(
    new RegExp("\\b" + edge + "\\s*:\\s*0").test(modalCss[1]),
    `modal must set ${edge}: 0 for Chromium 68`,
  );
}
assert.ok(
  !/\binset\s*:/.test(themeCss),
  "avoid unsupported inset shorthand in Chromium 68",
);
assert.ok(
  !/overflow-wrap\s*:\s*anywhere/.test(themeCss),
  "avoid unsupported overflow-wrap:anywhere in Chromium 68",
);
assert.ok(
  /word-wrap\s*:\s*break-word/.test(themeCss),
  "long phone URLs must wrap in Chromium 68",
);
assert.strictEqual(
  count(settings, 'label: "POSITION_FINE_TUNE"'),
  1,
  "global subtitle offset control must appear once",
);
assert.strictEqual(
  count(settings, 'label: "SHADOW"'),
  1,
  "global subtitle shadow control must appear once",
);
assert.strictEqual(
  count(settings, 'label: "Anime audio language"'),
  1,
  "anime language control must appear once",
);
assert.strictEqual(
  count(player, 'label: "POSITION_FINE_TUNE"'),
  1,
  "player subtitle offset control must appear once",
);
assert.strictEqual(
  count(player, 'label: "SHADOW"'),
  1,
  "player subtitle shadow control must appear once",
);
assert.ok(
  settings.includes("onClick: () => window.StremioThemeMode.set(true)"),
);
assert.ok(
  settings.includes(
    "onClick: () => window.StremioMdblistSettings.openManual()",
  ),
);
assert.ok(
  /\(0,\s*x\.q2\)\(i,\s*"press",\s*e\.onPress\)/.test(main),
  "remote OK must reach settings callbacks",
);
assert.ok(
  /i\.\$\$click\s*=\s*\(\)\s*=>\s*\{[\s\S]*?e\.onClick\s*&&\s*e\.onClick\(\)/.test(
    main,
  ),
  "pointer click must reach settings callbacks",
);
assert.ok(
  /D\s*=\s*\{\s*theme:\s*"default",\s*animations:\s*!1,\s*backgroundBlur:\s*!1\s*\}/.test(
    main,
  ),
  "animations must default off for webOS",
);
assert.strictEqual(
  count(main, "window.StremioMdblistRatings.update(k, meta, c())"),
  1,
  "MDBList ratings must be updated once per metadata change",
);

const themeMode = require(path.join(root, "frontend-webos/theme-mode.js"));
const saved = Object.create(null);
const classes = Object.create(null);
const theme = themeMode.create(
  {
    getItem: (key) =>
      Object.prototype.hasOwnProperty.call(saved, key) ? saved[key] : null,
    setItem: (key, value) => {
      saved[key] = value;
    },
  },
  {
    documentElement: {
      classList: {
        add: (name) => {
          classes[name] = true;
        },
        remove: (name) => {
          delete classes[name];
        },
      },
    },
  },
);
const themeOnCode = settings.match(
  /onClick: \(\) => window\.StremioThemeMode\.set\(true\)/,
);
const themeOffCode = settings.match(
  /onClick: \(\) => window\.StremioThemeMode\.set\(false\)/,
);
assert.ok(
  themeOnCode && themeOffCode,
  "both OLED Black choices must have real callbacks",
);
const themeWindow = { StremioThemeMode: theme };
const themeOn = vm.runInNewContext(
  "(" + themeOnCode[0].replace("onClick: ", "") + ")",
  { window: themeWindow },
);
const themeOff = vm.runInNewContext(
  "(" + themeOffCode[0].replace("onClick: ", "") + ")",
  { window: themeWindow },
);
const themePointerChoice = { click: themeOn };
themePointerChoice.click();
assert.strictEqual(
  saved[themeMode.key],
  "1",
  "OLED Black On must persist through its settings callback",
);
assert.strictEqual(
  classes["stremio-oled-black"],
  true,
  "OLED Black On must update the document class immediately",
);
themeOff();
assert.strictEqual(
  saved[themeMode.key],
  "0",
  "OLED Black Off must persist through its settings callback",
);
assert.strictEqual(
  classes["stremio-oled-black"],
  undefined,
  "OLED Black Off must update the document class immediately",
);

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
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  removeChild(child) {
    this.children = this.children.filter((value) => value !== child);
    child.parentNode = null;
  }
  addEventListener(name, listener) {
    (this.listeners[name] || (this.listeners[name] = [])).push(listener);
  }
  dispatch(name, event) {
    (this.listeners[name] || []).forEach((listener) => listener(event || {}));
  }
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
}
const document = {
  activeElement: null,
  createElement: (tag) => new Element(tag, document),
};
document.body = new Element("body", document);
const requests = [];
const timeouts = [];
const intervals = [];
let pairingConfigured = false;
const window = {
  document,
  fetch: (url, options) => {
    options = options || {};
    const method = options.method || "GET";
    requests.push({
      url,
      method,
      body: options.body && JSON.parse(options.body),
    });
    let data = {};
    if (url === "/mdblist/status")
      data = {
        configured: pairingConfigured,
        generation: pairingConfigured ? 1 : 0,
      };
    if (url === "/mdblist/pairing" && method === "POST")
      data = {
        url: "http://192.168.1.2:49173/#0123456789abcdef0123456789abcdef0123456789abcdef",
        port: 49173,
        expiresAt: Date.now() + 300000,
        generation: 0,
      };
    return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
  },
  qrcode: () => ({
    addData() {},
    make() {},
    createDataURL: () => "data:image/png;base64,AA==",
  }),
  setTimeout: (callback) => {
    timeouts.push(callback);
    return timeouts.length;
  },
  clearTimeout() {},
  setInterval: (callback) => {
    intervals.push(callback);
    return intervals.length;
  },
  clearInterval() {},
};
window.window = window;
vm.runInNewContext(read("frontend-webos/mdblist-settings.js"), { window });
function descendants(node) {
  return node.children.reduce(
    (all, child) => all.concat(child, descendants(child)),
    [],
  );
}
function byTag(node, tag) {
  return descendants(node).filter((child) => child.tagName === tag);
}
function byButtonText(node, label) {
  return byTag(node, "BUTTON").find((child) => child.textContent === label);
}
function flush() {
  return new Promise((resolve) => setImmediate(resolve));
}

async function run() {
  const manualCode = settings.match(
    /onClick: \(\) => window\.StremioMdblistSettings\.openManual\(\)/,
  );
  const phoneCode = settings.match(
    /onClick: \(\) => window\.StremioMdblistSettings\.openPhone\(\)/,
  );
  assert.ok(
    manualCode && phoneCode,
    "both MDBList entry methods must have real settings callbacks",
  );
  const openManual = vm.runInNewContext(
    "(" + manualCode[0].replace("onClick: ", "") + ")",
    { window },
  );
  const openPhone = vm.runInNewContext(
    "(" + phoneCode[0].replace("onClick: ", "") + ")",
    { window },
  );
  const manual = openManual();
  const input = byTag(manual, "INPUT")[0];
  const saveButton = byButtonText(manual, "Save key");
  input.value = "fake-test-key";
  const enter = {
    key: "Enter",
    keyCode: 13,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {
      this.propagationStopped = true;
    },
  };
  saveButton.dispatch("keydown", enter);
  if (!enter.defaultPrevented) saveButton.dispatch("click", enter);
  await flush();
  await flush();
  assert.strictEqual(
    enter.defaultPrevented,
    true,
    "Enter must suppress the browser's duplicate native click",
  );
  assert.strictEqual(
    enter.propagationStopped,
    true,
    "modal Enter must not activate the settings row behind it",
  );
  assert.strictEqual(
    requests.filter(
      (request) => request.url === "/mdblist/key" && request.method === "POST",
    ).length,
    1,
    "Enter must save an MDBList key exactly once",
  );

  const pointerManual = openManual();
  byTag(pointerManual, "INPUT")[0].value = "pointer-test-key";
  byButtonText(pointerManual, "Save key").dispatch("click", {});
  await flush();
  await flush();
  assert.strictEqual(
    requests.filter(
      (request) => request.url === "/mdblist/key" && request.method === "POST",
    ).length,
    2,
    "pointer click must save an MDBList key exactly once",
  );

  const phone = openPhone();
  await flush();
  await flush();
  const qr = byTag(phone, "IMG")[0];
  const address = byTag(phone, "P").find(
    (node) => node.className === "mdblist-pairing-address",
  );
  assert.strictEqual(
    qr.src,
    "data:image/png;base64,AA==",
    "phone flow must render a QR code",
  );
  assert.strictEqual(
    address.textContent,
    "http://192.168.1.2:49173/",
    "phone flow must show its dynamic LAN URL without the secret token",
  );
  byButtonText(phone, "Cancel").dispatch("click", {});
  await flush();
  assert.ok(
    requests.some(
      (request) =>
        request.url === "/mdblist/pairing" && request.method === "DELETE",
    ),
    "cancel must stop the temporary pairing server",
  );

  pairingConfigured = false;
  const intervalStart = intervals.length;
  const successfulPhone = openPhone();
  await flush();
  await flush();
  pairingConfigured = true;
  intervals[intervalStart + 1]();
  await flush();
  await flush();
  assert.ok(
    timeouts.length > 0,
    "successful phone pairing must schedule the TV dialog to close",
  );
  timeouts[timeouts.length - 1]();
  assert.strictEqual(
    successfulPhone.parentNode,
    null,
    "TV pairing dialog must close after the phone saves the key",
  );
  await flush();
  assert.ok(
    requests.filter(
      (request) =>
        request.url === "/mdblist/pairing" && request.method === "DELETE",
    ).length > 1,
    "successful pairing must stop the temporary pairing server",
  );
  console.log(
    "Settings UI uniqueness, OLED callbacks, MDBList keyboard/pointer, and phone pairing UI checks passed.",
  );
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
