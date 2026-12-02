// KuberKosh admin panel: single page, hash routes, talks to /api/admin. No dependencies.
// Roles: "admin" sees everything; "staff" handles quotes, orders, payments, products, customers and messages.
(function () {
  "use strict";

  // ---------------------------------------------------------------- tiny helpers
  var app = document.getElementById("app");
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var escH = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function raw(s) { return { __raw: String(s) }; }
  function val(v) {
    if (v == null || v === false) return "";
    if (Array.isArray(v)) return v.map(val).join("");
    if (typeof v === "object" && "__raw" in v) return v.__raw;
    return escH(v);
  }
  // Tagged template: every ${value} is escaped unless it is raw() or another html`` result.
  function html(strings) {
    var out = strings[0];
    for (var i = 1; i < arguments.length; i++) out += val(arguments[i]) + strings[i];
    return raw(out);
  }
  var inr = function (n) { return "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var inr0 = function (n) { return "₹" + Math.round(Number(n || 0)).toLocaleString("en-IN"); };
  var num = function (n) { return Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 }); };
  var toDate = function (s) { return s ? new Date(String(s).replace(" ", "T") + (String(s).length <= 19 ? (String(s).length === 10 ? "T00:00:00" : "Z") : "")) : null; };
  var fmtDate = function (s) { var d = toDate(s); return d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""; };
  var fmtTime = function (s) { var d = toDate(s); return d ? d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""; };
  var iso = function (d) { var z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
  var today = function () { return iso(new Date()); };
  var STATUS = { new: "New", reviewing: "Reviewing", quoted: "Quoted", accepted: "Accepted", rejected: "Declined", closed: "Closed", processing: "Processing", dispatched: "Dispatched", delivered: "Delivered", cancelled: "Cancelled", unpaid: "Unpaid", partial: "Part paid", paid: "Paid" };
  var chip = function (s) { return html`<span class="chip chip-${s}">${STATUS[s] || s}</span>`; };
  var imgUrl = function (image, small) {
    if (!image) return "/assets/img/site/og.jpg";
    if (image.indexOf("upload:") === 0) { var f = image.slice(7); return "/uploads/" + f + (f.indexOf(".") > -1 ? "" : small ? "-400.webp" : "-800.webp"); }
    return "/assets/img/products/" + image + (small ? "-400" : "") + ".webp";
  };
  var qs = function (o) { return Object.keys(o).filter(function (k) { return o[k] !== "" && o[k] != null; }).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(o[k]); }).join("&"); };

  var toastTimer;
  function toast(msg, bad) {
    var t = document.getElementById("toast");
    t.textContent = msg; t.className = "toast" + (bad ? " bad" : ""); t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, bad ? 5000 : 2600);
  }
  function api(path, opts) {
    opts = opts || {};
    var headers = { Accept: "application/json" };
    var body = opts.body;
    if (body && !(body instanceof Blob)) { headers["Content-Type"] = "application/json"; body = JSON.stringify(body); }
    if (body instanceof Blob) headers["Content-Type"] = body.type || "application/octet-stream";
    return fetch(path, { method: opts.method || (body ? "POST" : "GET"), headers: headers, body: body, credentials: "same-origin" }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) { boot(); throw new Error("Please sign in again."); }
        if (!r.ok) throw new Error(j.error || "Request failed (" + r.status + ")");
        return j;
      });
    });
  }
  var A = function (p, o) { return api("/api/admin" + p, o); };
  function fail(e) { toast(e.message || String(e), true); }
  function formObj(form) {
    var o = {};
    $$("[name]", form).forEach(function (el) {
      if (el.type === "checkbox") o[el.name] = el.checked;
      else if (el.type === "radio") { if (el.checked) o[el.name] = el.value; }
      else o[el.name] = el.value;
    });
    return o;
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.l = btn.textContent; btn.textContent = label || "Saving…"; btn.disabled = true; }
    else { btn.textContent = btn.dataset.l || btn.textContent; btn.disabled = false; }
  }
  function readFile(file) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = no; r.readAsText(file); }); }
  function copyText(text, label) { navigator.clipboard.writeText(text).then(function () { toast((label || "Copied")); }, function () { prompt("Copy this", text); }); }

  // ---------------------------------------------------------------- shell
  var me = null, counts = {};
  var isAdmin = function () { return me && me.role === "admin"; };
  function nav() {
    return [["dashboard", "Dashboard"], ["quotes", "Quotes & orders"], ["products", "Products"], ["categories", "Categories"], ["customers", "Customers"], ["messages", "Messages"], ["reports", "Reports"]]
      .concat(isAdmin() ? [["website", "Website"], ["activity", "Activity log"], ["settings", "Settings"]] : [["settings", "My account"]]);
  }

  function shell(section, content) {
    app.className = "";
    app.innerHTML = html`<div class="shell">
      <aside class="side" id="side">
        <a class="side-logo" href="#/dashboard"><img src="/assets/img/site/logo-light.webp" alt="KuberKosh"><span>${isAdmin() ? "Admin" : "Staff"}</span></a>
        <nav aria-label="Admin">${nav().map(function (n) {
          var badge = n[0] === "quotes" ? counts.newQuotes : n[0] === "messages" ? counts.unread : 0;
          return html`<a href="#/${n[0]}" class="${section === n[0] ? "on" : ""}"${raw(section === n[0] ? ' aria-current="page"' : "")}><span>${n[1]}</span>${badge ? html`<span class="n">${badge}</span>` : ""}</a>`;
        })}</nav>
        <div class="side-foot"><b>${me.name}</b><span class="small">${me.email}</span>
          <div class="row"><a href="/" target="_blank" rel="noopener">View site</a><button type="button" id="logout">Sign out</button></div></div>
      </aside>
      <div class="main" id="main">
        <div class="gsearch"><input type="search" id="gs" placeholder="Search quotes, invoices, products, customers…" autocomplete="off" aria-label="Search everything"><div class="gs-results" id="gs-results" hidden></div></div>
        ${content}</div>
    </div>`.__raw;
    $("#logout").onclick = function () { api("/api/auth/logout", { body: {} }).then(boot); };
    globalSearch();
  }
  function globalSearch() {
    var input = $("#gs"), box = $("#gs-results"), t;
    input.oninput = function () {
      clearTimeout(t);
      var q = input.value.trim();
      if (q.length < 2) { box.hidden = true; return; }
      t = setTimeout(function () {
        A("/search?q=" + encodeURIComponent(q)).then(function (r) {
          var groups = [
            ["Quotes & orders", r.quotes.map(function (x) { return html`<a href="#/quotes/${x.id}"><b>${x.ref}</b> ${x.company || x.name} ${chip(x.order_status || x.status)}</a>`; })],
            ["Products", r.products.map(function (x) { return html`<a href="#/products/${x.id}"><b>${x.name}</b> <span class="muted">${[x.brand, x.sku].filter(Boolean).join(" · ")}</span></a>`; })],
            ["Customers", r.customers.map(function (x) { return html`<a href="#/customers/${x.id}"><b>${x.name}</b> <span class="muted">${x.company || x.email}</span></a>`; })],
            ["Messages", r.messages.map(function (x) { return html`<a href="#/messages"><b>${x.name}</b> <span class="muted">${x.subject || x.email}</span></a>`; })],
          ].filter(function (g) { return g[1].length; });
          box.innerHTML = groups.length ? val(groups.map(function (g) { return html`<div class="gs-g"><h3>${g[0]}</h3>${g[1]}</div>`; })) : '<p class="muted small" style="padding:10px">Nothing found.</p>';
          box.hidden = false;
        }).catch(function () {});
      }, 220);
    };
    input.onkeydown = function (e) { if (e.key === "Escape") { box.hidden = true; input.blur(); } if (e.key === "Enter") { var a = $("a", box); if (a) location.hash = a.getAttribute("href"); } };
    box.onclick = function () { box.hidden = true; input.value = ""; };
    document.addEventListener("click", function (e) { if (!e.target.closest(".gsearch")) box.hidden = true; });
  }
  function page(section, title, actions, body, crumb) {
    shell(section, html`<div class="top"><div>${crumb ? html`<a class="crumb" href="${crumb[1]}">← ${crumb[0]}</a>` : ""}<h1>${title}</h1></div>
      <div class="actions"><button class="btn menu-toggle" type="button" id="menu-toggle">Menu</button>${actions || ""}</div></div>${body}`);
    var side = $("#side");
    $("#menu-toggle").onclick = function (e) { e.stopPropagation(); side.classList.toggle("open"); };
    document.onclick = function (e) { if (side.classList.contains("open") && !side.contains(e.target)) side.classList.remove("open"); };
    window.scrollTo(0, 0);
  }
  function refreshCounts() {
    return A("/dashboard").then(function (d) { counts = { newQuotes: d.byStatus.new, unread: d.counts.unreadMessages }; return d; });
  }
  function pager(p, base) {
    if (p.pages <= 1) return "";
    return html`<nav class="pager">${p.page > 1 ? html`<a class="btn btn-s" href="${base}&page=${p.page - 1}">← Newer</a>` : ""}<span class="muted small">Page ${p.page} of ${p.pages} · ${p.total} in all</span>${p.page < p.pages ? html`<a class="btn btn-s" href="${base}&page=${p.page + 1}">Older →</a>` : ""}</nav>`;
  }

  // ---------------------------------------------------------------- login
  function loginScreen(msg) {
    app.className = "";
    app.innerHTML = html`<div class="login"><form id="login" novalidate>
      <img src="/assets/img/site/logo.webp" alt="KuberKosh Industrial Solutions"><h1>Admin sign in</h1>
      <div class="grid">
        <label class="f"><span>Email</span><input type="email" name="email" autocomplete="username" required></label>
        <label class="f"><span>Password</span><input type="password" name="password" autocomplete="current-password" required></label>
        <p class="err" id="login-err" ${raw(msg ? "" : "hidden")}>${msg || ""}</p>
        <button class="btn btn-p" type="submit">Sign in</button>
        <a class="small" href="/">← Back to the website</a>
      </div></form></div>`.__raw;
    var f = $("#login");
    f.email.focus();
    f.onsubmit = function (e) {
      e.preventDefault();
      var btn = $("button", f); busy(btn, true, "Signing in…");
      api("/api/auth/login", { body: formObj(f) }).then(boot).catch(function (err) {
        busy(btn, false); var el = $("#login-err"); el.textContent = err.message; el.hidden = false;
      });
    };
  }

  // ---------------------------------------------------------------- router
  function route() {
    if (!me) return;
    var parts = (location.hash.replace(/^#\/?/, "") || "dashboard").split("?")[0].split("/");
    var q = new URLSearchParams(location.hash.split("?")[1] || "");
    var r = {
      dashboard: dashboard,
      quotes: parts[1] ? function () { quoteDetail(parts[1]); } : function () { quotes(q); },
      products: parts[1] ? function () { productEdit(parts[1]); } : function () { products(q); },
      categories: categories,
      customers: parts[1] ? function () { customerDetail(parts[1]); } : function () { customers(q); },
      messages: function () { messages(q); },
      reports: function () { reports(q); },
      website: website, activity: function () { activity(q); }, settings: settings,
    }[parts[0]];
    (r || dashboard)();
  }
  window.addEventListener("hashchange", route);
  function boot() {
    api("/api/auth/me").then(function (j) {
      if (!j.user) return loginScreen();
      if (j.user.role !== "admin" && j.user.role !== "staff") return loginScreen("This account does not have admin access.");
      me = j.user;
      refreshCounts().catch(function () {}).then(route);
    }).catch(function () { loginScreen("Cannot reach the server."); });
  }

  // ---------------------------------------------------------------- dashboard
  function dashboard() {
    refreshCounts().then(function (d) {
      var max = Math.max.apply(null, [1].concat(d.last30.map(function (x) { return x.n; })));
      var days = [];
      for (var i = 29; i >= 0; i--) { var dt = iso(new Date(Date.now() - i * 864e5)); var hit = d.last30.filter(function (x) { return x.d === dt; })[0]; days.push({ d: dt, n: hit ? hit.n : 0 }); }
      var at = d.attention;
      var attRow = function (q, note) { return html`<li><a href="#/quotes/${q.id}"><b>${q.ref}</b> ${q.company || q.name}</a><span class="muted small">${note}</span></li>`; };
      var attItems = [].concat(
        at.waiting.map(function (q) { return attRow(q, "waiting since " + fmtTime(q.created_at)); }),
        at.expiring.map(function (q) { return attRow(q, "quote expires " + fmtDate(q.valid_until)); }),
        at.expired.map(function (q) { return attRow(q, "quote expired " + fmtDate(q.valid_until)); }),
        at.slow.map(function (q) { return attRow(q, "accepted " + fmtDate(q.accepted_at) + ", not dispatched"); }),
        at.unpaid.map(function (q) { return attRow(q, inr0(q.balance) + " still to collect"); }));
      page("dashboard", "Dashboard", html`<a class="btn btn-p" href="#/quotes?new=1">+ Record a phone enquiry</a>`, html`
        ${d.mail ? "" : html`<div class="warn"><b>Email notifications are off.</b> Requests are saved here, but no emails are sent until SMTP is set up on the server (see README, section "Email").</div>`}
        <div class="stats">
          <a class="stat ${d.byStatus.new ? "hot" : ""}" href="#/quotes?status=new"><b>${d.byStatus.new}</b><span>New quote requests</span></a>
          <a class="stat" href="#/quotes?status=reviewing"><b>${d.byStatus.reviewing}</b><span>Being priced</span></a>
          <a class="stat" href="#/quotes?status=quoted"><b>${d.byStatus.quoted}</b><span>Awaiting customer reply</span></a>
          <a class="stat" href="#/quotes?status=processing"><b>${d.orders.processing}</b><span>Orders to dispatch</span></a>
          <a class="stat" href="#/reports"><b>${inr0(d.orderValue)}</b><span>Accepted order value (incl. GST)</span></a>
          <a class="stat ${d.receivable > 0.5 ? "hot" : ""}" href="#/reports"><b>${inr0(d.receivable)}</b><span>Still to collect</span></a>
          <a class="stat" href="#/reports"><b>${inr0(d.counts.paidThisMonth)}</b><span>Received this month</span></a>
          <a class="stat ${d.counts.unreadMessages ? "hot" : ""}" href="#/messages?filter=unread"><b>${d.counts.unreadMessages}</b><span>Unread messages</span></a>
        </div>
        <div class="cols"><div>
          ${attItems.length ? html`<section class="card att"><div class="card-h"><h2>Needs attention</h2><span class="muted small">${attItems.length} item${attItems.length > 1 ? "s" : ""}</span></div><ul>${attItems}</ul></section>` : ""}
          <section class="card"><div class="card-h"><h2>Quote requests, last 30 days</h2><span class="muted small">${d.counts.quotesThisMonth} this month · ${d.counts.quotes} in all</span></div>
            <div class="bars">${days.map(function (x) { return html`<i style="height:${(x.n / max) * 100}%" title="${fmtDate(x.d)}: ${x.n}"></i>`; })}</div>
            <div class="bars-x"><span>${fmtDate(days[0].d)}</span><span>Today</span></div></section>
          <section class="card"><div class="card-h"><h2>Latest requests</h2><a href="#/quotes">View all</a></div>
            ${d.recent.length ? html`<div class="tw"><table><thead><tr><th>Reference</th><th>Customer</th><th>Date</th><th>Status</th></tr></thead><tbody>
            ${d.recent.map(function (q) { return html`<tr class="click" data-href="#/quotes/${q.id}"><td><a href="#/quotes/${q.id}"><b>${q.ref}</b></a></td><td>${q.company || q.name}<small>${q.company ? q.name : ""}</small></td><td>${fmtTime(q.created_at)}</td><td>${chip(q.order_status || q.status)}</td></tr>`; })}
            </tbody></table></div>` : html`<p class="empty">No quote requests yet. They will appear here as soon as a customer sends one.</p>`}</section>
        </div><div>
          <section class="card"><h2>Most requested products</h2>
            ${d.topProducts.length ? html`<ol class="rank">${d.topProducts.map(function (p) { return html`<li><span>${p.name}</span><b>${p.n}</b></li>`; })}</ol>` : html`<p class="muted small">Shown once requests arrive.</p>`}</section>
          <section class="card"><h2>Most viewed products</h2>
            <ol class="rank">${d.mostViewed.map(function (p) { return html`<li><a href="/products/${p.slug}.html" target="_blank" rel="noopener">${p.name}</a><b>${p.views}</b></li>`; })}</ol></section>
          <section class="card"><h2>Catalogue</h2><p>${d.counts.activeProducts} of ${d.counts.products} products live in ${d.counts.categories} categories. ${d.counts.customers} customer accounts.</p>
            <p style="margin-top:10px"><a class="btn" href="#/products/new">+ Add product</a></p></section>
        </div></div>`);
      clickRows();
    }).catch(fail);
  }
  function clickRows() {
    $$("tr[data-href]").forEach(function (tr) { tr.onclick = function (e) { if (!e.target.closest("a, button, input, select, label")) location.hash = tr.dataset.href; }; });
  }

  // ---------------------------------------------------------------- quotes list
  var teamCache = null;
  function loadTeam() { return teamCache ? Promise.resolve(teamCache) : A("/users?role=team").then(function (t) { teamCache = t; return t; }); }
  function quotes(q) {
    var f = { status: q.get("status") || "", q: q.get("q") || "", from: q.get("from") || "", to: q.get("to") || "", assigned: q.get("assigned") || "", source: q.get("source") || "" };
    var pageNo = Number(q.get("page")) || 1;
    Promise.all([A("/quotes?" + qs(Object.assign({ page: pageNo }, f))), refreshCounts(), loadTeam()]).then(function (res) {
      var list = res[0], rows = list.rows, d = res[1], team = res[2];
      var tabs = [["", "All", d.counts.quotes], ["new", "New", d.byStatus.new], ["reviewing", "Reviewing", d.byStatus.reviewing], ["quoted", "Quoted", d.byStatus.quoted],
        ["orders", "Orders", d.byStatus.accepted], ["processing", "To dispatch", d.orders.processing], ["dispatched", "Dispatched", d.orders.dispatched], ["delivered", "Delivered", d.orders.delivered],
        ["rejected", "Declined", d.byStatus.rejected], ["closed", "Closed", d.byStatus.closed]];
      var filtered = f.q || f.from || f.to || f.assigned || f.source;
      var base = "#/quotes?" + qs(f);
      page("quotes", "Quotes & orders", html`<a class="btn" href="/api/admin/quotes.csv?${qs(f)}">Export CSV</a><button class="btn btn-p" type="button" id="new-q">+ Record a phone enquiry</button>`, html`
        <nav class="tabs">${tabs.map(function (t) { return html`<a href="#/quotes?${qs(Object.assign({}, f, { status: t[0] }))}" class="${f.status === t[0] ? "on" : ""}">${t[1]}<em>${t[2]}</em></a>`; })}</nav>
        <form class="toolbar" id="qsearch">
          <input type="search" name="q" value="${f.q}" placeholder="Reference, customer, phone, PO, invoice or product">
          <label class="mini">From <input type="date" name="from" value="${f.from}"></label><label class="mini">To <input type="date" name="to" value="${f.to}"></label>
          <select name="assigned" aria-label="Handled by"><option value="">Anyone</option><option value="${me.id}"${raw(f.assigned === String(me.id) ? " selected" : "")}>Me</option><option value="none"${raw(f.assigned === "none" ? " selected" : "")}>Not assigned</option>${team.filter(function (u) { return u.id !== me.id; }).map(function (u) { return html`<option value="${u.id}"${raw(f.assigned === String(u.id) ? " selected" : "")}>${u.name}</option>`; })}</select>
          <select name="source" aria-label="Received via"><option value="">Any source</option>${["website", "phone", "whatsapp", "email", "visit", "contact form"].map(function (s) { return html`<option value="${s}"${raw(f.source === s ? " selected" : "")}>${s}</option>`; })}</select>
          <button class="btn" type="submit">Filter</button>${filtered ? html`<a class="btn" href="#/quotes?status=${f.status}">Clear</a>` : ""}</form>
        <section class="card" style="padding:0">${rows.length ? html`<div class="tw"><table><thead><tr><th>Reference</th><th>Customer</th><th>Received</th><th class="r">Items</th><th class="r">Total</th><th>Status</th><th>Handled by</th></tr></thead><tbody>
          ${rows.map(function (r) { return html`<tr class="click" data-href="#/quotes/${r.id}"><td><a href="#/quotes/${r.id}"><b>${r.ref}</b></a><small>${r.source !== "website" ? "via " + r.source : r.user_id ? "Account" : "Guest"}${r.invoice_no ? " · " + r.invoice_no : ""}</small></td>
            <td>${r.company || r.name}<small>${r.company ? r.name + " · " : ""}${r.email} · ${r.phone}</small></td><td>${fmtTime(r.created_at)}</td><td class="r">${r.item_count}</td>
            <td class="r">${r.quoted_at ? inr(r.total) : r.priced ? html`<span class="muted">${inr(r.total)} draft</span>` : "—"}${r.payment_status && r.order_status !== "cancelled" ? html`<small>${r.payment_status === "paid" ? "Paid" : inr0(r.balance) + " due"}</small>` : ""}</td>
            <td>${chip(r.status)} ${r.order_status ? chip(r.order_status) : ""}</td><td>${r.assigned_name || html`<span class="muted">—</span>`}</td></tr>`; })}
        </tbody></table></div>` : html`<p class="empty">No quotes here.</p>`}</section>${pager(list, base)}`);
      clickRows();
      $("#qsearch").onsubmit = function (e) { e.preventDefault(); location.hash = "#/quotes?" + qs(Object.assign({ status: f.status }, formObj(this))); };
      $("#new-q").onclick = newQuoteDialog;
      if (q.get("new")) newQuoteDialog();
    }).catch(fail);
  }
  function dialog(title, body, okLabel, onOk, opts) {
    opts = opts || {};
    var dlg = document.createElement("dialog");
    if (opts.wide) dlg.className = "wide";
    dlg.innerHTML = html`<form method="dialog" novalidate><div class="dlg-h"><h2>${title}</h2><button class="btn btn-s" type="button" data-x>Close</button></div><div class="dlg-b">${body}<p class="err" data-err hidden></p></div>
      <div class="dlg-f">${okLabel ? html`<button class="btn" type="button" data-x>Cancel</button><button class="btn btn-p" type="submit">${okLabel}</button>` : html`<button class="btn btn-p" type="button" data-x>Done</button>`}</div></form>`.__raw;
    document.body.appendChild(dlg);
    var form = $("form", dlg);
    $$("[data-x]", dlg).forEach(function (b) { b.onclick = function () { dlg.close(); }; });
    dlg.addEventListener("close", function () { dlg.remove(); if (opts.onClose) opts.onClose(); });
    form.onsubmit = function (e) {
      e.preventDefault();
      if (!onOk) return dlg.close();
      var btn = $('[type="submit"]', form); busy(btn, true);
      var err = $("[data-err]", dlg); err.hidden = true;
      Promise.resolve(onOk(formObj(form), form, dlg)).then(function (keep) { if (keep === "keep") busy(btn, false); else dlg.close(); }).catch(function (x) { busy(btn, false); err.textContent = x.message; err.hidden = false; });
    };
    dlg.showModal();
    var first = $("input:not([type=hidden]), select, textarea", dlg); if (first && !opts.noFocus) first.focus();
    return dlg;
  }
  function newQuoteDialog() {
    dialog("Record a phone / WhatsApp enquiry", html`<div class="grid g2">
      <label class="f"><span>Customer name</span><input type="text" name="name" required></label>
      <label class="f"><span>Company</span><input type="text" name="company"></label>
      <label class="f"><span>Email</span><input type="email" name="email" required><small>The quotation link is sent here.</small></label>
      <label class="f"><span>Phone</span><input type="tel" name="phone" required></label>
      <label class="f"><span>Delivery location</span><input type="text" name="location"></label>
      <label class="f"><span>Received via</span><select name="source"><option value="phone">Phone</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="visit">Visit / walk-in</option></select></label>
      <label class="f span2"><span>Requirement</span><textarea name="message" rows="3"></textarea></label></div>
      <p class="muted small" style="margin-top:10px">After saving, add the lines and prices on the next screen.</p>`, "Create quote", function (o) {
      return A("/quotes", { body: o }).then(function (r) { location.hash = "#/quotes/" + r.id; });
    });
  }

  // ---------------------------------------------------------------- quote detail
  var productIndex = null;
  function loadProducts() { return productIndex ? Promise.resolve(productIndex) : A("/catalog").then(function (c) { productIndex = c.products; return productIndex; }); }

  function quoteDetail(id) {
    Promise.all([A("/quotes/" + id), loadProducts()]).then(function (res) {
      var q = res[0], prods = res[1];
      var locked = q.status === "accepted";
      var items = q.items.map(function (i) { return { product_name: i.product_name, product_slug: i.product_slug, variant: i.variant, qty: i.qty, unit: i.unit, notes: i.notes, unit_price: i.unit_price == null ? "" : i.unit_price, lead_time: i.lead_time }; });
      var custLink = location.origin + q.link;
      var t = q.totals;
      var listPrice = function (slug) { var p = prods.filter(function (x) { return x.slug === slug; })[0]; return p && p.list_price != null ? p.list_price : null; };

      page("quotes", "Quote " + q.ref, html`
        <a class="btn" href="${q.link}" target="_blank" rel="noopener">Customer view</a>
        ${q.quoted_at ? html`<a class="btn" href="/quote/${q.ref}/print?k=${q.access_key}" target="_blank" rel="noopener">Quotation PDF</a>` : ""}
        ${q.invoice_no ? html`<a class="btn" href="/quote/${q.ref}/print?doc=proforma&k=${q.access_key}" target="_blank" rel="noopener">Proforma PDF</a>` : ""}
        <button class="btn" type="button" id="copy-link">Copy customer link</button>
        <button class="btn" type="button" id="dup-q">Copy as new quote</button>
        ${isAdmin() ? html`<button class="btn btn-d" type="button" id="del-q">Delete</button>` : ""}`, html`
        <p style="margin:-8px 0 16px">${chip(q.status)} ${q.order_status ? chip(q.order_status) : ""} ${locked && q.order_status !== "cancelled" ? chip(t.payment_status) : ""} <span class="muted small">Received ${fmtTime(q.created_at)} ${q.source !== "website" ? "via " + q.source : "from the website"}${q.customer ? html` · account <a href="#/customers/${q.customer.id}">${q.customer.email}</a>` : " · guest"}</span></p>
        <div class="cols"><div>
          <section class="card"><div class="card-h"><h2>Lines and prices</h2><span class="muted small">Prices exclude GST. Leave a price empty to keep the line unpriced.</span></div>
            <div class="tw"><table class="lines"><thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Unit price (₹)</th><th>Delivery</th><th class="r">Amount</th><th></th></tr></thead><tbody id="lines"></tbody></table></div>
            ${locked ? html`<p class="muted small" style="margin-top:8px">The quotation was accepted, so its lines are locked. Use "Copy as new quote" for a revised order.</p>` : html`<div class="toolbar" style="margin-top:10px"><input type="search" id="add-line" list="prod-list" placeholder="Add a line: type a product name or any item" style="max-width:420px"><datalist id="prod-list">${prods.map(function (p) { return html`<option value="${p.name}">`; })}</datalist><button class="btn" type="button" id="add-line-btn">+ Add line</button><button class="btn" type="button" id="fill-prices" title="Fill empty prices from each product's list price">Fill list prices</button></div>`}
            <table class="totals"><tbody id="totals"></tbody></table>
          </section>
          <section class="card"><h2 style="margin-bottom:12px">Quotation details</h2>
            <form id="qform" class="grid g4">
              <label class="f"><span>GST %</span><input type="number" name="gst_rate" min="0" step="0.01" value="${q.gst_rate}"></label>
              <label class="f"><span>Discount (₹)</span><input type="number" name="discount" min="0" step="0.01" value="${q.discount}"></label>
              <label class="f"><span>Freight / packing (₹)</span><input type="number" name="freight" min="0" step="0.01" value="${q.freight}"></label>
              <label class="f"><span>Valid until</span><input type="date" name="valid_until" value="${q.valid_until || ""}"><small>Default: today + validity days.</small></label>
              <label class="f span2"><span>Message to customer</span><textarea name="customer_note" rows="4" placeholder="Shown on the quotation and in the email">${q.customer_note}</textarea></label>
              <label class="f span2"><span>Terms</span><textarea name="terms" rows="4">${q.terms}</textarea></label>
              <label class="f span2"><span>Internal note (never shown to customer)</span><textarea name="admin_note" rows="2">${q.admin_note}</textarea></label>
              <label class="f"><span>Customer PO number</span><input type="text" name="po_number" value="${q.po_number}"></label>
              <label class="f"><span>Handled by</span><select name="assigned_to"><option value="">Not assigned</option>${q.team.map(function (u) { return html`<option value="${u.id}"${raw(u.id === q.assigned_to ? " selected" : "")}>${u.name}</option>`; })}</select></label>
            </form>
            <div class="actions" style="margin-top:14px">
              <button class="btn btn-n" type="button" id="save-q">Save draft</button>
              ${locked ? "" : html`<button class="btn btn-p" type="button" id="send-q">${q.quoted_at ? "Save and resend quotation" : "Save and send quotation"}</button>`}
              <span class="muted small">${q.quoted_at ? "Last sent " + fmtTime(q.quoted_at) : "Not sent yet"}</span>
            </div>
          </section>
          ${locked ? html`<section class="card"><h2 style="margin-bottom:12px">Order and dispatch</h2>
            <form id="oform" class="grid g2">
              <label class="f"><span>Order status</span><select name="order_status">${["processing", "dispatched", "delivered", "cancelled"].map(function (s) { return html`<option value="${s}"${raw(q.order_status === s ? " selected" : "")}>${STATUS[s]}</option>`; })}</select></label>
              <label class="f"><span>Dispatch details (shown to customer)</span><input type="text" name="tracking" value="${q.tracking}" placeholder="Transporter, LR / AWB number, invoice no."></label>
              <label class="f span2"><span>Note for the customer (optional)</span><input type="text" name="note"></label>
              <label class="check"><input type="checkbox" name="notify" checked> Email the customer about this update</label>
              <div><button class="btn btn-p" type="submit">Update order</button></div>
            </form></section>
          <section class="card"><div class="card-h"><h2>Payments</h2><div class="actions"><button class="btn btn-s btn-p" type="button" id="add-pay">+ Record payment</button></div></div>
            <div class="paybox"><div><span>Order total</span><b>${inr(t.total)}</b></div><div><span>Received</span><b>${inr(t.paid)}</b></div><div class="${t.balance > 0.5 ? "due" : "ok"}"><span>${t.balance < -0.5 ? "Overpaid" : "Balance"}</span><b>${inr(Math.abs(t.balance))}</b></div></div>
            ${q.payments.length ? html`<div class="tw"><table><thead><tr><th>Date</th><th class="r">Amount</th><th>Method</th><th>Reference</th><th>Recorded by</th><th></th></tr></thead><tbody>
            ${q.payments.map(function (p) { return html`<tr><td>${fmtDate(p.paid_on)}</td><td class="r">${inr(p.amount)}</td><td>${p.method}</td><td>${p.reference}${p.note ? html`<small>${p.note}</small>` : ""}</td><td>${p.created_by}</td><td class="r">${isAdmin() ? html`<button class="link link-d" type="button" data-del-pay="${p.id}">Remove</button>` : ""}</td></tr>`; })}
            </tbody></table></div>` : html`<p class="muted small">No payments recorded yet.</p>`}</section>
          <section class="card"><div class="card-h"><h2>Proforma invoice</h2></div>
            ${q.invoice_no ? html`<p>Invoice <b>${q.invoice_no}</b> issued ${fmtDate(q.invoice_date)}.</p><div class="actions" style="margin-top:10px"><a class="btn" href="/quote/${q.ref}/print?doc=proforma&k=${q.access_key}" target="_blank" rel="noopener">Open / print</a><button class="btn" type="button" id="mail-inv">Email it to the customer</button></div>`
              : html`<p class="muted small">Gives this order the next invoice number and a printable proforma invoice with your bank details (Settings).</p><div class="actions" style="margin-top:10px"><button class="btn btn-p" type="button" id="make-inv">Issue proforma invoice</button><label class="check"><input type="checkbox" id="inv-notify" checked> Email it to the customer</label></div>`}</section>` : ""}
        </div><div>
          <section class="card"><div class="card-h"><h2>Customer</h2><button class="link" type="button" id="edit-cust">Edit</button></div>
            <dl class="kv"><dt>Name</dt><dd>${q.name}</dd>${q.company ? html`<dt>Company</dt><dd>${q.company}</dd>` : ""}
              <dt>Email</dt><dd><a href="mailto:${q.email}?subject=${encodeURIComponent("Quote " + q.ref)}">${q.email}</a></dd>
              <dt>Phone</dt><dd><a href="tel:${q.phone}">${q.phone}</a> · <a href="https://wa.me/${q.phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}?text=${encodeURIComponent("Hello " + q.name + ", regarding your quote " + q.ref + ": " + custLink)}" target="_blank" rel="noopener">WhatsApp</a></dd>
              ${q.location ? html`<dt>Delivery</dt><dd>${q.location}</dd>` : ""}${q.gstin ? html`<dt>GSTIN</dt><dd>${q.gstin}</dd>` : ""}</dl>
            ${q.message ? html`<div class="msg-body small">${q.message}</div>` : ""}
            ${q.related.length ? html`<h3 class="h3s">Other quotes from this customer</h3><ul class="mini-list">${q.related.map(function (r) { return html`<li><a href="#/quotes/${r.id}">${r.ref}</a> ${chip(r.order_status || r.status)} <span class="muted small">${fmtDate(r.created_at)}</span></li>`; })}</ul>` : ""}</section>
          <section class="card"><h2 style="margin-bottom:10px">Change status</h2>
            <div class="grid"><select id="set-status">${["new", "reviewing", "quoted", "accepted", "rejected", "closed"].map(function (s) { return html`<option value="${s}"${raw(q.status === s ? " selected" : "")}>${STATUS[s]}</option>`; })}</select>
            <label class="check"><input type="checkbox" id="status-notify"> Email the customer</label>
            <button class="btn" type="button" id="set-status-btn">Update status</button>
            <p class="muted small">Use this to mark a quote accepted by phone or PO, or to close it.</p></div></section>
          <section class="card"><h2 style="margin-bottom:10px">History</h2>
            <ol class="timeline">${q.events.slice().reverse().map(function (e) { return html`<li class="${e.public ? "" : "priv"}"><b>${e.text || STATUS[e.kind] || e.kind}</b><small>${fmtTime(e.at)}${e.actor ? " · " + e.actor : ""}${e.public ? "" : " · internal"}</small></li>`; })}</ol>
            <form id="nform" class="grid"><input type="text" name="note" placeholder="Add a note" required><label class="check"><input type="checkbox" name="public"> Show this note to the customer</label><button class="btn btn-s" type="submit">Add note</button></form></section>
        </div></div>`, ["Quotes & orders", "#/quotes"]);

      function lineRow(it, i) {
        var amt = it.unit_price === "" ? "" : inr(Number(it.unit_price) * Number(it.qty));
        var lp = it.product_slug ? listPrice(it.product_slug) : null;
        var dis = raw(locked ? "disabled" : "");
        return html`<tr data-i="${i}">
          <td><input type="text" data-k="product_name" value="${it.product_name}" ${dis} aria-label="Item"><input type="text" data-k="variant" value="${it.variant}" placeholder="Options / model" ${dis} style="margin-top:4px" aria-label="Options"><input type="text" data-k="notes" value="${it.notes}" placeholder="Customer notes" ${dis} style="margin-top:4px" aria-label="Notes">
            ${it.product_slug ? html`<small><a href="/products/${it.product_slug}.html" target="_blank" rel="noopener">View product</a>${lp != null ? " · list price " + inr(lp) : ""}</small>` : html`<small>Unlisted item</small>`}</td>
          <td><input class="w-qty" type="number" min="0.001" step="any" data-k="qty" value="${it.qty}" ${dis} aria-label="Quantity"></td>
          <td><input class="w-unit" type="text" data-k="unit" value="${it.unit}" ${dis} aria-label="Unit"></td>
          <td><input class="w-price" type="number" min="0" step="0.01" data-k="unit_price" value="${it.unit_price}" ${dis} aria-label="Unit price"></td>
          <td><input class="w-lead" type="text" data-k="lead_time" value="${it.lead_time}" placeholder="e.g. 2 weeks" ${dis} aria-label="Delivery time"></td>
          <td class="r" data-amt>${amt}</td>
          <td>${locked ? "" : html`<button class="link link-d" type="button" data-rm aria-label="Remove line">Remove</button>`}</td></tr>`;
      }
      function drawLines() { $("#lines").innerHTML = items.length ? val(items.map(lineRow)) : '<tr><td colspan="7" class="muted">No lines yet. Add one below.</td></tr>'; drawTotals(); }
      function drawTotals() {
        var f = formObj($("#qform"));
        var priced = items.length && items.every(function (i) { return i.unit_price !== "" && i.unit_price != null; });
        var sub = items.reduce(function (s, i) { return s + (Number(i.unit_price) || 0) * (Number(i.qty) || 0); }, 0);
        var taxable = Math.max(0, sub - (Number(f.discount) || 0)) + (Number(f.freight) || 0);
        var gst = taxable * (Number(f.gst_rate) || 0) / 100;
        $("#totals").innerHTML = html`<tr><td>Subtotal</td><td class="r">${inr(sub)}</td></tr>${Number(f.discount) ? html`<tr><td>Discount</td><td class="r">− ${inr(f.discount)}</td></tr>` : ""}${Number(f.freight) ? html`<tr><td>Freight / packing</td><td class="r">${inr(f.freight)}</td></tr>` : ""}
          <tr><td>GST (${num(f.gst_rate)}%)</td><td class="r">${inr(gst)}</td></tr><tr class="g"><td>Total</td><td class="r">${inr(taxable + gst)}</td></tr>
          ${priced ? "" : html`<tr><td colspan="2" class="muted small">${items.length ? "Some lines have no price yet." : ""}</td></tr>`}`.__raw;
      }
      drawLines();
      $("#lines").addEventListener("input", function (e) {
        var tr = e.target.closest("tr[data-i]"); if (!tr) return;
        var it = items[tr.dataset.i]; it[e.target.dataset.k] = e.target.value;
        $("[data-amt]", tr).textContent = it.unit_price === "" ? "" : inr(Number(it.unit_price) * Number(it.qty));
        drawTotals();
      });
      $("#lines").addEventListener("click", function (e) {
        if (!e.target.closest("[data-rm]")) return;
        items.splice(Number(e.target.closest("tr").dataset.i), 1); drawLines();
      });
      $("#qform").addEventListener("input", drawTotals);
      var addInput = $("#add-line");
      function addLine() {
        var name = addInput.value.trim(); if (!name) { addInput.focus(); return; }
        var p = prods.filter(function (x) { return x.name.toLowerCase() === name.toLowerCase(); })[0];
        items.push({ product_name: p ? p.name : name, product_slug: p ? p.slug : null, variant: "", qty: p ? p.moq || 1 : 1, unit: p ? p.unit : "pcs", notes: "", unit_price: p && p.list_price != null ? p.list_price : "", lead_time: "" });
        addInput.value = ""; drawLines();
        var rows = $$("#lines tr"); var last = rows[rows.length - 1]; if (last) $("[data-k=unit_price]", last).focus();
      }
      if (addInput) {
        $("#add-line-btn").onclick = addLine; addInput.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); addLine(); } };
        $("#fill-prices").onclick = function () {
          var n = 0;
          items.forEach(function (it) { if (it.unit_price === "" && it.product_slug) { var lp = listPrice(it.product_slug); if (lp != null) { it.unit_price = lp; n++; } } });
          drawLines(); toast(n ? n + " price" + (n > 1 ? "s" : "") + " filled from list prices" : "No list prices to fill. Set them on each product.", !n);
        };
      }

      function save() {
        var body = formObj($("#qform"));
        if (!locked) body.items = items;
        return A("/quotes/" + q.id, { method: "PUT", body: body });
      }
      var reload = function () { quoteDetail(q.id); };
      $("#save-q").onclick = function () { var b = this; busy(b, true); save().then(function () { toast("Saved"); reload(); }).catch(function (e) { busy(b, false); fail(e); }); };
      if ($("#send-q")) $("#send-q").onclick = function () {
        var b = this;
        if (!confirm("Send this quotation to " + q.email + "? The customer can then view and accept it online.")) return;
        busy(b, true, "Sending…");
        save().then(function () { return A("/quotes/" + q.id + "/send", { body: {} }); }).then(function () { toast("Quotation sent"); reload(); }).catch(function (e) { busy(b, false); fail(e); });
      };
      if ($("#oform")) $("#oform").onsubmit = function (e) {
        e.preventDefault(); var o = formObj(this);
        A("/quotes/" + q.id + "/status", { body: o }).then(function () { toast("Order updated"); reload(); }).catch(fail);
      };
      if ($("#add-pay")) $("#add-pay").onclick = function () {
        dialog("Record a payment for " + q.ref, html`<div class="grid g2">
          <label class="f"><span>Amount received (₹)</span><input type="number" name="amount" min="0.01" step="0.01" value="${t.balance > 0 ? t.balance.toFixed(2) : ""}" required></label>
          <label class="f"><span>Date received</span><input type="date" name="paid_on" value="${today()}"></label>
          <label class="f"><span>Method</span><select name="method"><option>Bank transfer (NEFT / RTGS / IMPS)</option><option>UPI</option><option>Cheque</option><option>Cash</option><option>Card</option><option>Other</option></select></label>
          <label class="f"><span>Reference</span><input type="text" name="reference" placeholder="UTR, cheque no., receipt no."></label>
          <label class="f span2"><span>Note (internal)</span><input type="text" name="note"></label></div>
          <p class="muted small" style="margin-top:10px">Balance before this payment: ${inr(t.balance)}. The customer sees the paid amount and balance on their order page.</p>`, "Save payment", function (o) {
          return A("/quotes/" + q.id + "/payments", { body: o }).then(function () { toast("Payment recorded"); reload(); });
        });
      };
      $$("[data-del-pay]").forEach(function (b) { b.onclick = function () { if (confirm("Remove this payment record?")) A("/payments/" + b.dataset.delPay, { method: "DELETE" }).then(function () { toast("Payment removed"); reload(); }).catch(fail); }; });
      if ($("#make-inv")) $("#make-inv").onclick = function () {
        var b = this; busy(b, true, "Issuing…");
        A("/quotes/" + q.id + "/invoice", { body: { notify: $("#inv-notify").checked } }).then(function (r) { toast("Proforma invoice " + r.invoice_no + " issued"); reload(); }).catch(function (e) { busy(b, false); fail(e); });
      };
      if ($("#mail-inv")) $("#mail-inv").onclick = function () {
        if (!confirm("Email proforma invoice " + q.invoice_no + " to " + q.email + "?")) return;
        A("/quotes/" + q.id + "/invoice", { body: { notify: true } }).then(function () { toast("Invoice emailed"); }).catch(fail);
      };
      $("#set-status-btn").onclick = function () {
        var s = $("#set-status").value; if (s === q.status) return;
        A("/quotes/" + q.id + "/status", { body: { status: s, notify: $("#status-notify").checked } }).then(function () { toast("Status updated"); refreshCounts().then(reload); }).catch(fail);
      };
      $("#nform").onsubmit = function (e) {
        e.preventDefault(); var o = formObj(this); if (!o.note.trim()) return;
        A("/quotes/" + q.id + "/status", { body: { note: o.note.trim(), public: o.public } }).then(reload).catch(fail);
      };
      $("#copy-link").onclick = function () { copyText(custLink, "Customer link copied"); };
      $("#dup-q").onclick = function () {
        if (!confirm("Make a new quote with the same customer and lines (prices kept)?")) return;
        A("/quotes/" + q.id + "/duplicate", { body: {} }).then(function (r) { toast("New quote created"); location.hash = "#/quotes/" + r.id; }).catch(fail);
      };
      if ($("#del-q")) $("#del-q").onclick = function () {
        if (!confirm("Delete quote " + q.ref + " permanently, with its history and payments? This cannot be undone.")) return;
        A("/quotes/" + q.id, { method: "DELETE" }).then(function () { toast("Deleted"); location.hash = "#/quotes"; }).catch(fail);
      };
      $("#edit-cust").onclick = function () {
        dialog("Customer details", html`<div class="grid g2">
          <label class="f"><span>Name</span><input type="text" name="name" value="${q.name}" required></label><label class="f"><span>Company</span><input type="text" name="company" value="${q.company}"></label>
          <label class="f"><span>Email</span><input type="email" name="email" value="${q.email}" required></label><label class="f"><span>Phone</span><input type="tel" name="phone" value="${q.phone}" required></label>
          <label class="f"><span>Delivery location</span><input type="text" name="location" value="${q.location}"></label><label class="f"><span>GSTIN</span><input type="text" name="gstin" value="${q.gstin}"></label></div>`, "Save", function (o) {
          return A("/quotes/" + q.id, { method: "PUT", body: o }).then(function () { toast("Saved"); reload(); });
        });
      };
    }).catch(fail);
  }

  // ---------------------------------------------------------------- products
  var catalogCache = null;
  function loadCatalog(force) { return !force && catalogCache ? Promise.resolve(catalogCache) : A("/catalog").then(function (c) { catalogCache = c; productIndex = c.products; return c; }); }
  function catOptions(c, selected) {
    return c.groups.map(function (g) { return html`<optgroup label="${g.name}">${c.categories.filter(function (x) { return x.group_slug === g.slug; }).map(function (x) { return html`<option value="${x.id}"${raw(String(x.id) === String(selected) ? " selected" : "")}>${x.name}</option>`; })}</optgroup>`; });
  }

  function products(q) {
    loadCatalog(true).then(function (c) {
      var cat = q.get("cat") || "", term = (q.get("q") || "").toLowerCase(), show = q.get("show") || "";
      var list = c.products.filter(function (p) {
        return (!cat || String(p.category_id) === cat) && (!show || (show === "hidden" ? !p.active : show === "featured" ? p.featured : show === "noprice" ? p.list_price == null : show === "nophoto" ? !p.image : true)) &&
          (!term || (p.name + " " + p.slug + " " + p.brand + " " + p.sku + " " + p.summary).toLowerCase().indexOf(term) > -1);
      });
      page("products", "Products", html`<a class="btn" href="/api/admin/products.csv">Export CSV</a>${isAdmin() ? html`<button class="btn" type="button" id="imp">Import CSV</button>` : ""}<a class="btn btn-p" href="#/products/new">+ Add product</a>`, html`
        <form class="toolbar" id="pfilter">
          <input type="search" name="q" value="${q.get("q") || ""}" placeholder="Search name, brand, part number">
          <select name="cat"><option value="">All categories</option>${catOptions(c, cat)}</select>
          <select name="show"><option value="">All</option>${[["featured", "Featured"], ["hidden", "Hidden"], ["noprice", "No list price"], ["nophoto", "No photo"]].map(function (o) { return html`<option value="${o[0]}"${raw(show === o[0] ? " selected" : "")}>${o[1]}</option>`; })}</select>
          <button class="btn" type="submit">Filter</button><span class="muted small">${list.length} of ${c.products.length}</span></form>
        <div class="bulkbar" id="bulkbar" hidden><b id="bulk-n">0 selected</b>
          <button class="btn btn-s" type="button" data-bulk="show">Show</button><button class="btn btn-s" type="button" data-bulk="hide">Hide</button>
          <button class="btn btn-s" type="button" data-bulk="feature">Feature</button><button class="btn btn-s" type="button" data-bulk="unfeature">Unfeature</button>
          <button class="btn btn-s" type="button" data-bulk="move">Move to category…</button><button class="btn btn-s" type="button" data-bulk="price">Change list price %…</button>
          ${isAdmin() ? html`<button class="btn btn-s btn-d" type="button" data-bulk="delete">Delete</button>` : ""}<button class="link" type="button" id="bulk-clear">Clear</button></div>
        <section class="card" style="padding:0"><div class="tw"><table><thead><tr><th><input type="checkbox" id="sel-all" aria-label="Select all"></th><th></th><th>Product</th><th>Category</th><th>Brand / part</th><th class="r">List price</th><th class="r">Views</th><th>Featured</th><th>Live</th></tr></thead><tbody>
          ${list.map(function (p) { var cc = c.categories.filter(function (x) { return x.id === p.category_id; })[0] || {}; return html`<tr class="click ${p.active ? "" : "off"}" data-href="#/products/${p.id}">
            <td><input type="checkbox" data-sel="${p.id}" aria-label="Select ${p.name}"></td>
            <td><img class="thumb" src="${imgUrl(p.image, true)}" alt="" loading="lazy"></td><td><a href="#/products/${p.id}"><b>${p.name}</b></a><small>/products/${p.slug}.html</small></td>
            <td>${cc.name || "?"}${cc.active === false ? html` <span class="chip chip-off">hidden</span>` : ""}</td><td>${p.brand || ""}<small>${p.sku}</small></td>
            <td class="r">${p.list_price != null ? inr(p.list_price) : html`<span class="muted">—</span>`}</td><td class="r">${p.views}</td>
            <td><input type="checkbox" data-t="featured" data-id="${p.id}"${raw(p.featured ? " checked" : "")} aria-label="Featured"></td>
            <td><input type="checkbox" data-t="active" data-id="${p.id}"${raw(p.active ? " checked" : "")} aria-label="Shown on website"></td></tr>`; })}
        </tbody></table></div>${list.length ? "" : html`<p class="empty">No products match.</p>`}</section>`);
      clickRows();
      $("#pfilter").onsubmit = function (e) { e.preventDefault(); location.hash = "#/products?" + qs(formObj(this)); };
      $$("[data-t]").forEach(function (cb) {
        cb.onchange = function () { var b = {}; b[cb.dataset.t] = cb.checked; A("/products/" + cb.dataset.id, { method: "PATCH", body: b }).then(function () { toast("Saved"); cb.closest("tr").classList.toggle("off", cb.dataset.t === "active" && !cb.checked); }).catch(fail); };
      });
      // bulk selection
      var selected = function () { return $$("[data-sel]:checked").map(function (x) { return Number(x.dataset.sel); }); };
      var upd = function () { var n = selected().length; $("#bulkbar").hidden = !n; $("#bulk-n").textContent = n + " selected"; };
      $$("[data-sel]").forEach(function (x) { x.onchange = upd; });
      $("#sel-all").onchange = function () { var on = this.checked; $$("[data-sel]").forEach(function (x) { x.checked = on; }); upd(); };
      $("#bulk-clear").onclick = function () { $$("[data-sel]").forEach(function (x) { x.checked = false; }); $("#sel-all").checked = false; upd(); };
      var runBulk = function (body) { return A("/products/bulk", { body: body }).then(function (r) { toast(r.count + " products updated"); route(); }); };
      $$("[data-bulk]").forEach(function (b) {
        b.onclick = function () {
          var ids = selected(), act = b.dataset.bulk;
          if (act === "move") return dialog("Move " + ids.length + " products", html`<label class="f"><span>New category</span><select name="category_id">${catOptions(c, "")}</select></label>`, "Move", function (o) { return runBulk({ ids: ids, action: "move", category_id: Number(o.category_id) }); });
          if (act === "price") return dialog("Change list prices of " + ids.length + " products", html`<label class="f"><span>Change by %</span><input type="number" name="percent" step="0.1" placeholder="e.g. 5 to raise by 5%, -10 to lower by 10%" required><small>Only products that already have a list price are changed. Prices are rounded to paise.</small></label>`, "Apply", function (o) { return runBulk({ ids: ids, action: "price", percent: Number(o.percent) }); });
          if (act === "delete" && !confirm("Delete " + ids.length + " products permanently? Existing quotes keep the item names. To hide them instead, use Hide.")) return;
          runBulk({ ids: ids, action: act }).catch(fail);
        };
      });
      if ($("#imp")) $("#imp").onclick = importDialog;
    }).catch(fail);
  }
  function importDialog() {
    var text = "";
    var dlg = dialog("Import products from CSV", html`<p>Use <b>Export CSV</b> first, edit the file in Excel or Google Sheets, save it as CSV, then choose it here.</p>
      <ul class="small muted" style="margin:8px 0 12px 18px"><li>Rows are matched by <b>slug</b> (the product's web address). A new slug adds a product.</li><li>Only the columns in the file are changed. <b>category</b> is the category's web address or name.</li><li>Options and specs: <code>Label: value | Label: value</code>. featured / active: 1 or 0.</li><li>Nothing is saved if any row has a mistake.</li></ul>
      <input type="file" id="csv-file" accept=".csv,text/csv"><div id="imp-result" class="small" style="margin-top:12px"></div>`, "Check file", function (_o, _f, d) {
      if (!text) throw new Error("Choose a CSV file first.");
      var go = $('[type="submit"]', d).dataset.go === "1";
      return A("/products/import", { body: { csv: text, dryRun: !go } }).then(function (r) {
        var box = $("#imp-result", d);
        box.innerHTML = val(html`<p><b>${r.created}</b> new products, <b>${r.updated}</b> updated${r.errors.length ? html`, <b class="err">${r.errors.length} problem${r.errors.length > 1 ? "s" : ""}</b>` : ""}.</p>
          ${r.errors.length ? html`<ul class="err">${r.errors.slice(0, 20).map(function (e) { return html`<li>Line ${e.line}: ${e.error}</li>`; })}</ul><p>Fix these in the file and choose it again.</p>` : ""}`);
        var btn = $('[type="submit"]', d);
        if (r.saved) { toast("Import saved"); d.close(); route(); return; }
        if (!r.errors.length) { btn.dataset.go = "1"; btn.dataset.l = "Import now"; box.insertAdjacentHTML("beforeend", "<p>Looks good. Click <b>Import now</b> to save.</p>"); }
        return "keep";
      });
    }, { wide: true });
    $("#csv-file", dlg).onchange = function () {
      var f = this.files[0]; if (!f) return;
      readFile(f).then(function (t) { text = t; var b = $('[type="submit"]', dlg); b.dataset.go = ""; b.textContent = "Check file"; $("#imp-result", dlg).textContent = "File loaded: " + f.name + ". Click Check file."; });
    };
  }

  function pairRows(name, pairs, ph) {
    return html`<div class="pairs" data-pairs="${name}">${(pairs.length ? pairs : [["", ""]]).map(function (p) { return pairRow(p, ph); })}</div><button class="link" type="button" data-add-pair="${name}" style="margin-top:6px">+ Add row</button>`;
  }
  function pairRow(p, ph) { return html`<div class="pair"><input type="text" value="${p[0]}" placeholder="${ph[0]}" aria-label="Label"><input type="text" value="${p[1]}" placeholder="${ph[1]}" aria-label="Value"><button class="btn btn-s" type="button" data-rm-pair aria-label="Remove row">×</button></div>`; }
  function readPairs(name) { return $$('[data-pairs="' + name + '"] .pair').map(function (r) { var i = $$("input", r); return [i[0].value.trim(), i[1].value.trim()]; }).filter(function (p) { return p[0] && p[1]; }); }

  function productEdit(id) {
    loadCatalog(true).then(function (c) {
      var isNew = id === "new";
      var p = isNew ? { name: "", slug: "", category_id: c.categories[0] && c.categories[0].id, summary: "", description: "", options: [], specs: [], brand: "", sku: "", unit: "pcs", moq: 1, list_price: null, featured: false, active: true, sort: 0, image: null }
        : c.products.filter(function (x) { return String(x.id) === id; })[0];
      if (!p) { page("products", "Product not found", "", html`<p><a href="#/products">Back to products</a></p>`); return; }
      page("products", isNew ? "Add product" : p.name, isNew ? "" : html`<a class="btn" href="/products/${p.slug}.html" target="_blank" rel="noopener">View on site</a><button class="btn" type="button" id="dup-p">Duplicate</button>${isAdmin() ? html`<button class="btn btn-d" type="button" id="del-p">Delete</button>` : ""}`, html`
        <form id="pform" novalidate><div class="cols"><div>
          <section class="card"><div class="grid g2">
            <label class="f span2"><span>Product name</span><input type="text" name="name" value="${p.name}" required maxlength="200"></label>
            <label class="f"><span>Category</span><select name="category_id">${catOptions(c, p.category_id)}</select></label>
            <label class="f"><span>Web address</span><input type="text" name="slug" value="${p.slug}" placeholder="made from the name"><small>/products/<b>this-part</b>.html. Changing it breaks old links.</small></label>
            <label class="f span2"><span>Short summary</span><input type="text" name="summary" value="${p.summary}" maxlength="400"><small>Shown on product cards and in search results.</small></label>
            <label class="f span2"><span>Description</span><textarea name="description" rows="6" maxlength="5000">${p.description}</textarea></label>
          </div></section>
          <section class="card"><h2>Options customers can choose</h2><p class="muted small" style="margin:4px 0 10px">Separate choices with commas, e.g. Power: 5 HP, 10 HP, 15 HP. They appear as drop-downs on the product page.</p>
            ${pairRows("options", p.options, ["Option, e.g. Power", "Choices, e.g. 5 HP, 10 HP"])}</section>
          <section class="card"><h2>Technical specifications</h2><p class="muted small" style="margin:4px 0 10px">Extra rows for the details table, e.g. Body material: Cast iron.</p>
            ${pairRows("specs", p.specs, ["Specification", "Value"])}</section>
        </div><div>
          <section class="card"><h2 style="margin-bottom:10px">Visibility</h2><div class="grid">
            <label class="check"><input type="checkbox" name="active"${raw(p.active ? " checked" : "")}> Show on website</label>
            <label class="check"><input type="checkbox" name="featured"${raw(p.featured ? " checked" : "")}> Featured on home page</label>
            <label class="f"><span>Sort order</span><input type="number" name="sort" value="${p.sort}"><small>Lower numbers first within the category.</small></label></div></section>
          <section class="card"><h2 style="margin-bottom:10px">Image</h2>
            ${isNew ? html`<p class="muted small">Save the product first, then upload its image.</p>` : html`<div class="img-edit"><img id="pimg" src="${imgUrl(p.image)}" alt=""><div class="drop" id="drop"><p>Drop a JPG, PNG or WebP here</p><label class="btn btn-s" style="margin-top:8px">Choose file<input type="file" id="pfile" accept="image/jpeg,image/png,image/webp" hidden></label></div></div>
              <div class="grid" style="margin-top:10px"><label class="check"><input type="radio" name="fit" value="contain" checked form="none"> Show the whole product on white</label><label class="check"><input type="radio" name="fit" value="cover" form="none"> Fill the square (crop the edges of a scene photo)</label></div>
              <p class="muted small" style="margin-top:8px">Use photos 1600 px or larger for HD. They are optimised automatically (up to 20 MB).</p>`}</section>
          <section class="card"><h2 style="margin-bottom:10px">Ordering and pricing</h2><div class="grid g2">
            <label class="f"><span>Brand</span><input type="text" name="brand" value="${p.brand}"></label>
            <label class="f"><span>Part / model no.</span><input type="text" name="sku" value="${p.sku}"></label>
            <label class="f"><span>Unit</span><input type="text" name="unit" value="${p.unit}" list="units"><datalist id="units"><option value="pcs"><option value="set"><option value="m"><option value="kg"><option value="roll"><option value="box"><option value="lot"></datalist></label>
            <label class="f"><span>Minimum order</span><input type="number" name="moq" min="1" value="${p.moq}"></label>
            <label class="f span2"><span>List price (₹, before GST)</span><input type="number" name="list_price" min="0" step="0.01" value="${p.list_price == null ? "" : p.list_price}"><small>Internal only, never shown on the website. Fills in automatically when you add this product to a quotation.</small></label></div></section>
          <div class="actions"><button class="btn btn-p" type="submit">${isNew ? "Create product" : "Save changes"}</button><a class="btn" href="#/products">Cancel</a></div>
        </div></div></form>`, ["Products", "#/products"]);

      $$("[data-add-pair]").forEach(function (b) { b.onclick = function () { var box = $('[data-pairs="' + b.dataset.addPair + '"]'); var ph = $$("input", box.firstElementChild || box).map(function (i) { return i.placeholder; }); box.insertAdjacentHTML("beforeend", pairRow(["", ""], ph.length ? ph : ["", ""]).__raw); }; });
      $("#pform").addEventListener("click", function (e) { var b = e.target.closest("[data-rm-pair]"); if (b) b.closest(".pair").remove(); });
      $("#pform").onsubmit = function (e) {
        e.preventDefault();
        var o = formObj(this); delete o.fit; o.options = readPairs("options"); o.specs = readPairs("specs"); o.category_id = Number(o.category_id);
        if (!o.name.trim()) { toast("Enter a product name.", true); this.name.focus(); return; }
        var btn = $('[type="submit"]', this); busy(btn, true);
        A(isNew ? "/products" : "/products/" + p.id, { method: isNew ? "POST" : "PUT", body: o }).then(function (r) {
          toast(isNew ? "Product created. Now add an image." : "Saved");
          if (isNew) location.hash = "#/products/" + r.id; else productEdit(String(r.id));
        }).catch(function (err) { busy(btn, false); fail(err); });
      };
      if (!isNew) {
        var upload = function (file) {
          if (!file) return;
          if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast("Use a JPG, PNG or WebP image.", true); return; }
          if (file.size > 20 * 1024 * 1024) { toast("That image is larger than 20 MB.", true); return; }
          var fit = ($('input[name="fit"]:checked') || {}).value || "contain";
          toast("Uploading and optimising…");
          A("/products/" + p.id + "/image?fit=" + fit, { body: file }).then(function (r) { $("#pimg").src = r.url; toast(r.note || "Image updated in HD", !!r.note); }).catch(fail);
        };
        $("#pfile").onchange = function () { upload(this.files[0]); };
        var drop = $("#drop");
        drop.ondragover = function (e) { e.preventDefault(); drop.classList.add("over"); };
        drop.ondragleave = function () { drop.classList.remove("over"); };
        drop.ondrop = function (e) { e.preventDefault(); drop.classList.remove("over"); upload(e.dataTransfer.files[0]); };
        $("#dup-p").onclick = function () {
          A("/products/" + p.id + "/duplicate", { body: {} }).then(function (r) { toast("Copy created (hidden until you tick Show on website)"); location.hash = "#/products/" + r.id; }).catch(fail);
        };
        if ($("#del-p")) $("#del-p").onclick = function () {
          if (!confirm("Delete \"" + p.name + "\" permanently? Existing quotes keep the item name. To hide it instead, untick Show on website.")) return;
          A("/products/" + p.id, { method: "DELETE" }).then(function () { toast("Deleted"); location.hash = "#/products"; }).catch(fail);
        };
      }
    }).catch(fail);
  }

  // ---------------------------------------------------------------- categories
  var ICONS = ["motor", "valve", "gauge", "panel", "fuse", "breaker", "transformer", "cable", "pump", "shield"];
  function categories() {
    loadCatalog(true).then(function (c) {
      var countIn = function (id) { return c.products.filter(function (p) { return p.category_id === id; }).length; };
      page("categories", "Categories", html`<button class="btn" type="button" id="new-g">+ Add menu group</button><button class="btn btn-p" type="button" id="new-c">+ Add category</button>`, html`
        <p class="muted" style="margin:-6px 0 14px">Menu groups appear in the main navigation (Industrial, Agriculture, Borewell). A group with a single category links straight to it.</p>
        ${c.groups.map(function (g) { var cats = c.categories.filter(function (x) { return x.group_slug === g.slug; }); return html`<section class="card">
          <div class="card-h"><h2>${g.name} <span class="muted small">/${g.slug}.html · order ${g.sort}</span></h2><div class="actions"><button class="btn btn-s" type="button" data-eg="${g.slug}">Rename</button>${cats.length || !isAdmin() ? "" : html`<button class="btn btn-s btn-d" type="button" data-dg="${g.slug}">Delete</button>`}</div></div>
          ${cats.length ? html`<div class="tw"><table><thead><tr><th>Category</th><th>Address</th><th class="r">Products</th><th class="r">Order</th><th>Live</th><th></th></tr></thead><tbody>
          ${cats.map(function (x) { return html`<tr class="${x.active ? "" : "off"}"><td><b>${x.name}</b><small>${x.intro.slice(0, 90)}${x.intro.length > 90 ? "…" : ""}</small></td><td><a href="/category/${x.slug}.html" target="_blank" rel="noopener">/category/${x.slug}.html</a></td>
            <td class="r"><a href="#/products?cat=${x.id}">${countIn(x.id)}</a></td><td class="r">${x.sort}</td><td>${x.active ? "Yes" : "Hidden"}</td><td class="r"><button class="btn btn-s" type="button" data-ec="${x.id}">Edit</button></td></tr>`; })}
          </tbody></table></div>` : html`<p class="muted">No categories in this group yet.</p>`}</section>`; })}`);
      $("#new-c").onclick = function () { categoryDialog(c, null); };
      $("#new-g").onclick = function () { groupDialog(null); };
      $$("[data-ec]").forEach(function (b) { b.onclick = function () { categoryDialog(c, c.categories.filter(function (x) { return String(x.id) === b.dataset.ec; })[0]); }; });
      $$("[data-eg]").forEach(function (b) { b.onclick = function () { groupDialog(c.groups.filter(function (g) { return g.slug === b.dataset.eg; })[0]); }; });
      $$("[data-dg]").forEach(function (b) { b.onclick = function () { if (confirm("Delete this empty group?")) A("/groups/" + b.dataset.dg, { method: "DELETE" }).then(categories).catch(fail); }; });
    }).catch(fail);
  }
  function groupDialog(g) {
    dialog(g ? "Rename menu group" : "Add menu group", html`<div class="grid g2"><label class="f"><span>Name</span><input type="text" name="name" value="${g ? g.name : ""}" required></label><label class="f"><span>Menu order</span><input type="number" name="sort" value="${g ? g.sort : 0}"></label></div>`,
      "Save", function (o) { return A(g ? "/groups/" + g.slug : "/groups", { method: g ? "PUT" : "POST", body: o }).then(function () { toast("Saved"); categories(); }); });
  }
  function categoryDialog(c, x) {
    var isNew = !x;
    x = x || { name: "", short: "", slug: "", group_slug: c.groups[0] && c.groups[0].slug, icon: "pump", image: "", intro: "", features: [], sort: 0, active: true };
    var prods = isNew ? [] : c.products.filter(function (p) { return p.category_id === x.id; });
    var dlg = dialog(isNew ? "Add category" : "Edit " + x.name, html`<div class="grid g2">
      <label class="f"><span>Name</span><input type="text" name="name" value="${x.name}" required></label>
      <label class="f"><span>Short name</span><input type="text" name="short" value="${x.short || ""}"><small>Used on product cards. Optional.</small></label>
      <label class="f"><span>Menu group</span><select name="group_slug">${c.groups.map(function (g) { return html`<option value="${g.slug}"${raw(g.slug === x.group_slug ? " selected" : "")}>${g.name}</option>`; })}</select></label>
      <label class="f"><span>Web address</span><input type="text" name="slug" value="${x.slug}" placeholder="made from the name"></label>
      <label class="f"><span>Tile image</span><select name="image"><option value="">First product's image</option>${prods.map(function (p) { return html`<option value="${p.slug}"${raw(p.slug === x.image ? " selected" : "")}>${p.name}</option>`; })}</select></label>
      <label class="f"><span>Icon</span><select name="icon">${ICONS.map(function (i) { return html`<option${raw(i === x.icon ? " selected" : "")}>${i}</option>`; })}</select></label>
      <label class="f span2"><span>Introduction</span><textarea name="intro" rows="3">${x.intro}</textarea></label>
      <label class="f span2"><span>Key features (one per line)</span><textarea name="features" rows="4">${(x.features || []).join("\n")}</textarea></label>
      <label class="f"><span>Order</span><input type="number" name="sort" value="${x.sort}"></label>
      <label class="check"><input type="checkbox" name="active"${raw(x.active ? " checked" : "")}> Show on website</label>
      </div>${isNew || !isAdmin() ? "" : html`<p style="margin-top:12px"><button class="link link-d" type="button" id="del-c">Delete this category</button></p>`}`, "Save", function (o) {
      o.features = o.features.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
      return A(isNew ? "/categories" : "/categories/" + x.id, { method: isNew ? "POST" : "PUT", body: o }).then(function () { toast("Saved"); categories(); });
    });
    var del = $("#del-c", dlg);
    if (del) del.onclick = function () {
      if (!confirm("Delete the category " + x.name + "?")) return;
      A("/categories/" + x.id, { method: "DELETE" }).then(function () { dlg.close(); toast("Deleted"); categories(); }).catch(fail);
    };
  }

  // ---------------------------------------------------------------- customers
  function showPassword(pw, who) {
    dialog("New password for " + who, html`<p>Give this password to them privately (phone or WhatsApp). It is shown only once.</p>
      <div class="pwbox"><code id="pw">${pw}</code><button class="btn btn-s" type="button" id="pw-copy">Copy</button></div>
      <p class="muted small" style="margin-top:10px">They should change it after signing in.</p>`, null, null, { noFocus: true });
    $("#pw-copy").onclick = function () { copyText(pw, "Password copied"); };
  }
  function customerForm(u) {
    u = u || {};
    return html`<div class="grid g2">
      <label class="f"><span>Name</span><input type="text" name="name" value="${u.name || ""}" required></label><label class="f"><span>Company</span><input type="text" name="company" value="${u.company || ""}"></label>
      <label class="f"><span>Email</span><input type="email" name="email" value="${u.email || ""}" required></label><label class="f"><span>Phone</span><input type="tel" name="phone" value="${u.phone || ""}"></label>
      <label class="f"><span>GSTIN</span><input type="text" name="gstin" value="${u.gstin || ""}"></label><label class="f"><span>Address</span><input type="text" name="address" value="${u.address || ""}"></label>
      <label class="f span2"><span>Internal notes (never shown to the customer)</span><textarea name="notes" rows="3" placeholder="Payment terms, contacts, preferences…">${u.notes || ""}</textarea></label></div>`;
  }
  function customers(q) {
    A("/users?role=customer").then(function (rows) {
      var term = (q.get("q") || "").toLowerCase();
      var list = rows.filter(function (u) { return !term || (u.name + " " + u.company + " " + u.email + " " + u.phone + " " + u.gstin).toLowerCase().indexOf(term) > -1; });
      page("customers", "Customers", html`<a class="btn" href="/api/admin/users.csv">Export CSV</a><button class="btn btn-p" type="button" id="add-cust">+ Add customer</button>`, html`
        <p class="muted" style="margin:-6px 0 14px">Customers with an account. Guests who sent requests without an account appear under Quotes & orders; adding an account for their email links their earlier quotes.</p>
        <form class="toolbar" id="csearch"><input type="search" name="q" value="${q.get("q") || ""}" placeholder="Name, company, email, phone, GSTIN"><button class="btn" type="submit">Search</button><span class="muted small">${list.length} of ${rows.length}</span></form>
        <section class="card" style="padding:0">${list.length ? html`<div class="tw"><table><thead><tr><th>Customer</th><th>Contact</th><th>GSTIN</th><th class="r">Quotes</th><th class="r">Orders</th><th>Joined</th><th>Last sign-in</th><th>Active</th></tr></thead><tbody>
        ${list.map(function (u) { return html`<tr class="click ${u.active ? "" : "off"}" data-href="#/customers/${u.id}"><td><a href="#/customers/${u.id}"><b>${u.name}</b></a><small>${u.company}</small></td><td>${u.email}<small>${u.phone}</small></td><td>${u.gstin}</td>
          <td class="r">${u.quotes}</td><td class="r">${u.orders}</td><td>${fmtDate(u.created_at)}</td><td>${fmtDate(u.last_login)}</td>
          <td><input type="checkbox" data-u="${u.id}"${raw(u.active ? " checked" : "")} aria-label="Account active"></td></tr>`; })}</tbody></table></div>` : html`<p class="empty">No customers match.</p>`}</section>`);
      clickRows();
      $("#csearch").onsubmit = function (e) { e.preventDefault(); location.hash = "#/customers?" + qs(formObj(this)); };
      $$("[data-u]").forEach(function (cb) { cb.onchange = function () { A("/users/" + cb.dataset.u, { method: "PATCH", body: { active: cb.checked } }).then(function () { toast(cb.checked ? "Account enabled" : "Account disabled and signed out"); cb.closest("tr").classList.toggle("off", !cb.checked); }).catch(fail); }; });
      $("#add-cust").onclick = function () {
        dialog("Add a customer account", html`${customerForm()}<p class="muted small" style="margin-top:10px">A password is created for them and shown once, so you can pass it on.</p>`, "Create account", function (o) {
          return A("/customers", { body: o }).then(function (r) {
            toast(r.linked ? "Account created and " + r.linked + " earlier quotes linked" : "Account created");
            location.hash = "#/customers/" + r.id;
            if (r.password) setTimeout(function () { showPassword(r.password, o.name); }, 300);
          });
        });
      };
    }).catch(fail);
  }
  function customerDetail(id) {
    A("/users/" + id).then(function (u) {
      var s = u.summary;
      page("customers", u.name, html`<a class="btn" href="mailto:${u.email}">Email</a>${u.phone ? html`<a class="btn" href="https://wa.me/${u.phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}" target="_blank" rel="noopener">WhatsApp</a>` : ""}<button class="btn" type="button" id="reset-pw">Reset password</button>`, html`
        <p style="margin:-8px 0 16px">${u.active ? html`<span class="chip chip-accepted">Active</span>` : html`<span class="chip chip-rejected">Disabled</span>`} <span class="muted small">Customer since ${fmtDate(u.created_at)} · last sign-in ${fmtDate(u.last_login) || "never"}</span></p>
        <div class="stats s5">
          <div class="stat"><b>${s.quotes}</b><span>Quotes</span></div><div class="stat"><b>${s.orders}</b><span>Orders</span></div>
          <div class="stat"><b>${inr0(s.value)}</b><span>Order value</span></div><div class="stat"><b>${inr0(s.paid)}</b><span>Paid</span></div>
          <div class="stat ${s.balance > 0.5 ? "hot" : ""}"><b>${inr0(s.balance)}</b><span>Balance due</span></div></div>
        <div class="cols"><div>
          <section class="card" style="padding:0"><div class="card-h" style="padding:16px 18px 0"><h2>Quotes and orders</h2><a class="btn btn-s" href="#/quotes?q=${encodeURIComponent(u.email)}">Open in list</a></div>
            ${u.quotes.length ? html`<div class="tw"><table><thead><tr><th>Reference</th><th>Date</th><th class="r">Total</th><th>Status</th><th>Payment</th></tr></thead><tbody>
            ${u.quotes.map(function (q) { return html`<tr class="click" data-href="#/quotes/${q.id}"><td><a href="#/quotes/${q.id}"><b>${q.ref}</b></a>${q.user_id ? "" : html`<small>sent as guest</small>`}</td><td>${fmtDate(q.created_at)}</td><td class="r">${q.quoted_at ? inr(q.total) : "—"}</td><td>${chip(q.status)} ${q.order_status ? chip(q.order_status) : ""}</td><td>${q.payment_status && q.order_status !== "cancelled" ? chip(q.payment_status) : ""}</td></tr>`; })}
            </tbody></table></div>` : html`<p class="empty">No quotes yet.</p>`}</section>
        </div><div>
          <section class="card"><h2 style="margin-bottom:12px">Details</h2><form id="uform">${customerForm(u)}<div class="actions" style="margin-top:12px"><button class="btn btn-p" type="submit">Save</button></div></form></section>
          <section class="card"><h2 style="margin-bottom:10px">Account</h2><label class="check"><input type="checkbox" id="u-active"${raw(u.active ? " checked" : "")}> Account active (can sign in)</label></section>
        </div></div>`, ["Customers", "#/customers"]);
      clickRows();
      $("#uform").onsubmit = function (e) {
        e.preventDefault(); var b = $('[type="submit"]', this); busy(b, true);
        A("/users/" + u.id, { method: "PUT", body: formObj(this) }).then(function () { toast("Saved"); customerDetail(u.id); }).catch(function (x) { busy(b, false); fail(x); });
      };
      $("#u-active").onchange = function () { var on = this.checked; A("/users/" + u.id, { method: "PATCH", body: { active: on } }).then(function () { toast(on ? "Account enabled" : "Account disabled and signed out"); }).catch(fail); };
      $("#reset-pw").onclick = function () {
        if (!confirm("Create a new password for " + u.name + "? They will be signed out everywhere.")) return;
        A("/users/" + u.id + "/password", { body: {} }).then(function (r) { showPassword(r.password, u.name); }).catch(fail);
      };
    }).catch(fail);
  }

  // ---------------------------------------------------------------- messages
  function messages(q) {
    var filter = q.get("filter") || "";
    A("/messages?filter=" + filter).then(function (rows) {
      page("messages", "Messages", html`<nav class="seg"><a href="#/messages" class="${filter ? "" : "on"}">All</a><a href="#/messages?filter=unread" class="${filter ? "on" : ""}">Unread</a></nav><button class="btn" type="button" id="read-all">Mark all read</button>`, html`<section class="card" style="padding:0">${rows.length ? html`<div class="tw"><table><thead><tr><th>From</th><th>Subject</th><th>Received</th><th></th></tr></thead><tbody>
        ${rows.map(function (m) { return html`<tr class="${m.is_read ? "" : "unread"}"><td>${m.name}<small>${m.email}${m.phone ? " · " + m.phone : ""}</small></td><td><button class="link" type="button" data-open="${m.id}">${m.subject || m.message.slice(0, 60) + (m.message.length > 60 ? "…" : "")}</button><div class="msg-body" data-body="${m.id}" hidden>${m.message}</div></td>
          <td>${fmtTime(m.created_at)}</td><td class="r"><div class="actions" style="justify-content:flex-end"><a class="btn btn-s" href="mailto:${m.email}?subject=${encodeURIComponent("Re: " + (m.subject || "Your message to KuberKosh"))}">Reply</a><button class="btn btn-s" type="button" data-quote="${m.id}">Make quote</button><button class="btn btn-s" type="button" data-read="${m.id}" data-v="${m.is_read ? 0 : 1}">${m.is_read ? "Mark unread" : "Mark read"}</button><button class="btn btn-s btn-d" type="button" data-del="${m.id}">Delete</button></div></td></tr>`; })}
        </tbody></table></div>` : html`<p class="empty">${filter ? "No unread messages." : "No messages yet. Messages from the Contact page appear here."}</p>`}</section>`);
      var reload = function () { return refreshCounts().then(function () { messages(q); }); };
      $$("[data-open]").forEach(function (b) { b.onclick = function () {
        var body = $('[data-body="' + b.dataset.open + '"]'); body.hidden = !body.hidden;
        var tr = b.closest("tr"); if (tr.classList.contains("unread")) A("/messages/" + b.dataset.open, { method: "PATCH", body: { is_read: true } }).then(function () { tr.classList.remove("unread"); refreshCounts(); });
      }; });
      $$("[data-read]").forEach(function (b) { b.onclick = function () { A("/messages/" + b.dataset.read, { method: "PATCH", body: { is_read: b.dataset.v === "1" } }).then(reload).catch(fail); }; });
      $$("[data-del]").forEach(function (b) { b.onclick = function () { if (confirm("Delete this message?")) A("/messages/" + b.dataset.del, { method: "DELETE" }).then(reload).catch(fail); }; });
      $$("[data-quote]").forEach(function (b) { b.onclick = function () { A("/messages/" + b.dataset.quote + "/quote", { body: {} }).then(function (r) { toast("Quote created from the message"); location.hash = "#/quotes/" + r.id; }).catch(fail); }; });
      $("#read-all").onclick = function () { A("/messages/read-all", { body: {} }).then(reload).catch(fail); };
    }).catch(fail);
  }

  // ---------------------------------------------------------------- reports
  function reports(q) {
    var params = { from: q.get("from") || "", to: q.get("to") || "" };
    A("/reports?" + qs(params)).then(function (r) {
      var k = r.kpi, now = new Date();
      var fy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      var presets = [
        ["This month", iso(new Date(now.getFullYear(), now.getMonth(), 1)), today()],
        ["Last month", iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), iso(new Date(now.getFullYear(), now.getMonth(), 0))],
        ["Last 3 months", iso(new Date(now.getFullYear(), now.getMonth() - 2, 1)), today()],
        ["This financial year", fy + "-04-01", today()],
        ["Last financial year", (fy - 1) + "-04-01", fy + "-03-31"],
        ["Last 12 months", iso(new Date(now.getFullYear(), now.getMonth() - 11, 1)), today()],
      ];
      var maxV = Math.max.apply(null, [1].concat(r.months.map(function (m) { return Math.max(m.value, m.received); })));
      var maxR = Math.max.apply(null, [1].concat(r.months.map(function (m) { return m.requests; })));
      var mLabel = function (m) { var d = new Date(m + "-01T00:00:00"); return d.toLocaleDateString("en-IN", { month: "short" }) + (d.getMonth() === 0 || m === r.months[0].m ? " " + String(d.getFullYear()).slice(2) : ""); };
      var table = function (rows, cols) { return rows.length ? html`<div class="tw"><table><thead><tr>${cols.map(function (c) { return html`<th class="${c[2] || ""}">${c[0]}</th>`; })}</tr></thead><tbody>${rows.map(function (x) { return html`<tr>${cols.map(function (c) { return html`<td class="${c[2] || ""}">${c[1](x)}</td>`; })}</tr>`; })}</tbody></table></div>` : html`<p class="muted small">No orders in this period.</p>`; };
      page("reports", "Reports", html`<a class="btn" href="/api/admin/reports/orders.csv?${qs({ from: r.from, to: r.to })}">Export orders CSV</a><a class="btn" href="/api/admin/quotes.csv?${qs({ from: r.from, to: r.to })}">Export requests CSV</a>`, html`
        <form class="toolbar" id="rrange"><label class="mini">From <input type="date" name="from" value="${r.from}"></label><label class="mini">To <input type="date" name="to" value="${r.to}"></label><button class="btn" type="submit">Show</button>
          <span class="presets">${presets.map(function (p) { return html`<a class="btn btn-s ${p[1] === r.from && p[2] === r.to ? "on" : ""}" href="#/reports?from=${p[1]}&to=${p[2]}">${p[0]}</a>`; })}</span></form>
        <div class="stats">
          <div class="stat"><b>${k.requests}</b><span>Quote requests</span></div>
          <div class="stat"><b>${Math.round(k.conversion * 100)}%</b><span>Quotations accepted (${k.won} of ${k.quoted} sent)</span></div>
          <div class="stat"><b>${inr0(k.value)}</b><span>Order value, ${k.orders} orders (incl. GST)</span></div>
          <div class="stat"><b>${inr0(k.avgOrder)}</b><span>Average order</span></div>
          <div class="stat"><b>${inr0(k.received)}</b><span>Payments received (${k.paymentsCount})</span></div>
          <div class="stat ${k.receivable > 0.5 ? "hot" : ""}"><b>${inr0(k.receivable)}</b><span>Still to collect (all open orders)</span></div>
          <div class="stat"><b>${k.responseHours == null ? "—" : k.responseHours < 48 ? Math.round(k.responseHours) + " h" : Math.round(k.responseHours / 24) + " days"}</b><span>Average time to send a quotation</span></div>
          <div class="stat"><b>${r.statuses.filter(function (s) { return s.name === "new" || s.name === "reviewing"; }).reduce(function (a, s) { return a + s.n; }, 0)}</b><span>Requests still open from this period</span></div>
        </div>
        <section class="card"><div class="card-h"><h2>Month by month</h2><span class="legend"><i class="lg-v"></i>Order value <i class="lg-p"></i>Received <i class="lg-r"></i>Requests</span></div>
          <div class="mbars">${r.months.map(function (m) { return html`<div class="mb" title="${mLabel(m.m)}: orders ${inr0(m.value)}, received ${inr0(m.received)}, ${m.requests} requests">
            <div class="mb-bars"><i class="v" style="height:${(m.value / maxV) * 100}%"></i><i class="p" style="height:${(m.received / maxV) * 100}%"></i><i class="r" style="height:${(m.requests / maxR) * 100}%"></i></div><span>${mLabel(m.m)}</span></div>`; })}</div></section>
        <div class="cols cols-even"><div>
          <section class="card"><h2 style="margin-bottom:10px">Top customers</h2>${table(r.customers, [["Customer", function (x) { return html`${x.user_id ? html`<a href="#/customers/${x.user_id}">${x.company || x.name}</a>` : x.company || x.name}<small>${x.company ? x.name : x.email}</small>`; }], ["Orders", function (x) { return x.orders; }, "r"], ["Value", function (x) { return inr0(x.value); }, "r"]])}</section>
          <section class="card"><h2 style="margin-bottom:10px">Sales by category</h2><p class="muted small" style="margin-bottom:8px">Line values before discount, freight and GST.</p>${table(r.categories, [["Category", function (x) { return x.name; }], ["Orders", function (x) { return x.orders; }, "r"], ["Value", function (x) { return inr0(x.value); }, "r"]])}</section>
        </div><div>
          <section class="card"><h2 style="margin-bottom:10px">Top products</h2>${table(r.products, [["Product", function (x) { return x.name; }], ["Qty", function (x) { return num(x.qty); }, "r"], ["Value", function (x) { return inr0(x.value); }, "r"]])}</section>
          <section class="card"><h2 style="margin-bottom:10px">Where requests came from</h2>${r.sources.length ? html`<ol class="rank">${r.sources.map(function (s) { return html`<li><span>${s.name}</span><b>${s.n}</b></li>`; })}</ol>` : html`<p class="muted small">No requests in this period.</p>`}</section>
        </div></div>`);
      $("#rrange").onsubmit = function (e) { e.preventDefault(); location.hash = "#/reports?" + qs(formObj(this)); };
    }).catch(fail);
  }

  // ---------------------------------------------------------------- website content
  function website() {
    if (!isAdmin()) return dashboard();
    A("/settings").then(function (s) {
      var bannerCard = function (name, label, size) {
        var custom = s.siteImages && s.siteImages[name];
        return html`<section class="card"><div class="card-h"><h2>${label}</h2>${custom ? html`<button class="link link-d" type="button" data-restore="${name}">Restore original</button>` : ""}</div>
          <img class="banner-prev" id="prev-${name}" src="${custom ? "/uploads/site/" + name + ".webp?v=" + Date.now().toString(36) : "/assets/img/site/" + name + ".webp"}" alt="">
          <div class="drop" data-drop="${name}" style="margin-top:10px"><p>Drop a wide photo here (JPG, PNG or WebP, up to 25 MB)</p><label class="btn btn-s" style="margin-top:8px">Choose file<input type="file" data-file="${name}" accept="image/jpeg,image/png,image/webp" hidden></label></div>
          <p class="muted small" style="margin-top:8px">${size} The photo is cropped to the banner shape automatically and made in HD sizes (up to 2560 px wide). ${custom ? "Using your uploaded photo." : "Using the built-in photo."}</p></section>`;
      };
      page("website", "Website content", html`<a class="btn" href="/" target="_blank" rel="noopener">View site</a>`, html`
        <form id="wform" novalidate><div class="cols"><div>
          <section class="card"><h2 style="margin-bottom:12px">Announcement bar</h2><div class="grid g2">
            <label class="f span2"><span>Text</span><input type="text" name="announcement" value="${s.announcement}" maxlength="200" placeholder="e.g. Diwali dispatch schedule: orders by 25 Oct ship before the holidays"><small>Shown at the very top of every page. Leave empty to hide it.</small></label>
            <label class="f span2"><span>Link (optional)</span><input type="text" name="announcementLink" value="${s.announcementLink}" placeholder="/contact.html or https://…"></label></div></section>
          <section class="card"><h2 style="margin-bottom:12px">Home page banner</h2><div class="grid">
            <label class="f"><span>Small line above the heading</span><input type="text" name="heroKicker" value="${s.heroKicker}"></label>
            <label class="f"><span>Heading (tagline)</span><input type="text" name="tagline" value="${s.tagline}"><small>Sentences ending in a full stop go on separate lines. Also shown in the footer.</small></label>
            <label class="f"><span>Text under the heading</span><textarea name="heroLead" rows="2">${s.heroLead}</textarea></label></div></section>
          <section class="card"><h2 style="margin-bottom:12px">About page</h2><div class="grid">
            <label class="f"><span>About KuberKosh</span><textarea name="aboutText" rows="9">${s.aboutText}</textarea><small>Leave an empty line between paragraphs.</small></label>
            <label class="f"><span>Our vision</span><textarea name="vision" rows="3">${s.vision}</textarea></label>
            <label class="f"><span>Our mission</span><textarea name="mission" rows="3">${s.mission}</textarea></label></div></section>
          <section class="card"><h2 style="margin-bottom:12px">Search engines</h2>
            <label class="f"><span>Site description</span><textarea name="description" rows="2">${s.description}</textarea><small>Shown by Google under the site name.</small></label></section>
          <div class="actions"><button class="btn btn-p" type="submit">Save website text</button></div>
        </div><div>
          ${bannerCard("hero", "Home banner photo", "Best: a landscape photo at least 1920 px wide.")}
          ${bannerCard("about", "About page photo", "Best: a landscape photo at least 1600 px wide.")}
        </div></div></form>`);
      $("#wform").onsubmit = function (e) {
        e.preventDefault(); var b = $('[type="submit"]', this); busy(b, true);
        A("/settings", { method: "PUT", body: formObj(this) }).then(function () { busy(b, false); toast("Website text saved"); }).catch(function (x) { busy(b, false); fail(x); });
      };
      var up = function (name, file) {
        if (!file) return;
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast("Use a JPG, PNG or WebP image.", true);
        if (file.size > 25 * 1024 * 1024) return toast("That image is larger than 25 MB.", true);
        toast("Uploading and optimising…");
        A("/site-image/" + name, { body: file }).then(function () { toast("Photo updated"); website(); }).catch(fail);
      };
      $$("[data-file]").forEach(function (i) { i.onchange = function () { up(i.dataset.file, i.files[0]); }; });
      $$("[data-drop]").forEach(function (d) {
        d.ondragover = function (e) { e.preventDefault(); d.classList.add("over"); };
        d.ondragleave = function () { d.classList.remove("over"); };
        d.ondrop = function (e) { e.preventDefault(); d.classList.remove("over"); up(d.dataset.drop, e.dataTransfer.files[0]); };
      });
      $$("[data-restore]").forEach(function (b) { b.onclick = function () { if (confirm("Go back to the original photo?")) A("/site-image/" + b.dataset.restore, { method: "DELETE" }).then(function () { toast("Original photo restored"); website(); }).catch(fail); }; });
    }).catch(fail);
  }

  // ---------------------------------------------------------------- activity log
  function activity(q) {
    if (!isAdmin()) return dashboard();
    var entity = q.get("entity") || "", pageNo = Number(q.get("page")) || 1;
    A("/activity?" + qs({ entity: entity, page: pageNo })).then(function (r) {
      var link = function (e) { return e.entity === "quote" && e.entity_id ? "#/quotes/" + e.entity_id : e.entity === "product" && e.entity_id ? "#/products/" + e.entity_id : e.entity === "user" && e.entity_id ? "#/customers/" + e.entity_id : ""; };
      page("activity", "Activity log", "", html`
        <p class="muted" style="margin:-6px 0 14px">Every change made in this panel: who, what and when.</p>
        <nav class="tabs">${[["", "Everything"], ["quote", "Quotes & orders"], ["product", "Products"], ["category", "Categories"], ["user", "Accounts"], ["settings", "Settings"]].map(function (t) { return html`<a href="#/activity?entity=${t[0]}" class="${entity === t[0] ? "on" : ""}">${t[1]}</a>`; })}</nav>
        <section class="card" style="padding:0">${r.rows.length ? html`<div class="tw"><table><thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead><tbody>
          ${r.rows.map(function (e) { var l = link(e); return html`<tr><td>${fmtTime(e.at)}</td><td>${e.user_name}</td><td>${l ? html`<a href="${l}">${e.action}</a>` : e.action}</td><td class="small">${e.details}</td></tr>`; })}
        </tbody></table></div>` : html`<p class="empty">Nothing recorded yet.</p>`}</section>${pager(r, "#/activity?entity=" + entity)}`);
    }).catch(fail);
  }

  // ---------------------------------------------------------------- settings
  function myAccountCards() {
    return html`<section class="card"><h2 style="margin-bottom:12px">My password</h2>
        <form id="pwform" class="grid" novalidate><label class="f"><span>Current password</span><input type="password" name="current" autocomplete="current-password" required></label>
        <label class="f"><span>New password</span><input type="password" name="password" autocomplete="new-password" minlength="8" required><small>At least 8 characters.</small></label>
        <button class="btn" type="submit">Change password</button></form></section>
      <section class="card"><h2 style="margin-bottom:8px">Signed-in devices</h2><p class="muted small">Lost a phone or used a shared computer? Sign out everywhere except this browser.</p>
        <p style="margin-top:10px"><button class="btn" type="button" id="signout-others">Sign out other devices</button></p></section>`;
  }
  function bindMyAccount() {
    $("#pwform").onsubmit = function (e) {
      e.preventDefault(); var f = this;
      api("/api/account/password", { body: formObj(f) }).then(function () { f.reset(); toast("Password changed"); }).catch(fail);
    };
    $("#signout-others").onclick = function () { A("/me/signout-others", { body: {} }).then(function (r) { toast(r.count ? r.count + " other sessions signed out" : "No other devices were signed in"); }).catch(fail); };
  }
  function settings() {
    if (!isAdmin()) {
      page("settings", "My account", "", html`<div class="cols cols-even"><div>${myAccountCards()}</div><div><section class="card"><h2>${me.name}</h2><p class="muted">${me.email} · staff</p><p class="small" style="margin-top:8px">Settings, website content, team accounts and backups are managed by an admin.</p></section></div></div>`);
      return bindMyAccount();
    }
    Promise.all([A("/settings"), A("/users?role=team")]).then(function (res) {
      var s = res[0], team = res[1];
      page("settings", "Settings", "", html`
        <form id="sform" novalidate><div class="cols"><div>
          <section class="card"><h2 style="margin-bottom:12px">Company details</h2><div class="grid g2">
            <label class="f"><span>Company name</span><input type="text" name="name" value="${s.name}"></label>
            <label class="f"><span>GSTIN</span><input type="text" name="gstin" value="${s.gstin}"><small>Printed on quotations and invoices.</small></label>
            <label class="f"><span>Phone (as shown)</span><input type="text" name="phone" value="${s.phone}"></label>
            <label class="f"><span>WhatsApp number</span><input type="text" name="whatsapp" value="${s.whatsapp}"><small>With country code, digits only, e.g. 917022285927.</small></label>
            <label class="f"><span>Public email</span><input type="email" name="email" value="${s.email}"></label>
            <label class="f"><span>Send new-request alerts to</span><input type="email" name="notifyEmail" value="${s.notifyEmail}"></label>
            <label class="f span2"><span>Address</span><input type="text" name="address" value="${s.address}"></label>
            <label class="f span2"><span>Website address</span><input type="url" name="url" value="${s.url}"><small>Used in emails, the sitemap and links to quotations, e.g. https://kuberkosh.onrender.com</small></label>
          </div></section>
          <section class="card"><h2 style="margin-bottom:12px">Quotations</h2><div class="grid g2">
            <label class="f"><span>GST % for new quotes</span><input type="number" name="gstRate" min="0" step="0.01" value="${s.gstRate}"></label>
            <label class="f"><span>Quotation valid for (days)</span><input type="number" name="quoteValidityDays" min="1" value="${s.quoteValidityDays}"></label>
            <label class="f span2"><span>Standard terms</span><textarea name="quoteTerms" rows="4">${s.quoteTerms}</textarea></label></div></section>
          <section class="card"><h2 style="margin-bottom:12px">Proforma invoices</h2><div class="grid g2">
            <label class="f"><span>Number prefix</span><input type="text" name="invoicePrefix" value="${s.invoicePrefix}" maxlength="20"><small>e.g. KK/PI/25-26/</small></label>
            <label class="f"><span>Next number</span><input type="number" name="nextInvoiceNo" min="1" value="${s.nextInvoiceNo}"><small>Next invoice: ${s.invoicePrefix}${String(s.nextInvoiceNo).padStart(4, "0")}</small></label>
            <label class="f span2"><span>Bank details (printed on proforma invoices)</span><textarea name="bankDetails" rows="4" placeholder="Account name, account number, IFSC, bank and branch, UPI ID">${s.bankDetails}</textarea></label></div></section>
          <section class="card"><h2 style="margin-bottom:12px">Brands</h2><div class="grid g2">
            <label class="f"><span>Logo brands (one per line)</span><textarea name="logoBrands" rows="10">${(s.logoBrands || []).join("\n")}</textarea><small>Each needs a logo at src/img/brands/&lt;name&gt;.webp.</small></label>
            <label class="f"><span>Other brands (one per line)</span><textarea name="otherBrands" rows="10">${(s.otherBrands || []).join("\n")}</textarea></label></div></section>
        </div><div>
          <section class="card"><h2 style="margin-bottom:12px">Social media</h2><div class="grid">
            ${["facebook", "instagram", "linkedin", "youtube"].map(function (k) { return html`<label class="f"><span>${k.charAt(0).toUpperCase() + k.slice(1)}</span><input type="url" data-social="${k}" value="${(s.social || {})[k] || ""}" placeholder="https://"></label>`; })}
            <small class="muted">Links appear in the footer once filled in.</small></div></section>
          <div class="actions"><button class="btn btn-p" type="submit">Save settings</button></div>
        </div></div></form>
        <div class="cols" style="margin-top:16px"><div>
          <section class="card"><div class="card-h"><h2>Team</h2><button class="btn btn-s" type="button" id="add-admin">+ Add team member</button></div>
            <p class="muted small" style="margin-bottom:10px"><b>Admin</b>: everything. <b>Staff</b>: quotes, orders, payments, products, customers and messages, but not settings, website content, team, deleting, imports or backups.</p>
            <div class="tw"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Last sign-in</th><th>Active</th><th></th></tr></thead><tbody>
            ${team.map(function (u) { var self = u.id === me.id; return html`<tr class="${u.active ? "" : "off"}"><td>${u.name}${self ? html` <span class="chip">you</span>` : ""}</td><td>${u.email}</td>
              <td><select data-role="${u.id}"${raw(self ? " disabled" : "")} aria-label="Role"><option value="admin"${raw(u.role === "admin" ? " selected" : "")}>Admin</option><option value="staff"${raw(u.role === "staff" ? " selected" : "")}>Staff</option><option value="customer">Remove access</option></select></td>
              <td>${fmtTime(u.last_login)}</td><td><input type="checkbox" data-admin="${u.id}"${raw(u.active ? " checked" : "")}${raw(self ? " disabled" : "")} aria-label="Active"></td>
              <td class="r">${self ? "" : html`<button class="btn btn-s" type="button" data-pw="${u.id}" data-name="${u.name}">Reset password</button>`}</td></tr>`; })}
            </tbody></table></div></section>
          <section class="card"><h2 style="margin-bottom:8px">Email</h2><p>${s.mailEnabled ? html`<span class="chip chip-accepted">Sending</span> Notifications and quotations are emailed.` : html`<span class="chip chip-rejected">Off</span> SMTP is not set up on the server, so no emails go out. Everything still works in this panel. See README, section "Email".`}</p>
            ${s.mailEnabled ? html`<form id="testmail" class="toolbar" style="margin-top:10px"><input type="email" name="to" value="${me.email}" aria-label="Send test to"><button class="btn" type="submit">Send test email</button></form>` : ""}</section>
          <section class="card"><h2 style="margin-bottom:8px">Backup</h2><p class="small">Download a full copy of the database (products, quotes, customers, payments, settings). Keep it somewhere safe. Uploaded photos are not inside this file${location.hostname.indexOf("onrender.com") > -1 ? "; on this server they are also kept in Supabase Storage" : "; back up the data/uploads folder for those"}.</p>
            <p style="margin-top:10px"><a class="btn" href="/api/admin/backup">Download database backup</a></p></section>
        </div><div>${myAccountCards()}</div></div>`);
      $("#sform").onsubmit = function (e) {
        e.preventDefault();
        var o = formObj(this);
        o.logoBrands = o.logoBrands.split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
        o.otherBrands = o.otherBrands.split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
        o.social = {}; $$("[data-social]").forEach(function (i) { o.social[i.dataset.social] = i.value.trim(); });
        var btn = $('[type="submit"]', this); busy(btn, true);
        A("/settings", { method: "PUT", body: o }).then(function () { busy(btn, false); toast("Settings saved"); }).catch(function (err) { busy(btn, false); fail(err); });
      };
      bindMyAccount();
      if ($("#testmail")) $("#testmail").onsubmit = function (e) { e.preventDefault(); var b = $("button", this); busy(b, true, "Sending…"); A("/settings/test-email", { body: formObj(this) }).then(function (r) { busy(b, false); toast("Test email sent to " + r.to); }).catch(function (x) { busy(b, false); fail(x); }); };
      $("#add-admin").onclick = function () {
        dialog("Add team member", html`<div class="grid g2"><label class="f"><span>Name</span><input type="text" name="name" required></label><label class="f"><span>Email</span><input type="email" name="email" required></label>
          <label class="f"><span>Role</span><select name="role"><option value="staff">Staff</option><option value="admin">Admin</option></select></label>
          <label class="f"><span>Temporary password</span><input type="text" name="password" minlength="8" required><small>Share it privately. They change it after signing in.</small></label></div>`, "Add", function (o) {
          return A("/users", { body: o }).then(function () { teamCache = null; toast("Team member added"); settings(); });
        });
      };
      $$("[data-admin]").forEach(function (cb) { cb.onchange = function () { A("/users/" + cb.dataset.admin, { method: "PATCH", body: { active: cb.checked } }).then(function () { toast("Saved"); }).catch(function (e) { cb.checked = !cb.checked; fail(e); }); }; });
      $$("[data-role]").forEach(function (sel) { sel.onchange = function () {
        if (sel.value === "customer" && !confirm("Remove this person's admin panel access? Their account stays as a customer account.")) { settings(); return; }
        A("/users/" + sel.dataset.role, { method: "PATCH", body: { role: sel.value } }).then(function () { teamCache = null; toast("Role changed"); settings(); }).catch(function (e) { fail(e); settings(); });
      }; });
      $$("[data-pw]").forEach(function (b) { b.onclick = function () {
        if (!confirm("Create a new password for " + b.dataset.name + "? They will be signed out everywhere.")) return;
        A("/users/" + b.dataset.pw + "/password", { body: {} }).then(function (r) { showPassword(r.password, b.dataset.name); }).catch(fail);
      }; });
    }).catch(fail);
  }

  boot();
})();
