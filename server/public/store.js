// KuberKosh store: quote list, forms, product search, listing sort and the mobile menu. No dependencies.
(function () {
  "use strict";
  var me = document.currentScript;
  var EMAIL = (me && me.dataset.email) || "";
  var all = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };
  var $ = function (sel, el) { return (el || document).querySelector(sel); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var param = function (name) { return new URLSearchParams(location.search).get(name) || ""; };

  // ---------------------------------------------------------------- toast
  var toastEl = $("[data-toast]"), toastTimer;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 3200);
  }

  // ---------------------------------------------------------------- quote list (kept in this browser until sent)
  var KEY = "kk_quote_list";
  function readList() { try { var l = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
  function writeList(l) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) {} updateBadge(); }
  function updateBadge() {
    var n = readList().length;
    all("[data-ql-count]").forEach(function (b) { b.textContent = n; b.hidden = !n; });
  }
  function addItem(item) {
    var l = readList();
    var same = l.filter(function (x) { return item.slug && x.slug === item.slug && (x.variant || "") === (item.variant || ""); })[0];
    if (same) same.qty = Number(same.qty || 1) + 1;
    else l.push({ slug: item.slug || "", name: item.name, img: item.img || "", unit: item.unit || "pcs", variant: item.variant || "", qty: item.qty || 1, notes: "" });
    writeList(l);
    return { item: same || l[l.length - 1], count: l.length };
  }
  updateBadge();
  window.addEventListener("storage", function (e) { if (e.key === KEY) { updateBadge(); renderList(); } });

  var drawer = $("[data-ql-drawer]");
  function openDrawer(res) {
    if (!drawer) return;
    var it = res.item;
    $("[data-ql-drawer-item]", drawer).innerHTML = (it.img ? '<img src="' + esc(it.img) + '" width="64" height="64" alt="">' : "") + "<div><b>" + esc(it.name) + "</b>" + (it.variant ? "<small>" + esc(it.variant) + "</small>" : "") + "<small>Quantity in list: " + esc(it.qty) + "</small></div>";
    $("[data-ql-drawer-count]", drawer).textContent = res.count + (res.count === 1 ? " item" : " items") + " in your quote list";
    drawer.hidden = false;
    requestAnimationFrame(function () { drawer.classList.add("is-open"); });
    $("[data-ql-drawer-close]", drawer).focus();
  }
  function closeDrawer() { if (!drawer || drawer.hidden) return; drawer.classList.remove("is-open"); drawer.hidden = true; }
  if (drawer) all("[data-ql-drawer-close]", drawer).forEach(function (b) { b.addEventListener("click", closeDrawer); });

  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-add]");
    if (!btn) return;
    e.preventDefault();
    // On a product page, include the chosen options
    var box = $('[data-pd="' + btn.dataset.add + '"]');
    var variant = box ? all("[data-opt]", box).filter(function (s) { return s.value; }).map(function (s) { return s.dataset.opt + ": " + s.value; }).join(", ") : "";
    var res = addItem({ slug: btn.dataset.add, name: btn.dataset.name, img: btn.dataset.img, unit: btn.dataset.unit, variant: variant });
    closeMenu();
    openDrawer(res);
  });

  // Quote list page
  var qlPage = $("[data-ql-page]");
  function renderList() {
    if (!qlPage) return;
    var l = readList();
    var box = $("[data-ql-items]", qlPage);
    $("[data-ql-empty]", qlPage).hidden = !!l.length;
    box.innerHTML = l.map(function (it, i) {
      return '<div class="ql-item" data-i="' + i + '">' +
        (it.img ? '<img src="' + esc(it.img) + '" width="72" height="72" alt="">' : '<span class="ql-noimg" aria-hidden="true">?</span>') +
        '<div class="ql-info"><b>' + (it.slug ? '<a href="/products/' + esc(it.slug) + '.html">' + esc(it.name) + "</a>" : esc(it.name)) + "</b>" +
        (it.variant ? "<small>" + esc(it.variant) + "</small>" : "") +
        '<label class="sr" for="qn-' + i + '">Notes for ' + esc(it.name) + '</label><input class="ql-notes" id="qn-' + i + '" data-f="notes" maxlength="1000" placeholder="Notes: rating, size, make" value="' + esc(it.notes) + '"></div>' +
        '<div class="ql-qty"><label for="qq-' + i + '">Qty</label><div class="stepper"><button type="button" data-step="-1" aria-label="Decrease quantity">−</button><input id="qq-' + i + '" data-f="qty" type="number" min="1" step="any" inputmode="decimal" value="' + esc(it.qty) + '"><button type="button" data-step="1" aria-label="Increase quantity">+</button></div><small>' + esc(it.unit || "pcs") + "</small></div>" +
        '<button class="ql-remove" type="button" data-remove aria-label="Remove ' + esc(it.name) + '">Remove</button></div>';
    }).join("");
  }
  if (qlPage) {
    renderList();
    var items = $("[data-ql-items]", qlPage);
    items.addEventListener("input", function (e) {
      var row = e.target.closest("[data-i]"); if (!row) return;
      var l = readList(); var it = l[row.dataset.i]; if (!it) return;
      it[e.target.dataset.f] = e.target.dataset.f === "qty" ? Math.max(0, Number(e.target.value) || 0) : e.target.value;
      localStorage.setItem(KEY, JSON.stringify(l));
    });
    items.addEventListener("click", function (e) {
      var row = e.target.closest("[data-i]"); if (!row) return;
      var l = readList(); var i = Number(row.dataset.i);
      if (e.target.closest("[data-remove]")) { var gone = l.splice(i, 1)[0]; writeList(l); renderList(); toast("Removed " + gone.name); return; }
      var step = e.target.closest("[data-step]");
      if (step) { l[i].qty = Math.max(1, (Number(l[i].qty) || 0) + Number(step.dataset.step)); writeList(l); $("[data-f=qty]", row).value = l[i].qty; }
    });
    var cuName = $("[data-cu-name]"), cuQty = $("[data-cu-qty]");
    $("[data-cu-add]").addEventListener("click", function () {
      var n = cuName.value.trim();
      if (!n) { cuName.focus(); return; }
      var l = readList(); l.push({ slug: "", name: n, img: "", unit: "pcs", variant: "", qty: Math.max(1, Number(cuQty.value) || 1), notes: "" });
      writeList(l); renderList(); cuName.value = ""; cuQty.value = 1; toast("Added " + n);
    });
    if (location.hash === "#custom") $("[data-ql-custom]").open = true;
  }

  // ---------------------------------------------------------------- forms (JSON to the API)
  function fieldCheck(input) {
    var field = input.closest(".field");
    var err = field && field.querySelector(".err");
    var ok = input.checkValidity() && (!input.required || input.value.trim() !== "");
    if (err) err.hidden = ok;
    if (field) field.classList.toggle("has-err", !ok);
    input.setAttribute("aria-invalid", String(!ok));
    return ok;
  }
  function validate(form) {
    var bad = all("input[required], textarea[required], select[required]", form).filter(function (i) { return !fieldCheck(i); })[0];
    if (bad) bad.focus();
    return !bad;
  }
  function api(url, method, body) {
    return fetch(url, { method: method || "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, credentials: "same-origin", body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "Request failed (" + r.status + ")."); return j; }); });
  }
  function formData(form) {
    var o = {};
    all("input[name], textarea[name], select[name]", form).forEach(function (i) { o[i.name] = i.type === "checkbox" ? i.checked : i.value; });
    return o;
  }
  function busy(form, on) {
    var b = $('[type="submit"]', form);
    if (!b) return;
    if (on) { b.dataset.label = b.textContent; b.textContent = "Please wait…"; b.disabled = true; }
    else { b.textContent = b.dataset.label || b.textContent; b.disabled = false; }
  }
  function showErr(form, msg) {
    var e = $("[data-form-error]", form);
    if (e) { e.textContent = msg; e.hidden = !msg; }
  }
  all("form").forEach(function (form) {
    all("input[required], textarea[required]", form).forEach(function (input) {
      input.addEventListener("blur", function () { if (input.value) fieldCheck(input); });
      input.addEventListener("input", function () { if (input.getAttribute("aria-invalid") === "true") fieldCheck(input); });
    });
  });

  all("[data-api-form]").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      showErr(form, "");
      if (!validate(form)) return;
      busy(form, true);
      api(form.dataset.apiForm, form.dataset.method || "POST", formData(form)).then(function (j) {
        if (form.dataset.next) { location.href = form.dataset.next; return; }
        if (j.url) { location.href = j.url; return; }
        if (form.hasAttribute("data-reload")) { location.reload(); return; }
        if (form.hasAttribute("data-reset")) form.reset();
        if (form.dataset.done) {
          if (form.hasAttribute("data-reset") || form.dataset.method === "PUT") { toast(form.dataset.done); busy(form, false); return; }
          var done = document.createElement("div");
          done.className = "notice notice-ok"; done.tabIndex = -1;
          done.innerHTML = "<div><b>Sent</b><p>" + esc(form.dataset.done) + "</p></div>";
          form.replaceWith(done); done.focus();
        }
        busy(form, false);
      }).catch(function (err) { showErr(form, err.message); busy(form, false); });
    });
  });

  // Quote request: send the list with the customer's details
  var qlForm = $("[data-ql-form]");
  if (qlForm) qlForm.addEventListener("submit", function (e) {
    e.preventDefault();
    showErr(qlForm, "");
    if (!validate(qlForm)) return;
    var data = formData(qlForm);
    data.items = readList().filter(function (it) { return Number(it.qty) > 0; }).map(function (it) { return { slug: it.slug, name: it.name, variant: it.variant, qty: it.qty, unit: it.unit, notes: it.notes }; });
    if (!data.items.length && !data.message.trim()) { showErr(qlForm, "Your list is empty. Add products, or describe what you need in the notes."); return; }
    busy(qlForm, true);
    api("/api/quotes", "POST", data).then(function (j) {
      writeList([]);
      location.href = j.url;
    }).catch(function (err) {
      showErr(qlForm, err.message + (EMAIL ? " You can also email " + EMAIL + "." : ""));
      busy(qlForm, false);
    });
  });

  all("[data-decline]").forEach(function (b) {
    b.addEventListener("click", function () {
      if (!confirm("Decline this quotation? You can still contact us for a revised price.")) return;
      api(b.dataset.decline).then(function () { location.reload(); }).catch(function (err) { alert(err.message); });
    });
  });
  all("[data-logout]").forEach(function (b) {
    b.addEventListener("click", function () { api("/api/auth/logout").then(function () { location.href = "/"; }); });
  });
  all("[data-print]").forEach(function (b) { b.addEventListener("click", function () { window.print(); }); });

  // ---------------------------------------------------------------- product image zoom (1600 px version)
  var zoom = $("[data-zoom-dialog]");
  if (zoom && zoom.showModal) {
    var zImg = $("[data-zoom-img]", zoom);
    document.addEventListener("click", function (e) {
      var a = e.target.closest("[data-zoom]");
      if (!a) return;
      e.preventDefault();
      var inner = $("img", a);
      zImg.src = a.getAttribute("href");
      zImg.alt = inner ? inner.alt : "";
      zoom.showModal();
    });
    zoom.addEventListener("click", function (e) { if (e.target === zoom || e.target.closest("[data-zoom-close]") || e.target === zImg) zoom.close(); });
  }

  // ---------------------------------------------------------------- search suggestions
  var CATALOG = null, loading = null;
  function loadCatalog() {
    if (CATALOG) return Promise.resolve(CATALOG);
    if (!loading) loading = fetch("/api/catalog").then(function (r) { return r.json(); }).then(function (d) { CATALOG = d; return d; }).catch(function () { loading = null; return []; });
    return loading;
  }
  function matches(q) {
    var words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (CATALOG || []).filter(function (p) {
      var hay = (p.n + " " + p.c + " " + p.k).toLowerCase();
      return words.every(function (w) { return hay.indexOf(w) > -1; });
    }).sort(function (a, b) { var f = words[0]; return (b.n.toLowerCase().indexOf(f) > -1) - (a.n.toLowerCase().indexOf(f) > -1); });
  }
  all("[data-search-form]").forEach(function (form) {
    var input = $("[data-search-input]", form);
    var box = $("[data-search-results]", form);
    var active = -1;
    function close() { box.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; }
    function render() {
      var q = input.value.trim();
      if (q.length < 2) return close();
      loadCatalog().then(function () {
        if (input.value.trim() !== q) return;
        var found = matches(q);
        box.innerHTML = found.length
          ? found.slice(0, 6).map(function (p) { return '<a href="/products/' + esc(p.s) + '.html"><img src="' + esc(p.i) + '" width="44" height="44" alt=""><span><b>' + esc(p.n) + "</b><small>" + esc(p.c) + "</small></span></a>"; }).join("") +
            '<a class="all" href="/products.html?q=' + encodeURIComponent(q) + '">View all ' + found.length + " results</a>"
          : '<p>No products found. <a class="link" href="/quote-list.html#custom">Request it by name</a>.</p>';
        box.hidden = false;
        input.setAttribute("aria-expanded", "true");
        active = -1;
      });
    }
    input.addEventListener("input", render);
    input.addEventListener("focus", function () { loadCatalog(); render(); });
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
  var list = $("[data-list]");
  if (list) {
    var cards = all(".card", list);
    var original = cards.slice();
    var countEl = $("[data-list-count]");
    var empty = $("[data-empty]");
    var q = param("q").trim();
    if (q && list.hasAttribute("data-searchable")) {
      var words = q.toLowerCase().split(/\s+/);
      var visible = 0;
      cards.forEach(function (c) {
        var hit = words.every(function (w) { return c.dataset.search.indexOf(w) > -1; });
        c.hidden = !hit; c.style.display = hit ? "" : "none";
        if (hit) visible++;
      });
      $("[data-list-title]").textContent = 'Search results for "' + q + '"';
      document.title = "Search: " + q + " | KuberKosh Industrial Solutions";
      countEl.textContent = visible + (visible === 1 ? " product" : " products");
      if (!visible) { empty.hidden = false; $(".toolbar").style.display = "none"; }
    }
    var sort = $("[data-sort]");
    sort.addEventListener("change", function () {
      var order = original.slice();
      if (sort.value) order.sort(function (a, b) { var c = a.dataset.name.localeCompare(b.dataset.name); return sort.value === "az" ? c : -c; });
      order.forEach(function (c) { list.appendChild(c); });
    });
  }
  all("[data-filters]").forEach(function (d) {
    var wide = window.matchMedia("(min-width: 1200px)");
    d.open = wide.matches;
    wide.addEventListener("change", function () { d.open = wide.matches; });
  });

  // ---------------------------------------------------------------- reveal on scroll
  if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        seen.unobserve(el);
        el.classList.add("in");
        setTimeout(function () { el.classList.remove("rv", "in"); el.style.removeProperty("--d"); }, 1000);
      });
    }, { rootMargin: "0px 0px -6% 0px" });
    all(".sec-head, .cats li, .cards .card, .logos li, .steps li, .why > div, .band, .cta-bar .wrap, .brand-list, .about > *").forEach(function (el) {
      var i = Array.prototype.indexOf.call(el.parentNode.children, el);
      el.style.setProperty("--d", (i % 5) * 60 + "ms");
      el.classList.add("rv");
      seen.observe(el);
    });
  }

  // ---------------------------------------------------------------- mobile menu
  var menu = document.getElementById("menu");
  var opener = $("[data-menu-open]");
  function closeMenu() {
    if (!menu || !menu.classList.contains("is-open")) return;
    menu.classList.remove("is-open");
    document.body.classList.remove("menu-open");
    opener.setAttribute("aria-expanded", "false");
    opener.focus();
  }
  if (menu && opener) {
    opener.addEventListener("click", function () {
      menu.classList.add("is-open");
      document.body.classList.add("menu-open");
      opener.setAttribute("aria-expanded", "true");
      $("[data-menu-close]", menu).focus();
    });
    $("[data-menu-close]", menu).addEventListener("click", closeMenu);
    document.addEventListener("click", function (e) {
      if (document.body.classList.contains("menu-open") && !menu.contains(e.target) && !opener.contains(e.target)) closeMenu();
    });
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeMenu(); closeDrawer(); } });
})();
