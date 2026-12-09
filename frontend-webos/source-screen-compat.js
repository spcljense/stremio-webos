/*
 * Chromium 68 / webOS 5 compatibility.
 * CSS :has() is not supported by the LG CX browser engine, so mirror the
 * source-view state onto its page container using a lightweight DOM observer.
 */
(function () {
    'use strict';

    var PAGE_SELECTOR = '.page-jI4PO';
    var STREAMS_SELECTOR = '.streams-ky0iI';
    var ACTIVE_CLASS = 'stremio-source-screen';

    function updatePage(page) {
        if (!page || page.nodeType !== 1) return;
        var active = !!page.querySelector(STREAMS_SELECTOR);
        if (page.classList.contains(ACTIVE_CLASS) !== active) {
            page.classList.toggle(ACTIVE_CLASS, active);
        }
    }

    function updateAllPages() {
        var pages = document.querySelectorAll(PAGE_SELECTOR);
        for (var i = 0; i < pages.length; i += 1) updatePage(pages[i]);
    }

    function start() {
        updateAllPages();
        if (!document.documentElement || !window.MutationObserver) return;

        var observer = new MutationObserver(function (mutations) {
            var pagesToUpdate = [];
            for (var i = 0; i < mutations.length; i += 1) {
                var mutation = mutations[i];
                var target = mutation.target;
                if (target.nodeType === 1) {
                    var page = target.closest ? target.closest(PAGE_SELECTOR) : null;
                    if (page && pagesToUpdate.indexOf(page) === -1) pagesToUpdate.push(page);
                }
                for (var j = 0; j < mutation.addedNodes.length; j += 1) {
                    var added = mutation.addedNodes[j];
                    if (added.nodeType !== 1) continue;
                    if (added.matches && added.matches(PAGE_SELECTOR)) {
                        if (pagesToUpdate.indexOf(added) === -1) pagesToUpdate.push(added);
                    }
                    if (added.querySelectorAll) {
                        var nestedPages = added.querySelectorAll(PAGE_SELECTOR);
                        for (var k = 0; k < nestedPages.length; k += 1) {
                            if (pagesToUpdate.indexOf(nestedPages[k]) === -1) pagesToUpdate.push(nestedPages[k]);
                        }
                    }
                }
            }
            if (pagesToUpdate.length) {
                for (var n = 0; n < pagesToUpdate.length; n += 1) updatePage(pagesToUpdate[n]);
            } else {
                updateAllPages();
            }
        });

        observer.observe(document.documentElement, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
}());
