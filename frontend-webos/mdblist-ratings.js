(function (root) {
  "use strict";
  var pending = Object.create(null);
  var inFlight = Object.create(null);
  var active = [];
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
    var source = sourceKey(rating.source);
    var value = Number(rating.value);
    if (!isFinite(value)) return "";
    var max = maxima[source] || 100;
    if (value < 0 || value > max) return "";
    var places = max === 100 ? 0 : 1;
    return value.toFixed(places) + "/" + max;
  }

  function reportError(error) {
    if (root.console && typeof root.console.error === "function") {
      root.console.error("MDBList ratings update failed:", error);
    }
  }

  function ensureContainer(rootNode) {
    var container = rootNode.querySelector(".mdblist-ratings");
    if (container) return container;
    container = root.document.createElement("div");
    container.className = "mdblist-ratings";
    container.setAttribute("aria-label", "Ratings from MDBList sources");
    var details = rootNode.querySelector(".details-wIL6Y");
    var info = details && details.querySelector(".info-MK7HE");
    if (info && info.parentNode)
      info.parentNode.insertBefore(container, info.nextSibling);
    else if (details) details.appendChild(container);
    return container;
  }

  function render(rootNode, identity, ratings) {
    if (
      !rootNode ||
      rootNode.getAttribute("data-mdblist-key") !==
        identity.type + ":" + identity.id
    )
      return;
    var container = ensureContainer(rootNode);
    container.textContent = "";
    (ratings || []).forEach(function (rating) {
      var key = sourceKey(rating.source);
      var label = labels[key];
      var value = formattedValue(rating);
      if (!label || !value) return;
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
    });
  }

  function hasKey() {
    if (configured !== null) return Promise.resolve(configured);
    if (!statusRequest) {
      statusRequest = root
        .fetch("/mdblist/status", { cache: "no-store" })
        .then(function (response) {
          return response.ok ? response.json() : { configured: false };
        })
        .then(function (data) {
          configured = !!data.configured;
          return configured;
        })
        .catch(function () {
          configured = false;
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
    try {
      rootNode.setAttribute("data-mdblist-key", key);
      var container = ensureContainer(rootNode);
      container.textContent = "";
      if (active.indexOf(rootNode) < 0) active.push(rootNode);
    } catch (error) {
      reportError(error);
      return;
    }

    hasKey()
      .then(function (enabled) {
        if (!enabled || rootNode.getAttribute("data-mdblist-key") !== key)
          return;
        if (pending[key]) {
          render(rootNode, identity, pending[key]);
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
          render(rootNode, identity, ratings);
        });
      })
      .catch(reportError);
  }

  function refreshStatus() {
    configured = null;
    statusRequest = null;
    active = active.filter(function (node) {
      return node && node.isConnected;
    });
    active.forEach(function (node) {
      var key = node.getAttribute("data-mdblist-key") || "";
      var parts = key.split(":");
      var type = parts.shift();
      var id = parts.join(":");
      if (id) update(node, { type: type, id: id }, { type: type, _id: id });
    });
  }

  root.StremioMdblistRatings = {
    update: update,
    refreshStatus: refreshStatus,
    parseIdentity: idFor,
  };
})(window);
