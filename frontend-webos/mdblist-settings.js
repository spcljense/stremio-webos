(function (root) {
  "use strict";
  var dialog = null;
  var pairingPoll = null;
  var countdown = null;
  var activePairing = false;

  function request(path, method, body) {
    return root
      .fetch(path, {
        method: method || "GET",
        headers:
          body === undefined ? {} : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
      })
      .then(function (response) {
        return response.json().then(function (data) {
          if (!response.ok) throw new Error(data.error || "Request failed");
          return data;
        });
      });
  }

  function button(label, action, className) {
    var node = root.document.createElement("button");
    node.type = "button";
    node.className =
      "mdblist-modal-button" + (className ? " " + className : "");
    node.textContent = label;
    node.addEventListener("click", action);
    node.addEventListener("keydown", function (event) {
      var code = event.keyCode || event.which;
      if (
        event.key === "Enter" ||
        code === 13 ||
        code === 29443 ||
        code === 65376
      ) {
        event.preventDefault();
        event.stopPropagation();
        action();
      }
    });
    return node;
  }

  function stopPairing() {
    activePairing = false;
    if (pairingPoll) root.clearInterval(pairingPoll);
    if (countdown) root.clearInterval(countdown);
    pairingPoll = null;
    countdown = null;
    request("/mdblist/pairing", "DELETE").catch(function () {});
  }

  function close() {
    stopPairing();
    if (dialog && dialog.parentNode) dialog.parentNode.removeChild(dialog);
    dialog = null;
  }

  function show(title) {
    close();
    dialog = root.document.createElement("div");
    dialog.className = "mdblist-modal-backdrop";
    dialog.setAttribute("role", "presentation");
    var panel = root.document.createElement("section");
    panel.className = "mdblist-modal";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    var heading = root.document.createElement("h2");
    heading.textContent = title;
    panel.appendChild(heading);
    var body = root.document.createElement("div");
    body.className = "mdblist-modal-body";
    panel.appendChild(body);
    dialog.appendChild(panel);
    root.document.body.appendChild(dialog);
    return { body: body, panel: panel };
  }

  function statusMessage(target, text, isError) {
    target.textContent = text;
    target.className = "mdblist-modal-status" + (isError ? " error" : "");
  }

  function openManual() {
    var ui = show("MDBList API key");
    var manualDialog = dialog;
    var note = root.document.createElement("p");
    note.textContent =
      "Enter your key with the LG on-screen keyboard. It is stored locally on this TV.";
    ui.body.appendChild(note);
    var input = root.document.createElement("input");
    input.type = "text";
    input.maxLength = 128;
    input.autocomplete = "off";
    input.autocapitalize = "off";
    input.setAttribute("inputmode", "text");
    input.setAttribute("enterkeyhint", "done");
    input.spellcheck = false;
    input.className = "mdblist-key-input";
    input.setAttribute("aria-label", "MDBList API key");
    input.placeholder = "MDBList API key";
    ui.body.appendChild(input);
    var status = root.document.createElement("p");
    status.className = "mdblist-modal-status";
    ui.body.appendChild(status);
    var actions = root.document.createElement("div");
    actions.className = "mdblist-modal-actions";
    var save = button(
      "Save key",
      function () {
        if (!input.value)
          return statusMessage(status, "Enter an API key first.", true);
        save.disabled = true;
        request("/mdblist/key", "POST", { key: input.value })
          .then(function () {
            input.value = "";
            if (root.StremioMdblistRatings)
              root.StremioMdblistRatings.refreshStatus();
            statusMessage(status, "Key saved on this TV.", false);
            root.setTimeout(function () {
              if (dialog === manualDialog) close();
            }, 900);
          })
          .catch(function (error) {
            statusMessage(
              status,
              error.message === "invalid_api_key"
                ? "The key format is invalid."
                : "Could not save the key.",
              true,
            );
          })
          .then(function () {
            save.disabled = false;
          });
      },
      "primary",
    );
    var remove = button("Remove saved key", function () {
      request("/mdblist/key", "DELETE")
        .then(function () {
          if (root.StremioMdblistRatings)
            root.StremioMdblistRatings.refreshStatus();
          statusMessage(status, "Saved key removed.", false);
        })
        .catch(function () {
          statusMessage(status, "Could not remove the key.", true);
        });
    });
    var cancel = button("Cancel", close);
    actions.appendChild(save);
    actions.appendChild(remove);
    actions.appendChild(cancel);
    ui.body.appendChild(actions);
    input.addEventListener("keydown", function (event) {
      var code = event.keyCode || event.which;
      if (
        event.key === "Enter" ||
        code === 13 ||
        code === 29443 ||
        code === 65376
      ) {
        event.preventDefault();
        event.stopPropagation();
        save.click();
      }
    });
    input.focus();
    request("/mdblist/status", "GET")
      .then(function (data) {
        remove.hidden = !data.configured;
      })
      .catch(function () {
        remove.hidden = true;
      });
    return dialog;
  }

  function openPhone() {
    var ui = show("Enter key with your phone");
    var phoneDialog = dialog;
    var note = root.document.createElement("p");
    note.textContent =
      "Scan this code while your phone is on the same local network. The one-time link expires after five minutes.";
    ui.body.appendChild(note);
    var qr = root.document.createElement("img");
    qr.className = "mdblist-qr";
    qr.alt = "Temporary MDBList key entry link";
    ui.body.appendChild(qr);
    var address = root.document.createElement("p");
    address.className = "mdblist-pairing-address";
    ui.body.appendChild(address);
    var status = root.document.createElement("p");
    status.className = "mdblist-modal-status";
    status.textContent = "Starting temporary local page…";
    ui.body.appendChild(status);
    var actions = root.document.createElement("div");
    actions.className = "mdblist-modal-actions";
    actions.appendChild(button("Cancel", close));
    ui.body.appendChild(actions);

    request("/mdblist/pairing", "POST")
      .then(function (pair) {
        if (!dialog || !root.qrcode) throw new Error("qr_unavailable");
        var generator = root.qrcode(0, "M");
        generator.addData(pair.url, "Byte");
        generator.make();
        qr.src = generator.createDataURL(7, 4);
        address.textContent = pair.url.replace(/#.*$/, "");
        statusMessage(
          status,
          "Open the link on your phone and paste the key.",
          false,
        );
        activePairing = true;
        var tick = function () {
          var seconds = Math.max(
            0,
            Math.ceil((pair.expiresAt - Date.now()) / 1000),
          );
          if (!seconds) {
            statusMessage(
              status,
              "This link expired. Close this window and start again.",
              true,
            );
            stopPairing();
            return;
          }
          statusMessage(
            status,
            "Link expires in " + seconds + " seconds.",
            false,
          );
        };
        tick();
        countdown = root.setInterval(tick, 1000);
        pairingPoll = root.setInterval(function () {
          request("/mdblist/status", "GET")
            .then(function (data) {
              if (data.configured && data.generation > pair.generation) {
                stopPairing();
                if (root.StremioMdblistRatings)
                  root.StremioMdblistRatings.refreshStatus();
                statusMessage(
                  status,
                  "Key saved. Closing this window…",
                  false,
                );
                qr.hidden = true;
                root.setTimeout(function () {
                  if (dialog === phoneDialog) close();
                }, 900);
              }
            })
            .catch(function () {});
        }, 1200);
      })
      .catch(function (error) {
        statusMessage(
          status,
          error.message === "qr_unavailable"
            ? "QR code support is unavailable; use the TV keyboard option."
            : "Could not start the temporary local page.",
          true,
        );
      });
    return dialog;
  }

  root.StremioMdblistSettings = {
    openManual: openManual,
    openPhone: openPhone,
    close: close,
  };
})(window);
