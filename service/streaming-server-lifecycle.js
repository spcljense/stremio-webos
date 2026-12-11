"use strict";
module.exports = function createLazyStarter(start) {
    var state = "idle";
    var waiters = [];

    function finish(error) {
        state = error ? "idle" : "ready";
        var callbacks = waiters;
        waiters = [];
        callbacks.forEach(function (callback) {
            try { callback(error || null); } catch (callbackError) {
                setTimeout(function () { throw callbackError; }, 0);
            }
        });
    }

    return {
        ensure: function (callback) {
            callback = typeof callback === "function" ? callback : function () {};
            if (state === "ready") return callback(null);
            waiters.push(callback);
            if (state === "starting") return;
            state = "starting";
            try { start(finish); } catch (error) { finish(error); }
        },
        state: function () { return state; }
    };
};
