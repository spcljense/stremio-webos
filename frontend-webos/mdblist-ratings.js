(function (root) {
  "use strict";
  var pending = Object.create(null);
  var inFlight = Object.create(null);
  var states = [];
  var labels = {
    imdb: "IMDb",
    tomatoes: "Rotten Tomatoes",
    popcorn: "Audience",
    metacritic: "Metacritic",
    letterboxd: "Letterboxd",
    tmdb: "TMDb",
    trakt: "Trakt",
    metacriticuser: "Metacritic User",
    myanimelist: "MyAnimeList",
    rogerebert: "Roger Ebert",
    mdblist: "MDBList",
  };
  var maxima = {
    imdb: 10,
    metacriticuser: 10,
    myanimelist: 10,
    letterboxd: 5,
    rogerebert: 4,
  };
  var configured = null;
  var configuredFalseAt = 0;
  var statusRequest = null;

  function idFor(meta, item) {
    meta = meta || {};
    item = item || {};
    var type = meta.type || item.type;
    if (type === "movie") type = "movie";
    else if (type === "series" || type === "anime" || type === "tv")
      type = "series";
    else return null;
    var id = meta.id || meta._id || item._id || item.id || "";
    if (typeof id !== "string" || id.length > 25) return null;
    if (/^tt[0-9]+$/.test(id) || /^(tmdb|tvdb):[0-9]+$/.test(id)) {
      return { type: type, id: id };
    }
    return null;
  }

  function sourceKey(source) {
    return String(source || "")
      .toLowerCase()
      .replace(/[^a-z]/g, "");
  }

  function formattedValue(rating) {
    if (!rating) return "";
    if (
      rating.value === null ||
      rating.value === undefined ||
      rating.value === ""
    )
      return "";
    var source = sourceKey(rating.source);
    var value = Number(rating.value);
    if (!isFinite(value)) return "";
    var max = maxima[source] || 100;
    if (!maxima[source]) {
      var providedMax = Number(rating.max);
      if (isFinite(providedMax) && providedMax > 0) max = providedMax;
    }
    if (value < 0 || value > max) return "";
    var places = max === 100 ? 0 : 1;
    return value.toFixed(places) + "/" + max;
  }

  function reportError(error) {
    if (root.console && typeof root.console.error === "function") {
      root.console.error("MDBList ratings update failed:", error);
    }
  }

  function hasValue(value) {
    return value !== null && value !== undefined && value !== "";
  }

  /*
   * Sources the Stremio meta already displays itself (today: the IMDb icon
   * plus rating rendered from meta.links category "imdb" in the hero info
   * row). MDBList must not duplicate those; it only adds pills for sources
   * the meta does not show. Detected from the meta/item data passed to
   * update() and, as a fallback, from the rendered DOM (.imdb-icon-cqAlI).
   */
  function metaSourceSet(meta, item, rootNode) {
    var set = Object.create(null);
    function scan(obj) {
      if (!obj || typeof obj !== "object") return;
      if (Array.isArray(obj.links)) {
        for (var i = 0; i < obj.links.length; i += 1) {
          var link = obj.links[i] || {};
          if (
            sourceKey(link.category) === "imdb" &&
            hasValue(link.name)
          ) {
            set.imdb = true;
          }
        }
      }
      /* Deliberately do not scan obj.ratings: the hero only renders the
         IMDb link badge, while meta data may carry ratings entries
         (RT/TMDb/Metacritic/...) that are never displayed. Suppressing
         those would hide every MDBList pill except IMDb. */
      if (hasValue(obj.imdbRating) || hasValue(obj.imdb_rating)) {
        set.imdb = true;
      }
    }
    scan(meta);
    scan(item);
    try {
      if (
        rootNode &&
        typeof rootNode.querySelector === "function" &&
        rootNode.querySelector(".imdb-icon-cqAlI")
      ) {
        set.imdb = true;
      }
    } catch (error) {}
    return set;
  }

  function findState(node) {
    for (var i = 0; i < states.length; i += 1) {
      if (states[i].node === node) return states[i];
    }
    return null;
  }

  function getState(node) {
    var state = findState(node);
    if (state) return state;
    state = {
      node: node,
      key: "",
      identity: null,
      meta: null,
      item: null,
      metaSources: Object.create(null),
      ratings: null,
      container: null,
      observer: null,
      renderedForKey: "",
      renderedCount: -1,
    };
    states.push(state);
    return state;
  }

  function nodeContains(ancestor, node) {
    var current = node;
    while (current) {
      if (current === ancestor) return true;
      current = current.parentNode;
    }
    return false;
  }

  function previousElement(node) {
    if (!node) return null;
    if (typeof node.previousElementSibling !== "undefined") {
      return node.previousElementSibling;
    }
    return node.previousSibling;
  }

  function createContainer() {
    var container = root.document.createElement("div");
    container.className = "mdblist-ratings";
    container.setAttribute("aria-label", "Ratings from MDBList sources");
    container.style.display = "none";
    return container;
  }

  /*
   * Desired spot: inside the preview details subtree, directly below the
   * meta info row. That subtree is recreated by Solid during loading fades
   * and hero rotation, so placement alone is not enough -- the observer in
   * ensureObserver() re-inserts the row whenever Solid wipes it. Until the
   * details subtree exists we park the row in the stable info container.
   */
  function desiredPlacement(state) {
    var node = state.node;
    var details = null;
    var info = null;
    var infoContainer = null;
    try {
      details =
        typeof node.querySelector === "function"
          ? node.querySelector(".details-wIL6Y")
          : null;
      info =
        details && typeof details.querySelector === "function"
          ? details.querySelector(".info-MK7HE")
          : null;
      infoContainer =
        typeof node.querySelector === "function"
          ? node.querySelector(".info-container-iIxop")
          : null;
    } catch (error) {}
    if (details && info && info.parentNode === details) {
      return { parent: details, anchor: info };
    }
    if (details) return { parent: details, anchor: null };
    if (infoContainer) return { parent: infoContainer, anchor: null };
    return { parent: node, anchor: null };
  }

  function isCorrectlyPlaced(state) {
    var container = state.container;
    if (!container || !container.parentNode) return false;
    if (!nodeContains(state.node, container)) return false;
    var place = desiredPlacement(state);
    if (!place || container.parentNode !== place.parent) return false;
    if (place.anchor) {
      return previousElement(container) === place.anchor;
    }
    var parent = place.parent;
    var last = null;
    if (typeof parent.lastElementChild !== "undefined") {
      last = parent.lastElementChild;
    } else {
      last = parent.lastChild;
    }
    return !last || last === container;
  }

  function placeContainer(state) {
    if (!state.container) {
      var existing = null;
      try {
        existing =
          typeof state.node.querySelector === "function"
            ? state.node.querySelector(".mdblist-ratings")
            : null;
      } catch (error) {}
      state.container = existing || createContainer();
    }
    if (isCorrectlyPlaced(state)) return true;
    var place = desiredPlacement(state);
    if (!place || !place.parent) return false;
    if (place.anchor && place.anchor.nextSibling) {
      place.parent.insertBefore(state.container, place.anchor.nextSibling);
    } else if (place.anchor) {
      place.parent.appendChild(state.container);
    } else {
      place.parent.appendChild(state.container);
    }
    return true;
  }

  function buildBadges(state) {
    var container = state.container;
    if (!container) return;
    container.textContent = "";
    var seen = Object.create(null);
    var count = 0;
    var metaSources = state.metaSources || Object.create(null);
    (state.ratings || []).forEach(function (rating) {
      var key = sourceKey(rating.source);
      var label = labels[key];
      var value = formattedValue(rating);
      if (!label || !value || seen[key]) return;
      /* Already shown from the meta (e.g. the IMDb badge): do not repeat. */
      if (metaSources[key]) return;
      seen[key] = true;
      var badge = root.document.createElement("span");
      badge.className = "mdblist-rating";
      badge.setAttribute("title", label + " " + value);
      badge.setAttribute("aria-label", label + " rating " + value);
      var source = root.document.createElement("span");
      source.className = "mdblist-rating-source";
      source.setAttribute("data-source", key);
      source.textContent =
        key === "tomatoes"
          ? "RT"
          : key === "popcorn"
            ? "Audience"
            : key === "metacriticuser"
              ? "MC User"
              : key === "myanimelist"
                ? "MAL"
                : label;
      var score = root.document.createElement("span");
      score.className = "mdblist-rating-value";
      score.textContent = value;
      badge.appendChild(source);
      badge.appendChild(score);
      container.appendChild(badge);
      count += 1;
    });
    container.style.display = count ? "" : "none";
    state.renderedForKey = state.key;
    state.renderedCount = count;
  }

  function renderState(state) {
    if (!state || !state.key || !state.node) return;
    try {
      if (
        typeof state.node.getAttribute === "function" &&
        state.node.getAttribute("data-mdblist-key") !== state.key
      ) {
        return;
      }
    } catch (error) {}
    /* The hero may have mounted the meta IMDb badge after update() ran. */
    try {
      if (
        typeof state.node.querySelector === "function" &&
        state.node.querySelector(".imdb-icon-cqAlI")
      ) {
        state.metaSources.imdb = true;
      }
    } catch (error) {}
    if (!placeContainer(state)) return;
    buildBadges(state);
  }

  function clearState(state) {
    state.ratings = null;
    state.renderedForKey = "";
    state.renderedCount = -1;
    if (state.container) {
      state.container.textContent = "";
      state.container.style.display = "none";
    }
  }

  function renderAllForKey(key, ratings) {
    states.forEach(function (state) {
      if (state.key === key) {
        state.ratings = ratings;
        renderState(state);
      }
    });
  }

  function needsRender(state) {
    if (!state.container) return true;
    if (!nodeContains(state.node, state.container)) return true;
    if (!isCorrectlyPlaced(state)) return true;
    if (
      state.ratings &&
      state.renderedForKey === state.key &&
      state.container.childNodes.length !== state.renderedCount
    ) {
      return true;
    }
    return false;
  }

  function removeState(state) {
    if (state.observer) {
      try {
        state.observer.disconnect();
      } catch (error) {}
      state.observer = null;
    }
    states = states.filter(function (entry) {
      return entry !== state;
    });
  }

  function ensureObserver(state) {
    if (state.observer) return;
    if (typeof root.MutationObserver !== "function") return;
    try {
      state.observer = new root.MutationObserver(function () {
        var doc = root.document;
        if (doc && typeof doc.contains === "function") {
          if (!doc.contains(state.node)) {
            removeState(state);
            return;
          }
        }
        if (state.key && needsRender(state)) renderState(state);
      });
      state.observer.observe(state.node, {
        childList: true,
        subtree: true,
      });
    } catch (error) {
      state.observer = null;
    }
  }

  function pruneStates() {
    var doc = root.document;
    if (!doc || typeof doc.contains !== "function") return;
    states.slice().forEach(function (state) {
      if (!doc.contains(state.node)) removeState(state);
    });
  }

  /*
   * Only a positive answer is cached for the session. A missing/unreachable
   * key used to be cached forever, so entering a key later (or a transient
   * status failure at startup) hid the badges until Settings forced a
   * refresh. Now a negative answer is retried after 30 seconds.
   */
  function hasKey() {
    if (configured === true) return Promise.resolve(true);
    if (
      configured === false &&
      Date.now() - configuredFalseAt < 30000
    ) {
      return Promise.resolve(false);
    }
    if (!statusRequest) {
      statusRequest = root
        .fetch("/mdblist/status", { cache: "no-store" })
        .then(function (response) {
          return response.ok ? response.json() : { configured: false };
        })
        .then(function (data) {
          if (data && data.configured) {
            configured = true;
          } else {
            configured = false;
            configuredFalseAt = Date.now();
          }
          return configured;
        })
        .catch(function () {
          configured = false;
          configuredFalseAt = Date.now();
          return false;
        })
        .then(function (value) {
          statusRequest = null;
          return value;
        });
    }
    return statusRequest;
  }

  function update(rootNode, meta, item) {
    if (!rootNode) return;
    var identity = idFor(meta, item);
    if (!identity) return;
    var key = identity.type + ":" + identity.id;
    var state;
    try {
      rootNode.setAttribute("data-mdblist-key", key);
      state = getState(rootNode);
      state.identity = identity;
      state.meta = meta || null;
      state.item = item || null;
      state.key = key;
      state.metaSources = metaSourceSet(meta, item, rootNode);
      if (state.renderedForKey !== key) {
        state.ratings = null;
        state.renderedCount = -1;
      }
      ensureObserver(state);
      placeContainer(state);
    } catch (error) {
      reportError(error);
      return;
    }

    hasKey()
      .then(function (enabled) {
        if (rootNode.getAttribute("data-mdblist-key") !== key) return;
        if (!enabled) {
          clearState(state);
          return;
        }
        if (pending[key]) {
          state.ratings = pending[key];
          renderState(state);
          return;
        }
        if (!inFlight[key]) {
          var query =
            "?type=" +
            encodeURIComponent(identity.type) +
            "&id=" +
            encodeURIComponent(identity.id);
          inFlight[key] = root
            .fetch("/mdblist/ratings" + query, { cache: "no-store" })
            .then(function (response) {
              return response.json().then(function (body) {
                if (!response.ok)
                  throw new Error(body.error || "rating_lookup_failed");
                return body;
              });
            })
            .then(function (body) {
              pending[key] = body.ratings || [];
              delete inFlight[key];
              return pending[key];
            })
            .catch(function () {
              delete inFlight[key];
              return [];
            });
        }
        return inFlight[key].then(function (ratings) {
          if (rootNode.getAttribute("data-mdblist-key") !== key) return;
          renderAllForKey(key, ratings);
        });
      })
      .catch(reportError);
  }

  function refreshStatus() {
    configured = null;
    configuredFalseAt = 0;
    statusRequest = null;
    pruneStates();
    states.slice().forEach(function (state) {
      if (state.identity) {
        update(state.node, state.meta, state.item);
      }
    });
  }

  root.StremioMdblistRatings = {
    update: update,
    refreshStatus: refreshStatus,
    parseIdentity: idFor,
  };
})(window);
