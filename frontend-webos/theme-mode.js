(function (root, factory) {
    var api = factory();
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    if (root && root.document) {
        var storage = null;
        try { storage = root.localStorage; } catch (_) {}
        var instance = api.create(storage, root.document);
        root.StremioThemeMode = instance;
        instance.install(root);
    }
}(typeof window !== "undefined" ? window : null, function () {
    "use strict";
    var KEY = "stremio-webos-oled-black";

    function create(storage, document) {
        var state = null;
        function enabled() {
            if (state !== null) return state;
            try { return !!(storage && storage.getItem(KEY) === "1"); } catch (_) { return false; }
        }
        function apply() {
            try {
                if (!document || !document.documentElement || !document.documentElement.classList) return;
                var classes = document.documentElement.classList;
                if (enabled()) classes.add("stremio-oled-black");
                else classes.remove("stremio-oled-black");
            } catch (_) {}
        }
        return {
            isOledBlack: enabled,
            set: function (value) {
                state = !!value;
                try { if (storage) storage.setItem(KEY, value ? "1" : "0"); } catch (_) {}
                apply();
            },
            install: function (win) {
                apply();
                if (win && win.addEventListener) {
                    win.addEventListener("storage", function (event) {
                        if (event.key === KEY) { state = null; apply(); }
                    });
                }
            },
            key: KEY
        };
    }

    return { create: create, key: KEY };
}));
