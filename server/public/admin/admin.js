// KuberKosh admin panel: single page, hash routes, talks to /api/admin. No dependencies.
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
  var num = function (n) { return Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 }); };
  var toDate = function (s) { return s ? new Date(String(s).replace(" ", "T") + (String(s).length <= 19 ? "Z" : "")) : null; };
  var fmtDate = function (s) { var d = toDate(s); return d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""; };
  var fmtTime = function (s) { var d = toDate(s); return d ? d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""; };
  var STATUS = { new: "New", reviewing: "Reviewing", quoted: "Quoted", accepted: "Accepted", rejected: "Declined", closed: "Closed", processing: "Processing", dispatched: "Dispatched", delivered: "Delivered", cancelled: "Cancelled" };
  var chip = function (s) { return html`<span class="chip chip-${s}">${STATUS[s] || s}</span>`; };
  var imgUrl = function (image, small) {
    if (!image) return "/assets/img/site/og.jpg";
    if (image.indexOf("upload:") === 0) { var f = image.slice(7); return "/uploads/" + f + (f.indexOf(".") > -1 ? "" : small ? "-400.webp" : "-800.webp"); }
    return "/assets/img/products/" + image + (small ? "-400" : "") + ".webp";
  };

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
      else o[el.name] = el.value;
    });
    return o;
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.l = btn.textContent; btn.textContent = label || "Saving…"; btn.disabled = true; }
    else { btn.textContent = btn.dataset.l || btn.textContent; btn.disabled = false; }
  }

  // ---------------------------------------------------------------- shell
  var me = null, counts = {};
  var NAV = [["dashboard", "Dashboard"], ["quotes", "Quotes & orders"], ["products", "Products"], ["categories", "Categories"], ["customers", "Customers"], ["messages", "Messages"], ["settings", "Settings"]];

  function shell(section, content) {
    app.className = "";
    app.innerHTML = html`<div class="shell">
      <aside class="side" id="side">
        <a class="side-logo" href="#/dashboard"><img src="/assets/img/site/logo-light.webp" alt="KuberKosh"><span>Admin</span></a>
        <nav aria-label="Admin">${NAV.map(function (n) {
          var badge = n[0] === "quotes" ? counts.newQuotes : n[0] === "messages" ? counts.unread : 0;
          return html`<a href="#/${n[0]}" class="${section === n[0] ? "on" : ""}"${raw(section === n[0] ? ' aria-current="page"' : "")}><span>${n[1]}</span>${badge ? html`<span class="n">${badge}</span>` : ""}</a>`;
        })}</nav>
        <div class="side-foot"><b>${me.name}</b><span class="small">${me.email}</span>
          <div class="row"><a href="/" target="_blank" rel="noopener">View site</a><button type="button" id="logout">Sign out</button></div></div>
      </aside>
      <div class="main" id="main">${content}</div>
    </div>`.__raw;
    $("#logout").onclick = function () { api("/api/auth/logout", { body: {} }).then(boot); };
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
    var r = { dashboard: dashboard, quotes: parts[1] ? function () { quoteDetail(parts[1]); } : function () { quotes(q); },
      products: parts[1] ? function () { productEdit(parts[1]); } : function () { products(q); }, categories: categories, customers: customers, messages: messages, settings: settings }[parts[0]];
    (r || dashboard)();
  }
  window.addEventListener("hashchange", route);
  function boot() {
    api("/api/auth/me").then(function (j) {
      if (!j.user) return loginScreen();
      if (j.user.role !== "admin") return loginScreen("This account does not have admin access.");
      me = j.user;
      refreshCounts().catch(function () {}).then(route);
    }).catch(function () { loginScreen("Cannot reach the server."); });
  }

  // ---------------------------------------------------------------- dashboard
  function dashboard() {
    refreshCounts().then(function (d) {
      var max = Math.max.apply(null, [1].concat(d.last30.map(function (x) { return x.n; })));
      var days = [];
      for (var i = 29; i >= 0; i--) { var dt = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10); var hit = d.last30.filter(function (x) { return x.d === dt; })[0]; days.push({ d: dt, n: hit ? hit.n : 0 }); }
      page("dashboard", "Dashboard", html`<a class="btn btn-p" href="#/quotes?new=1">+ Record a phone enquiry</a>`, html`
        ${d.mail ? "" : html`<div class="warn"><b>Email notifications are off.</b> Requests are saved here, but no emails are sent until SMTP is set up on the server (see README, section "Email").</div>`}
        <div class="stats">
          <a class="stat ${d.byStatus.new ? "hot" : ""}" href="#/quotes?status=new"><b>${d.byStatus.new}</b><span>New quote requests</span></a>
          <a class="stat" href="#/quotes?status=reviewing"><b>${d.byStatus.reviewing}</b><span>Being priced</span></a>
          <a class="stat" href="#/quotes?status=quoted"><b>${d.byStatus.quoted}</b><span>Awaiting customer reply</span></a>
          <a class="stat" href="#/quotes?status=processing"><b>${d.orders.processing}</b><span>Orders to dispatch</span></a>
          <div class="stat"><b>${inr(d.orderValue)}</b><span>Accepted order value (incl. GST)</span></div>
          <a class="stat" href="#/quotes"><b>${d.counts.quotesThisMonth}</b><span>Requests this month (${d.counts.quotes} total)</span></a>
          <a class="stat" href="#/customers"><b>${d.counts.customers}</b><span>Customer accounts</span></a>
          <a class="stat ${d.counts.unreadMessages ? "hot" : ""}" href="#/messages"><b>${d.counts.unreadMessages}</b><span>Unread messages</span></a>
        </div>
        <div class="cols"><div>
          <section class="card"><div class="card-h"><h2>Quote requests, last 30 days</h2></div>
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
          <section class="card"><h2>Catalogue</h2><p>${d.counts.activeProducts} of ${d.counts.products} products live in ${d.counts.categories} categories.</p>
            <p style="margin-top:10px"><a class="btn" href="#/products/new">+ Add product</a></p></section>
        </div></div>`);
      clickRows();
    }).catch(fail);
  }
  function clickRows() {
    $$("tr[data-href]").forEach(function (tr) { tr.onclick = function (e) { if (!e.target.closest("a, button, input, select")) location.hash = tr.dataset.href; }; });
  }

  // ---------------------------------------------------------------- quotes list
  function quotes(q) {
    var status = q.get("status") || "";
    var term = q.get("q") || "";
    Promise.all([A("/quotes?status=" + encodeURIComponent(status) + "&q=" + encodeURIComponent(term)), refreshCounts()]).then(function (res) {
      var rows = res[0].rows || res[0], d = res[1];
      var tabs = [["", "All", d.counts.quotes], ["new", "New", d.byStatus.new], ["reviewing", "Reviewing", d.byStatus.reviewing], ["quoted", "Quoted", d.byStatus.quoted],
        ["orders", "Orders", d.byStatus.accepted], ["processing", "To dispatch", d.orders.processing], ["dispatched", "Dispatched", d.orders.dispatched], ["delivered", "Delivered", d.orders.delivered],
        ["rejected", "Declined", d.byStatus.rejected], ["closed", "Closed", d.byStatus.closed]];
      page("quotes", "Quotes & orders", html`<a class="btn" href="/api/admin/quotes.csv">Export CSV</a><button class="btn btn-p" type="button" id="new-q">+ Record a phone enquiry</button>`, html`
        <nav class="tabs">${tabs.map(function (t) { return html`<a href="#/quotes?status=${t[0]}" class="${status === t[0] ? "on" : ""}">${t[1]}<em>${t[2]}</em></a>`; })}</nav>
        <form class="toolbar" id="qsearch"><input type="search" name="q" value="${term}" placeholder="Search reference, customer, email, phone or product"><button class="btn" type="submit">Search</button>${term ? html`<a class="btn" href="#/quotes?status=${status}">Clear</a>` : ""}</form>
        <section class="card" style="padding:0">${rows.length ? html`<div class="tw"><table><thead><tr><th>Reference</th><th>Customer</th><th>Received</th><th class="r">Items</th><th class="r">Total</th><th>Status</th></tr></thead><tbody>
          ${rows.map(function (r) { return html`<tr class="click" data-href="#/quotes/${r.id}"><td><a href="#/quotes/${r.id}"><b>${r.ref}</b></a><small>${r.source !== "website" ? "via " + r.source : r.user_id ? "Account" : "Guest"}</small></td>
            <td>${r.company || r.name}<small>${r.company ? r.name + " · " : ""}${r.email} · ${r.phone}</small></td><td>${fmtTime(r.created_at)}</td><td class="r">${r.item_count}</td>
            <td class="r">${r.quoted_at ? inr(r.total) : r.priced ? html`<span class="muted">${inr(r.total)} draft</span>` : "—"}</td><td>${chip(r.status)} ${r.order_status ? chip(r.order_status) : ""}</td></tr>`; })}
        </tbody></table></div>` : html`<p class="empty">No quotes here.</p>`}</section>`);
      clickRows();
      $("#qsearch").onsubmit = function (e) { e.preventDefault(); location.hash = "#/quotes?status=" + status + "&q=" + encodeURIComponent(this.q.value.trim()); };
      $("#new-q").onclick = newQuoteDialog;
      if (q.get("new")) newQuoteDialog();
    }).catch(fail);
  }
  function dialog(title, body, okLabel, onOk) {
    var dlg = document.createElement("dialog");
    dlg.innerHTML = html`<form method="dialog" novalidate><div class="dlg-h"><h2>${title}</h2><button class="btn btn-s" type="button" data-x>Close</button></div><div class="dlg-b">${body}<p class="err" data-err hidden></p></div>
      <div class="dlg-f"><button class="btn" type="button" data-x>Cancel</button><button class="btn btn-p" type="submit">${okLabel}</button></div></form>`.__raw;
    document.body.appendChild(dlg);
    var form = $("form", dlg);
    $$("[data-x]", dlg).forEach(function (b) { b.onclick = function () { dlg.close(); }; });
    dlg.addEventListener("close", function () { dlg.remove(); });
    form.onsubmit = function (e) {
      e.preventDefault();
      var btn = $('[type="submit"]', form); busy(btn, true);
      Promise.resolve(onOk(formObj(form), form)).then(function () { dlg.close(); }).catch(function (err) { busy(btn, false); var el = $("[data-err]", dlg); el.textContent = err.message; el.hidden = false; });
    };
    dlg.showModal();
    var first = $("input, select, textarea", dlg); if (first) first.focus();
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

      page("quotes", "Quote " + q.ref, html`
        <a class="btn" href="${q.link}" target="_blank" rel="noopener">Customer view</a>
        ${q.quoted_at ? html`<a class="btn" href="/quote/${q.ref}/print?k=${q.access_key}" target="_blank" rel="noopener">Print / PDF</a>` : ""}
        <button class="btn" type="button" id="copy-link">Copy customer link</button>
        <button class="btn btn-d" type="button" id="del-q">Delete</button>`, html`
        <p style="margin:-8px 0 16px">${chip(q.status)} ${q.order_status ? chip(q.order_status) : ""} <span class="muted small">Received ${fmtTime(q.created_at)} ${q.source !== "website" ? "via " + q.source : "from the website"}${q.customer ? html` · account <b>${q.customer.email}</b>` : " · guest"}</span></p>
        <div class="cols"><div>
          <section class="card"><div class="card-h"><h2>Lines and prices</h2><span class="muted small">Prices exclude GST. Leave a price empty to keep the line unpriced.</span></div>
            <div class="tw"><table class="lines"><thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Unit price (₹)</th><th>Delivery</th><th class="r">Amount</th><th></th></tr></thead><tbody id="lines"></tbody></table></div>
            ${locked ? "" : html`<div class="toolbar" style="margin-top:10px"><input type="search" id="add-line" list="prod-list" placeholder="Add a line: type a product name or any item" style="max-width:420px"><datalist id="prod-list">${prods.map(function (p) { return html`<option value="${p.name}">`; })}</datalist><button class="btn" type="button" id="add-line-btn">+ Add line</button></div>`}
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
            </form>
            <div class="actions" style="margin-top:14px">
              <button class="btn btn-n" type="button" id="save-q">Save draft</button>
              ${locked ? "" : html`<button class="btn btn-p" type="button" id="send-q">${q.quoted_at ? "Save and resend quotation" : "Save and send quotation"}</button>`}
              <span class="muted small">${q.quoted_at ? "Last sent " + fmtTime(q.quoted_at) : "Not sent yet"}</span>
            </div>
          </section>
          ${q.status === "accepted" ? html`<section class="card"><h2 style="margin-bottom:12px">Order and dispatch</h2>
            <form id="oform" class="grid g2">
              <label class="f"><span>Order status</span><select name="order_status">${["processing", "dispatched", "delivered", "cancelled"].map(function (s) { return html`<option value="${s}"${raw(q.order_status === s ? " selected" : "")}>${STATUS[s]}</option>`; })}</select></label>
              <label class="f"><span>Dispatch details (shown to customer)</span><input type="text" name="tracking" value="${q.tracking}" placeholder="Transporter, LR / AWB number, invoice no."></label>
              <label class="f span2"><span>Note for the customer (optional)</span><input type="text" name="note"></label>
              <label class="check"><input type="checkbox" name="notify" checked> Email the customer about this update</label>
              <div><button class="btn btn-p" type="submit">Update order</button></div>
            </form></section>` : ""}
        </div><div>
          <section class="card"><div class="card-h"><h2>Customer</h2><button class="link" type="button" id="edit-cust">Edit</button></div>
            <dl class="kv"><dt>Name</dt><dd>${q.name}</dd>${q.company ? html`<dt>Company</dt><dd>${q.company}</dd>` : ""}
              <dt>Email</dt><dd><a href="mailto:${q.email}?subject=${encodeURIComponent("Quote " + q.ref)}">${q.email}</a></dd>
              <dt>Phone</dt><dd><a href="tel:${q.phone}">${q.phone}</a> · <a href="https://wa.me/${q.phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}?text=${encodeURIComponent("Hello " + q.name + ", regarding your quote " + q.ref + ": " + custLink)}" target="_blank" rel="noopener">WhatsApp</a></dd>
              ${q.location ? html`<dt>Delivery</dt><dd>${q.location}</dd>` : ""}${q.gstin ? html`<dt>GSTIN</dt><dd>${q.gstin}</dd>` : ""}</dl>
            ${q.message ? html`<div class="msg-body small">${q.message}</div>` : ""}</section>
          <section class="card"><h2 style="margin-bottom:10px">Change status</h2>
            <div class="grid"><select id="set-status">${["new", "reviewing", "quoted", "accepted", "rejected", "closed"].map(function (s) { return html`<option value="${s}"${raw(q.status === s ? " selected" : "")}>${STATUS[s]}</option>`; })}</select>
            <label class="check"><input type="checkbox" id="status-notify"> Email the customer</label>
            <button class="btn" type="button" id="set-status-btn">Update status</button>
            <p class="muted small">Use this to mark a quote accepted by phone or PO, or to close it.</p></div></section>
          <section class="card"><h2 style="margin-bottom:10px">History</h2>
            <ol class="timeline">${q.events.slice().reverse().map(function (e) { return html`<li class="${e.public ? "" : "priv"}"><b>${e.text || STATUS[e.kind] || e.kind}</b><small>${fmtTime(e.at)}${e.actor ? " · " + e.actor : ""}${e.public ? "" : " · internal"}</small></li>`; })}</ol>
            <form id="nform" class="grid"><input type="text" name="note" placeholder="Add an internal note" required><button class="btn btn-s" type="submit">Add note</button></form></section>
        </div></div>`, ["Quotes & orders", "#/quotes"]);

      function lineRow(it, i) {
        var amt = it.unit_price === "" ? "" : inr(Number(it.unit_price) * Number(it.qty));
        return html`<tr data-i="${i}">
          <td><input type="text" data-k="product_name" value="${it.product_name}" ${raw(locked ? "disabled" : "")} aria-label="Item"><input type="text" data-k="variant" value="${it.variant}" placeholder="Options / model" ${raw(locked ? "disabled" : "")} style="margin-top:4px" aria-label="Options"><input type="text" data-k="notes" value="${it.notes}" placeholder="Customer notes" ${raw(locked ? "disabled" : "")} style="margin-top:4px" aria-label="Notes">
            ${it.product_slug ? html`<small><a href="/products/${it.product_slug}.html" target="_blank" rel="noopener">View product</a></small>` : html`<small>Unlisted item</small>`}</td>
          <td><input class="w-qty" type="number" min="0.001" step="any" data-k="qty" value="${it.qty}" ${raw(locked ? "disabled" : "")} aria-label="Quantity"></td>
          <td><input class="w-unit" type="text" data-k="unit" value="${it.unit}" ${raw(locked ? "disabled" : "")} aria-label="Unit"></td>
          <td><input class="w-price" type="number" min="0" step="0.01" data-k="unit_price" value="${it.unit_price}" ${raw(locked ? "disabled" : "")} aria-label="Unit price"></td>
          <td><input class="w-lead" type="text" data-k="lead_time" value="${it.lead_time}" placeholder="e.g. 2 weeks" ${raw(locked ? "disabled" : "")} aria-label="Delivery time"></td>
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
        items.push({ product_name: p ? p.name : name, product_slug: p ? p.slug : null, variant: "", qty: 1, unit: p ? p.unit : "pcs", notes: "", unit_price: "", lead_time: "" });
        addInput.value = ""; drawLines();
        var rows = $$("#lines tr"); var last = rows[rows.length - 1]; if (last) $("[data-k=unit_price]", last).focus();
      }
      if (addInput) { $("#add-line-btn").onclick = addLine; addInput.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); addLine(); } }; }

      function save() {
        var body = formObj($("#qform"));
        if (!locked) body.items = items;
        return A("/quotes/" + q.id, { method: "PUT", body: body });
      }
      $("#save-q").onclick = function () { var b = this; busy(b, true); save().then(function () { toast("Saved"); quoteDetail(q.id); }).catch(function (e) { busy(b, false); fail(e); }); };
      if ($("#send-q")) $("#send-q").onclick = function () {
        var b = this;
        if (!confirm("Send this quotation to " + q.email + "? The customer can then view and accept it online.")) return;
        busy(b, true, "Sending…");
        save().then(function () { return A("/quotes/" + q.id + "/send", { body: {} }); }).then(function () { toast("Quotation sent"); quoteDetail(q.id); }).catch(function (e) { busy(b, false); fail(e); });
      };
      if ($("#oform")) $("#oform").onsubmit = function (e) {
        e.preventDefault(); var o = formObj(this);
        A("/quotes/" + q.id + "/status", { body: o }).then(function () { toast("Order updated"); quoteDetail(q.id); }).catch(fail);
      };
      $("#set-status-btn").onclick = function () {
        var s = $("#set-status").value; if (s === q.status) return;
        A("/quotes/" + q.id + "/status", { body: { status: s, notify: $("#status-notify").checked } }).then(function () { toast("Status updated"); refreshCounts().then(function () { quoteDetail(q.id); }); }).catch(fail);
      };
      $("#nform").onsubmit = function (e) {
        e.preventDefault(); var note = this.note.value.trim(); if (!note) return;
        A("/quotes/" + q.id + "/status", { body: { note: note } }).then(function () { quoteDetail(q.id); }).catch(fail);
      };
      $("#copy-link").onclick = function () { navigator.clipboard.writeText(custLink).then(function () { toast("Customer link copied"); }, function () { prompt("Copy this link", custLink); }); };
      $("#del-q").onclick = function () {
        if (!confirm("Delete quote " + q.ref + " permanently? This cannot be undone.")) return;
        A("/quotes/" + q.id, { method: "DELETE" }).then(function () { toast("Deleted"); location.hash = "#/quotes"; }).catch(fail);
      };
      $("#edit-cust").onclick = function () {
        dialog("Customer details", html`<div class="grid g2">
          <label class="f"><span>Name</span><input type="text" name="name" value="${q.name}" required></label><label class="f"><span>Company</span><input type="text" name="company" value="${q.company}"></label>
          <label class="f"><span>Email</span><input type="email" name="email" value="${q.email}" required></label><label class="f"><span>Phone</span><input type="tel" name="phone" value="${q.phone}" required></label>
          <label class="f"><span>Delivery location</span><input type="text" name="location" value="${q.location}"></label><label class="f"><span>GSTIN</span><input type="text" name="gstin" value="${q.gstin}"></label></div>`, "Save", function (o) {
          return A("/quotes/" + q.id, { method: "PUT", body: o }).then(function () { toast("Saved"); quoteDetail(q.id); });
        });
      };
    }).catch(fail);
  }

  // ---------------------------------------------------------------- products
  var catalogCache = null;
  function loadCatalog(force) { return !force && catalogCache ? Promise.resolve(catalogCache) : A("/catalog").then(function (c) { catalogCache = c; productIndex = c.products; return c; }); }

  function products(q) {
    loadCatalog(true).then(function (c) {
      var cat = q.get("cat") || "", term = (q.get("q") || "").toLowerCase(), show = q.get("show") || "";
      var list = c.products.filter(function (p) {
        return (!cat || String(p.category_id) === cat) && (!show || (show === "hidden" ? !p.active : show === "featured" ? p.featured : true)) &&
          (!term || (p.name + " " + p.slug + " " + p.brand + " " + p.sku + " " + p.summary).toLowerCase().indexOf(term) > -1);
      });
      page("products", "Products", html`<a class="btn btn-p" href="#/products/new">+ Add product</a>`, html`
        <form class="toolbar" id="pfilter">
          <input type="search" name="q" value="${q.get("q") || ""}" placeholder="Search name, brand, part number">
          <select name="cat"><option value="">All categories</option>${c.groups.map(function (g) { return html`<optgroup label="${g.name}">${c.categories.filter(function (x) { return x.group_slug === g.slug; }).map(function (x) { return html`<option value="${x.id}"${raw(String(x.id) === cat ? " selected" : "")}>${x.name}</option>`; })}</optgroup>`; })}</select>
          <select name="show"><option value="">All</option><option value="featured"${raw(show === "featured" ? " selected" : "")}>Featured</option><option value="hidden"${raw(show === "hidden" ? " selected" : "")}>Hidden</option></select>
          <button class="btn" type="submit">Filter</button><span class="muted small">${list.length} of ${c.products.length}</span></form>
        <section class="card" style="padding:0"><div class="tw"><table><thead><tr><th></th><th>Product</th><th>Category</th><th>Brand / part</th><th class="r">Views</th><th>Featured</th><th>Live</th><th></th></tr></thead><tbody>
          ${list.map(function (p) { var cc = c.categories.filter(function (x) { return x.id === p.category_id; })[0] || {}; return html`<tr class="click ${p.active ? "" : "off"}" data-href="#/products/${p.id}">
            <td><img class="thumb" src="${imgUrl(p.image, true)}" alt="" loading="lazy"></td><td><a href="#/products/${p.id}"><b>${p.name}</b></a><small>/products/${p.slug}.html</small></td>
            <td>${cc.name || "?"}${cc.active === false ? html` <span class="chip chip-off">hidden</span>` : ""}</td><td>${p.brand || ""}<small>${p.sku}</small></td><td class="r">${p.views}</td>
            <td><input type="checkbox" data-t="featured" data-id="${p.id}"${raw(p.featured ? " checked" : "")} aria-label="Featured"></td>
            <td><input type="checkbox" data-t="active" data-id="${p.id}"${raw(p.active ? " checked" : "")} aria-label="Shown on website"></td>
            <td><a class="btn btn-s" href="/products/${p.slug}.html" target="_blank" rel="noopener">View</a></td></tr>`; })}
        </tbody></table></div>${list.length ? "" : html`<p class="empty">No products match.</p>`}</section>`);
      clickRows();
      $("#pfilter").onsubmit = function (e) { e.preventDefault(); var o = formObj(this); location.hash = "#/products?" + new URLSearchParams(o).toString(); };
      $$("[data-t]").forEach(function (cb) {
        cb.onchange = function () { var b = {}; b[cb.dataset.t] = cb.checked; A("/products/" + cb.dataset.id, { method: "PATCH", body: b }).then(function () { toast("Saved"); cb.closest("tr").classList.toggle("off", cb.dataset.t === "active" && !cb.checked); }).catch(fail); };
      });
    }).catch(fail);
  }

  function pairRows(name, pairs, ph) {
    return html`<div class="pairs" data-pairs="${name}">${(pairs.length ? pairs : [["", ""]]).map(function (p) { return pairRow(p, ph); })}</div><button class="link" type="button" data-add-pair="${name}" style="margin-top:6px">+ Add row</button>`;
  }
  function pairRow(p, ph) { return html`<div class="pair"><input type="text" value="${p[0]}" placeholder="${ph[0]}" aria-label="Label"><input type="text" value="${p[1]}" placeholder="${ph[1]}" aria-label="Value"><button class="btn btn-s" type="button" data-rm-pair aria-label="Remove row">×</button></div>`; }
  function readPairs(name) { return $$('[data-pairs="' + name + '"] .pair').map(function (r) { var i = $$("input", r); return [i[0].value.trim(), i[1].value.trim()]; }).filter(function (p) { return p[0] && p[1]; }); }

  function productEdit(id) {
    loadCatalog(true).then(function (c) {
      var isNew = id === "new";
      var p = isNew ? { name: "", slug: "", category_id: c.categories[0] && c.categories[0].id, summary: "", description: "", options: [], specs: [], brand: "", sku: "", unit: "pcs", moq: 1, featured: false, active: true, sort: 0, image: null }
        : c.products.filter(function (x) { return String(x.id) === id; })[0];
      if (!p) { page("products", "Product not found", "", html`<p><a href="#/products">Back to products</a></p>`); return; }
      page("products", isNew ? "Add product" : p.name, isNew ? "" : html`<a class="btn" href="/products/${p.slug}.html" target="_blank" rel="noopener">View on site</a><button class="btn btn-d" type="button" id="del-p">Delete</button>`, html`
        <form id="pform" novalidate><div class="cols"><div>
          <section class="card"><div class="grid g2">
            <label class="f span2"><span>Product name</span><input type="text" name="name" value="${p.name}" required maxlength="200"></label>
            <label class="f"><span>Category</span><select name="category_id">${c.groups.map(function (g) { return html`<optgroup label="${g.name}">${c.categories.filter(function (x) { return x.group_slug === g.slug; }).map(function (x) { return html`<option value="${x.id}"${raw(x.id === p.category_id ? " selected" : "")}>${x.name}</option>`; })}</optgroup>`; })}</select></label>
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
          <section class="card"><h2 style="margin-bottom:10px">Ordering details</h2><div class="grid g2">
            <label class="f"><span>Brand</span><input type="text" name="brand" value="${p.brand}"></label>
            <label class="f"><span>Part / model no.</span><input type="text" name="sku" value="${p.sku}"></label>
            <label class="f"><span>Unit</span><input type="text" name="unit" value="${p.unit}" list="units"><datalist id="units"><option value="pcs"><option value="set"><option value="m"><option value="kg"><option value="roll"><option value="box"><option value="lot"></datalist></label>
            <label class="f"><span>Minimum order</span><input type="number" name="moq" min="1" value="${p.moq}"></label></div></section>
          <div class="actions"><button class="btn btn-p" type="submit">${isNew ? "Create product" : "Save changes"}</button><a class="btn" href="#/products">Cancel</a></div>
        </div></div></form>`, ["Products", "#/products"]);

      $$("[data-add-pair]").forEach(function (b) { b.onclick = function () { var box = $('[data-pairs="' + b.dataset.addPair + '"]'); box.insertAdjacentHTML("beforeend", pairRow(["", ""], $$("input", box.firstElementChild || box).map(function (i) { return i.placeholder; }).concat(["", ""])).__raw); }; });
      $("#pform").addEventListener("click", function (e) { var b = e.target.closest("[data-rm-pair]"); if (b) b.closest(".pair").remove(); });
      $("#pform").onsubmit = function (e) {
        e.preventDefault();
        var o = formObj(this); o.options = readPairs("options"); o.specs = readPairs("specs"); o.category_id = Number(o.category_id);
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
        $("#del-p").onclick = function () {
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
          <div class="card-h"><h2>${g.name} <span class="muted small">/${g.slug}.html · order ${g.sort}</span></h2><div class="actions"><button class="btn btn-s" type="button" data-eg="${g.slug}">Rename</button>${cats.length ? "" : html`<button class="btn btn-s btn-d" type="button" data-dg="${g.slug}">Delete</button>`}</div></div>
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
      </div>${isNew ? "" : html`<p style="margin-top:12px"><button class="link link-d" type="button" id="del-c">Delete this category</button></p>`}`, "Save", function (o) {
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
  function customers() {
    A("/users?role=customer").then(function (rows) {
      page("customers", "Customers", "", html`
        <p class="muted" style="margin:-6px 0 14px">Customers who created an account. Guests who sent requests without an account appear under Quotes & orders.</p>
        <section class="card" style="padding:0">${rows.length ? html`<div class="tw"><table><thead><tr><th>Customer</th><th>Contact</th><th>GSTIN</th><th class="r">Quotes</th><th class="r">Orders</th><th>Joined</th><th>Last sign-in</th><th>Active</th></tr></thead><tbody>
        ${rows.map(function (u) { return html`<tr class="${u.active ? "" : "off"}"><td><b>${u.name}</b><small>${u.company}</small></td><td><a href="mailto:${u.email}">${u.email}</a><small>${u.phone}</small></td><td>${u.gstin}</td>
          <td class="r"><a href="#/quotes?q=${encodeURIComponent(u.email)}">${u.quotes}</a></td><td class="r">${u.orders}</td><td>${fmtDate(u.created_at)}</td><td>${fmtDate(u.last_login)}</td>
          <td><input type="checkbox" data-u="${u.id}"${raw(u.active ? " checked" : "")} aria-label="Account active"></td></tr>`; })}</tbody></table></div>` : html`<p class="empty">No customer accounts yet.</p>`}</section>`);
      $$("[data-u]").forEach(function (cb) { cb.onchange = function () { A("/users/" + cb.dataset.u, { method: "PATCH", body: { active: cb.checked } }).then(function () { toast(cb.checked ? "Account enabled" : "Account disabled and signed out"); cb.closest("tr").classList.toggle("off", !cb.checked); }).catch(fail); }; });
    }).catch(fail);
  }

  // ---------------------------------------------------------------- messages
  function messages() {
    A("/messages").then(function (rows) {
      page("messages", "Messages", "", html`<section class="card" style="padding:0">${rows.length ? html`<div class="tw"><table><thead><tr><th>From</th><th>Subject</th><th>Received</th><th></th></tr></thead><tbody>
        ${rows.map(function (m) { return html`<tr class="${m.is_read ? "" : "unread"}"><td>${m.name}<small>${m.email}${m.phone ? " · " + m.phone : ""}</small></td><td><button class="link" type="button" data-open="${m.id}">${m.subject || m.message.slice(0, 60) + (m.message.length > 60 ? "…" : "")}</button><div class="msg-body" data-body="${m.id}" hidden>${m.message}</div></td>
          <td>${fmtTime(m.created_at)}</td><td class="r"><div class="actions" style="justify-content:flex-end"><a class="btn btn-s" href="mailto:${m.email}?subject=${encodeURIComponent("Re: " + (m.subject || "Your message to KuberKosh"))}">Reply</a><button class="btn btn-s" type="button" data-read="${m.id}" data-v="${m.is_read ? 0 : 1}">${m.is_read ? "Mark unread" : "Mark read"}</button><button class="btn btn-s btn-d" type="button" data-del="${m.id}">Delete</button></div></td></tr>`; })}
        </tbody></table></div>` : html`<p class="empty">No messages yet. Messages from the Contact page appear here.</p>`}</section>`);
      $$("[data-open]").forEach(function (b) { b.onclick = function () {
        var body = $('[data-body="' + b.dataset.open + '"]'); body.hidden = !body.hidden;
        var tr = b.closest("tr"); if (tr.classList.contains("unread")) A("/messages/" + b.dataset.open, { method: "PATCH", body: { is_read: true } }).then(function () { tr.classList.remove("unread"); refreshCounts(); });
      }; });
      $$("[data-read]").forEach(function (b) { b.onclick = function () { A("/messages/" + b.dataset.read, { method: "PATCH", body: { is_read: b.dataset.v === "1" } }).then(function () { return refreshCounts(); }).then(messages).catch(fail); }; });
      $$("[data-del]").forEach(function (b) { b.onclick = function () { if (confirm("Delete this message?")) A("/messages/" + b.dataset.del, { method: "DELETE" }).then(function () { return refreshCounts(); }).then(messages).catch(fail); }; });
    }).catch(fail);
  }

  // ---------------------------------------------------------------- settings
  function settings() {
    Promise.all([A("/settings"), A("/users?role=admin")]).then(function (res) {
      var s = res[0], admins = res[1];
      page("settings", "Settings", "", html`
        <form id="sform" novalidate><div class="cols"><div>
          <section class="card"><h2 style="margin-bottom:12px">Company details</h2><div class="grid g2">
            <label class="f"><span>Company name</span><input type="text" name="name" value="${s.name}"></label>
            <label class="f"><span>GSTIN</span><input type="text" name="gstin" value="${s.gstin}"><small>Printed on quotations.</small></label>
            <label class="f"><span>Phone (as shown)</span><input type="text" name="phone" value="${s.phone}"></label>
            <label class="f"><span>WhatsApp number</span><input type="text" name="whatsapp" value="${s.whatsapp}"><small>With country code, digits only, e.g. 917022285927.</small></label>
            <label class="f"><span>Public email</span><input type="email" name="email" value="${s.email}"></label>
            <label class="f"><span>Send new-request alerts to</span><input type="email" name="notifyEmail" value="${s.notifyEmail}"></label>
            <label class="f span2"><span>Address</span><input type="text" name="address" value="${s.address}"></label>
            <label class="f span2"><span>Tagline</span><input type="text" name="tagline" value="${s.tagline}"><small>Shown in the home page banner and footer.</small></label>
            <label class="f span2"><span>Search engine description</span><textarea name="description" rows="2">${s.description}</textarea></label>
            <label class="f span2"><span>Website address</span><input type="url" name="url" value="${s.url}"><small>Used in emails, the sitemap and links to quotations, e.g. https://www.kuberkoshindustriesolutions.com</small></label>
          </div></section>
          <section class="card"><h2 style="margin-bottom:12px">Quotation defaults</h2><div class="grid g2">
            <label class="f"><span>GST % for new quotes</span><input type="number" name="gstRate" min="0" step="0.01" value="${s.gstRate}"></label>
            <label class="f"><span>Quotation valid for (days)</span><input type="number" name="quoteValidityDays" min="1" value="${s.quoteValidityDays}"></label>
            <label class="f span2"><span>Standard terms</span><textarea name="quoteTerms" rows="4">${s.quoteTerms}</textarea></label></div></section>
          <section class="card"><h2 style="margin-bottom:12px">Brands</h2><div class="grid g2">
            <label class="f"><span>Logo brands (one per line)</span><textarea name="logoBrands" rows="10">${(s.logoBrands || []).join("\n")}</textarea><small>Each needs a logo at src/img/brands/&lt;name&gt;.webp.</small></label>
            <label class="f"><span>Other brands (one per line)</span><textarea name="otherBrands" rows="10">${(s.otherBrands || []).join("\n")}</textarea></label></div></section>
        </div><div>
          <section class="card"><h2 style="margin-bottom:12px">Social media</h2><div class="grid">
            ${["facebook", "instagram", "linkedin", "youtube"].map(function (k) { return html`<label class="f"><span>${k.charAt(0).toUpperCase() + k.slice(1)}</span><input type="url" data-social="${k}" value="${(s.social || {})[k] || ""}" placeholder="https://"></label>`; })}
            <small class="muted">Links appear in the footer once filled in.</small></div></section>
          <section class="card"><h2 style="margin-bottom:8px">Email</h2><p>${s.mailEnabled ? html`<span class="chip chip-accepted">Sending</span> Notifications and quotations are emailed.` : html`<span class="chip chip-rejected">Off</span> SMTP is not set up on the server, so no emails go out. Everything still works in this panel. See README, section "Email".`}</p></section>
          <div class="actions"><button class="btn btn-p" type="submit">Save settings</button></div>
        </div></div></form>
        <div class="cols" style="margin-top:16px"><div>
          <section class="card"><div class="card-h"><h2>Admin users</h2><button class="btn btn-s" type="button" id="add-admin">+ Add admin</button></div>
            <div class="tw"><table><thead><tr><th>Name</th><th>Email</th><th>Last sign-in</th><th>Active</th></tr></thead><tbody>
            ${admins.map(function (u) { return html`<tr class="${u.active ? "" : "off"}"><td>${u.name}${u.id === me.id ? html` <span class="chip">you</span>` : ""}</td><td>${u.email}</td><td>${fmtTime(u.last_login)}</td><td><input type="checkbox" data-admin="${u.id}"${raw(u.active ? " checked" : "")}${raw(u.id === me.id ? " disabled" : "")} aria-label="Active"></td></tr>`; })}
            </tbody></table></div></section>
        </div><div>
          <section class="card"><h2 style="margin-bottom:12px">My password</h2>
            <form id="pwform" class="grid" novalidate><label class="f"><span>Current password</span><input type="password" name="current" autocomplete="current-password" required></label>
            <label class="f"><span>New password</span><input type="password" name="password" autocomplete="new-password" minlength="8" required><small>At least 8 characters.</small></label>
            <button class="btn" type="submit">Change password</button></form></section>
        </div></div>`);
      $("#sform").onsubmit = function (e) {
        e.preventDefault();
        var o = formObj(this);
        o.logoBrands = o.logoBrands.split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
        o.otherBrands = o.otherBrands.split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
        o.social = {}; $$("[data-social]").forEach(function (i) { o.social[i.dataset.social] = i.value.trim(); });
        var btn = $('[type="submit"]', this); busy(btn, true);
        A("/settings", { method: "PUT", body: o }).then(function () { busy(btn, false); toast("Settings saved"); }).catch(function (err) { busy(btn, false); fail(err); });
      };
      $("#pwform").onsubmit = function (e) {
        e.preventDefault(); var f = this;
        api("/api/account/password", { body: formObj(f) }).then(function () { f.reset(); toast("Password changed"); }).catch(fail);
      };
      $("#add-admin").onclick = function () {
        dialog("Add admin", html`<div class="grid g2"><label class="f"><span>Name</span><input type="text" name="name" required></label><label class="f"><span>Email</span><input type="email" name="email" required></label>
          <label class="f span2"><span>Temporary password</span><input type="text" name="password" minlength="8" required><small>Share it privately. They should change it after signing in.</small></label></div>`, "Add admin", function (o) {
          return A("/users", { body: o }).then(function () { toast("Admin added"); settings(); });
        });
      };
      $$("[data-admin]").forEach(function (cb) { cb.onchange = function () { A("/users/" + cb.dataset.admin, { method: "PATCH", body: { active: cb.checked } }).then(function () { toast("Saved"); }).catch(fail); }; });
    }).catch(fail);
  }

  boot();
})();
