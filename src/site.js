// KuberKosh store: quote form, product search, listing sort and the mobile menu. No dependencies.
(function () {
  "use strict";
  var me = document.currentScript;
  var ROOT = me.dataset.root || "";
  var ENDPOINT = me.dataset.endpoint || "";
  var EMAIL = me.dataset.email;
  var WHATSAPP = me.dataset.whatsapp;
  var CATALOG = window.KK_CATALOG || [];
  var all = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var param = function (name) { return new URLSearchParams(location.search).get(name) || ""; };

  // ---------------------------------------------------------------- quote form
  function fieldCheck(input) {
    var field = input.closest(".field");
    var err = field && field.querySelector(".err");
    if (!err) return true;
    var ok = input.checkValidity();
    err.hidden = ok;
    field.classList.toggle("has-err", !ok);
    input.setAttribute("aria-invalid", String(!ok));
    return ok;
  }

  function requestText(f) {
    var lines = [
      "Quote request",
      "Product: " + (f.product.value || "Not specified"),
      "Name: " + f.name.value,
      f.company.value ? "Company: " + f.company.value : "",
      "Email: " + f.email.value,
      "Phone: " + f.phone.value,
      f.message.value ? "Details: " + f.message.value : "",
    ];
    return lines.filter(Boolean).join("\n");
  }

  function initQuoteForm(root) {
    var form = root.querySelector("[data-q-form]");
    var send = root.querySelector("[data-q-send]");
    var done = root.querySelector("[data-q-done]");
    var error = root.querySelector("[data-q-error]");
    var submit = form.querySelector('[type="submit"]');
    var submitLabel = submit.textContent;
    var f = form.elements;

    all("input[required]", form).forEach(function (input) {
      input.addEventListener("blur", function () { if (input.value) fieldCheck(input); });
      input.addEventListener("input", function () { if (input.getAttribute("aria-invalid") === "true") fieldCheck(input); });
    });

    root.querySelector("[data-q-back]").addEventListener("click", function () {
      send.hidden = true;
      form.hidden = false;
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (f.website.value) return;
      var firstBad = all("input[required]", form).filter(function (i) { return !fieldCheck(i); })[0];
      if (firstBad) { firstBad.focus(); return; }
      error.hidden = true;

      if (!ENDPOINT) {
        var text = requestText(f);
        var subject = "Quote request: " + (f.product.value || f.name.value);
        root.querySelector("[data-q-mail]").href = "mailto:" + EMAIL + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(text);
        root.querySelector("[data-q-wa]").href = "https://wa.me/" + WHATSAPP + "?text=" + encodeURIComponent(text);
        form.hidden = true;
        send.hidden = false;
        return;
      }

      submit.disabled = true;
      submit.textContent = "Sending…";
      fetch(ENDPOINT, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } })
        .then(function (res) {
          if (!res.ok) throw new Error(res.status);
          form.reset();
          form.hidden = true;
          done.hidden = false;
          done.focus();
        })
        .catch(function () {
          error.textContent = "Your request could not be sent. Your details are still here: please try again, or email " + EMAIL + ".";
          error.hidden = false;
        })
        .finally(function () {
          submit.disabled = false;
          submit.textContent = submitLabel;
        });
    });

    return {
      reset: function (product) {
        form.hidden = false;
        send.hidden = true;
        done.hidden = true;
        error.hidden = true;
        f.product.value = product || "";
      },
    };
  }

  var dialog = document.getElementById("quote-dialog");
  var dialogForm = initQuoteForm(dialog.querySelector("[data-q-root]"));
  var lastOpener = null;

  document.addEventListener("click", function (e) {
    var link = e.target.closest("[data-quote]");
    if (!link || !dialog.showModal) return;
    e.preventDefault();
    lastOpener = link;
    closeMenu();
    var product = link.getAttribute("data-product") || "";
    dialogForm.reset(product);
    dialog.showModal();
    var name = dialog.querySelector('[name="name"]');
    if (product) name.focus(); else dialog.querySelector('[name="product"]').focus();
  });
  dialog.addEventListener("click", function (e) {
    if (e.target === dialog || e.target.closest("[data-dialog-close]")) dialog.close();
  });
  dialog.addEventListener("close", function () { if (lastOpener && lastOpener.isConnected) lastOpener.focus(); });

  // Contact page form, prefilled from ?product=<slug> (the link works without JavaScript too)
  var pageRoot = document.querySelector("main [data-q-root]");
  if (pageRoot) {
    var pageForm = initQuoteForm(pageRoot);
    var slug = param("product");
    var match = CATALOG.filter(function (p) { return p.s === slug; })[0];
    pageForm.reset(match ? match.n : "");
  }

  // ---------------------------------------------------------------- search suggestions
  function matches(q) {
    var words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return CATALOG.filter(function (p) {
      var hay = (p.n + " " + p.c + " " + p.k).toLowerCase();
      return words.every(function (w) { return hay.indexOf(w) > -1; });
    }).sort(function (a, b) {
      var first = words[0];
      return (b.n.toLowerCase().indexOf(first) > -1) - (a.n.toLowerCase().indexOf(first) > -1);
    });
  }

  all("[data-search-form]").forEach(function (form) {
    var input = form.querySelector("[data-search-input]");
    var box = form.querySelector("[data-search-results]");
    var active = -1;
    function close() { box.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; }
    function render() {
      var q = input.value.trim();
      if (q.length < 2) return close();
      var found = matches(q);
      box.innerHTML = found.length
        ? found.slice(0, 6).map(function (p) {
            return '<a href="' + ROOT + "products/" + p.s + '.html"><img src="' + ROOT + "assets/img/products/" + p.s + '-400.webp" width="44" height="44" alt=""><span><b>' + esc(p.n) + "</b><small>" + esc(p.c) + "</small></span></a>";
          }).join("") + '<a class="all" href="' + ROOT + "products.html?q=" + encodeURIComponent(q) + '">View all ' + found.length + " results</a>"
        : "<p>No products found. Press Enter to request it.</p>";
      box.hidden = false;
      input.setAttribute("aria-expanded", "true");
      active = -1;
    }
    input.addEventListener("input", render);
    input.addEventListener("focus", render);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape") return close();
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      var links = all("a", box);
      if (box.hidden || !links.length) return;
      e.preventDefault();
      if (links[active]) links[active].classList.remove("is-active");
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length;
      links[active].classList.add("is-active");
    });
    form.addEventListener("submit", function (e) {
      var links = all("a", box);
      if (!box.hidden && links[active]) { e.preventDefault(); location.href = links[active].href; }
    });
    document.addEventListener("click", function (e) { if (!form.contains(e.target)) close(); });
    if (param("q")) input.value = param("q");
  });

  // ---------------------------------------------------------------- listing: search results + sort
  var list = document.querySelector("[data-list]");
  if (list) {
    var cards = all(".card", list);
    var original = cards.slice();
    var countEl = document.querySelector("[data-list-count]");
    var empty = document.querySelector("[data-empty]");
    var q = param("q").trim();

    if (q && list.hasAttribute("data-searchable")) {
      var words = q.toLowerCase().split(/\s+/);
      var visible = 0;
      cards.forEach(function (c) {
        var hit = words.every(function (w) { return c.dataset.search.indexOf(w) > -1; });
        c.hidden = !hit;
        c.style.display = hit ? "" : "none";
        if (hit) visible++;
      });
      document.querySelector("[data-list-title]").textContent = 'Search results for "' + q + '"';
      document.title = 'Search: ' + q + " | KuberKosh Industrial Solutions";
      countEl.textContent = visible + (visible === 1 ? " product" : " products");
      if (!visible) {
        empty.hidden = false;
        document.querySelector(".toolbar").hidden = true;
        document.querySelector(".toolbar").style.display = "none";
      }
    }

    var sort = document.querySelector("[data-sort]");
    sort.addEventListener("change", function () {
      var order = original.slice();
      if (sort.value) {
        order.sort(function (a, b) {
          var cmp = a.dataset.name.localeCompare(b.dataset.name);
          return sort.value === "az" ? cmp : -cmp;
        });
      }
      order.forEach(function (c) { list.appendChild(c); });
    });
  }

  // Category box: open on desktop, collapsed on phones and tablets
  all("[data-filters]").forEach(function (d) {
    var wide = window.matchMedia("(min-width: 1200px)");
    d.open = wide.matches;
    wide.addEventListener("change", function () { d.open = wide.matches; });
  });

  // ---------------------------------------------------------------- reveal on scroll
  // Added from script, so the page shows everything if JavaScript does not run.
  if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        seen.unobserve(el);
        el.classList.add("in");
        // Hand back to the element's own hover transitions once it has arrived
        setTimeout(function () { el.classList.remove("rv", "in"); el.style.removeProperty("--d"); }, 1000);
      });
    }, { rootMargin: "0px 0px -6% 0px" });
    all(".sec-head, .cats li, .cards .card, .logos li, .steps li, .why > div, .info-card, .band, .cta-bar .wrap, .brand-list, .about > *, .contact > *").forEach(function (el) {
      var i = Array.prototype.indexOf.call(el.parentNode.children, el);
      el.style.setProperty("--d", (i % 5) * 60 + "ms");
      el.classList.add("rv");
      seen.observe(el);
    });
  }

  // ---------------------------------------------------------------- mobile menu
  var menu = document.getElementById("menu");
  var opener = document.querySelector("[data-menu-open]");
  function closeMenu() {
    if (!menu.classList.contains("is-open")) return;
    menu.classList.remove("is-open");
    document.body.classList.remove("menu-open");
    opener.setAttribute("aria-expanded", "false");
    opener.focus();
  }
  opener.addEventListener("click", function () {
    menu.classList.add("is-open");
    document.body.classList.add("menu-open");
    opener.setAttribute("aria-expanded", "true");
    menu.querySelector("[data-menu-close]").focus();
  });
  menu.querySelector("[data-menu-close]").addEventListener("click", closeMenu);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenu(); });
  document.addEventListener("click", function (e) {
    if (document.body.classList.contains("menu-open") && !menu.contains(e.target) && !opener.contains(e.target)) closeMenu();
  });
})();
