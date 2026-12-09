(function () {
  'use strict';

  var pending = false;

  function relayout() {
    pending = false;
    var el = document.querySelector('[nav-id]');
    if (el) {
      el.setAttribute('nav-id', el.getAttribute('nav-id'));
    }
  }

  function scheduleRelayout() {
    if (pending) return;
    pending = true;
    setTimeout(relayout, 50);
    setTimeout(relayout, 180);
    setTimeout(relayout, 500);
  }

  function start() {
    if (!document.documentElement || !window.MutationObserver) return;

    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        if (mutations[i].type === 'childList') {
          scheduleRelayout();
          break;
        }
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class']
    });

    window.addEventListener('resize', scheduleRelayout);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
}());
