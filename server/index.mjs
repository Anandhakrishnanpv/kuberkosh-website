// KuberKosh store server: storefront pages, customer accounts, quote requests and the admin API.
// Start with `npm start` (see README). Data lives in data/ (SQLite database + uploaded images).
import express from "express";
import path from "node:path";
import { writeFileSync, existsSync, unlinkSync } from "node:fs";
import { randomBytes } from "node:crypto";
import {
  ROOT, DATA_DIR, UPLOAD_DIR, db, one, many, run, tx, catalog, getSettings, saveSettings, seedIfEmpty, parseProduct, parseCategory,
  loadQuote, addEvent, quoteTotals, imageUrls, QUOTE_STATUSES, ORDER_STATUSES, STATUS_LABEL,
} from "./db.mjs";
import { hashPassword, checkPassword, passwordProblem, startSession, endSession, loadUser, throttled, clearThrottle, randomPassword, randomKey } from "./auth.mjs";
import { sendMail, mailEnabled } from "./mail.mjs";
import { writeProductSet, PRODUCT_SIZES } from "./images.mjs";
import * as V from "./views.mjs";

const PORT = Number(process.env.PORT || 4300);
const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY) app.set("trust proxy", 1);

// ------------------------------------------------------------ first run
if (seedIfEmpty()) console.log("Database created and filled from src/catalog.mjs");
if (!one("SELECT id FROM users WHERE role = 'admin' LIMIT 1")) {
  if (process.env.RENDER && !process.env.ADMIN_PASSWORD) console.warn("WARNING: ADMIN_PASSWORD is not set. Set it in the Render dashboard (Environment) so you can sign in to /admin/.");
  const email = (process.env.ADMIN_EMAIL || "admin@kuberkosh.local").toLowerCase();
  const pw = process.env.ADMIN_PASSWORD || randomPassword();
  run("INSERT INTO users(email, name, password_hash, role) VALUES(?,?,?, 'admin')", email, "Administrator", hashPassword(pw));
  if (!process.env.ADMIN_PASSWORD) {
    const f = path.join(DATA_DIR, "admin-credentials.txt");
    writeFileSync(f, `KuberKosh admin sign-in (created ${new Date().toISOString()})\nEmail: ${email}\nPassword: ${pw}\n\nSign in at /admin/ and change this password under Settings > My password, then delete this file.\n`);
    console.log(`Admin account created. Sign-in details saved to ${f}`);
  } else console.log(`Admin account created for ${email}`);
}

// Locked out? Set RESET_ADMIN_PASSWORD=1 with ADMIN_EMAIL and ADMIN_PASSWORD, restart once, then remove RESET_ADMIN_PASSWORD.
if (process.env.RESET_ADMIN_PASSWORD === "1" && process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
  const email = process.env.ADMIN_EMAIL.toLowerCase();
  const hash = hashPassword(process.env.ADMIN_PASSWORD);
  const u = one("SELECT id FROM users WHERE email = ?", email);
  if (u) { run("UPDATE users SET password_hash = ?, role = 'admin', active = 1 WHERE id = ?", hash, u.id); run("DELETE FROM sessions WHERE user_id = ?", u.id); }
  else run("INSERT INTO users(email, name, password_hash, role) VALUES(?,?,?, 'admin')", email, "Administrator", hash);
  console.log(`Admin password reset for ${email}. Remove RESET_ADMIN_PASSWORD now.`);
}

// ------------------------------------------------------------ middleware
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; form-action 'self'; base-uri 'self'");
  next();
});
// Health check for the host (Render pings this to know the site is up)
app.get("/healthz", (_req, res) => { one("SELECT 1 AS ok"); res.type("text").send("ok"); });
app.use(loadUser);

const day = 86400;
const statics = (dir, maxAge = 7 * day) => express.static(dir, { maxAge: maxAge * 1000, fallthrough: true, index: false });
app.use("/assets/fonts", statics(path.join(ROOT, "src/fonts"), 365 * day));
app.use("/assets/img", statics(path.join(ROOT, "src/img")));
app.get("/assets/site.css", (_req, res) => res.sendFile(path.join(ROOT, "src/site.css"), { maxAge: 3600e3 }));
app.use("/assets", statics(path.join(ROOT, "server/public"), 0));
app.use("/uploads", statics(UPLOAD_DIR, 30 * day));
app.get("/admin", (req, res, next) => (req.originalUrl.split("?")[0] === "/admin" ? res.redirect(301, "/admin/") : next()));
app.use("/admin", express.static(path.join(ROOT, "server/public/admin"), { maxAge: 0 }));

// CSRF defence for the API: writes must be JSON or an image upload (forces a CORS preflight cross-site),
// and when the browser sends an Origin it must be this site.
app.use("/api", (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const type = String(req.headers["content-type"] || "");
  // DELETE is never a "simple" request, so browsers always preflight it cross-site; it may come without a body.
  if (req.method !== "DELETE" && !/^application\/json|^image\//.test(type)) return res.status(415).json({ error: "Unsupported request." });
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) return res.status(403).json({ error: "Cross-site request blocked." });
  next();
});
app.use("/api", express.json({ limit: "1mb" }));

// ------------------------------------------------------------ helpers
const ctx = (req) => V.makeView(catalog(), getSettings(), req.user);
const str = (v, max = 500) => String(v ?? "").trim().slice(0, max);
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const ip = (req) => req.ip || req.socket.remoteAddress || "";
const slugify = (s) => String(s).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "item";
const quoteUrl = (q, withKey) => `/quote/${q.ref}${withKey ? `?k=${q.access_key}` : ""}`;
const absUrl = (rel) => getSettings().url.replace(/\/+$/, "") + rel;
const isoDate = (d) => d.toISOString().slice(0, 10);
const html = (res, body, code = 200) => res.status(code).type("html").send(body);

function requireAdmin(req, res, next) {
  if (!req.user) return bad(res, "Please sign in.", 401);
  if (req.user.role !== "admin") return bad(res, "Admins only.", 403);
  next();
}
// The customer can open a quote when signed in as its owner, or with its private link key.
function quoteForVisitor(req) {
  const q = loadQuote("ref = ?", str(req.params.ref, 40).toUpperCase());
  if (!q) return null;
  const k = str(req.query.k, 100);
  const owner = req.user && (q.user_id === req.user.id || req.user.role === "admin");
  return owner || (k && k === q.access_key) ? q : null;
}
const itemsText = (q) => q.items.map((i, n) => `${n + 1}. ${i.product_name}${i.variant ? ` (${i.variant})` : ""} x ${i.qty} ${i.unit}${i.notes ? ` - ${i.notes}` : ""}`).join("\n");

// ------------------------------------------------------------ storefront pages
app.get(["/", "/index.html"], (req, res) => html(res, V.homePage(ctx(req))));
app.get("/products.html", (req, res) => html(res, V.productsPage(ctx(req))));
app.get("/category/:slug.html", (req, res, next) => {
  const v = ctx(req); const c = v.categories.find((x) => x.slug === req.params.slug);
  c ? html(res, V.categoryPage(v, c)) : next();
});
app.get("/products/:slug.html", (req, res, next) => {
  const v = ctx(req); const p = v.products.find((x) => x.slug === req.params.slug);
  if (!p) return next();
  run("UPDATE products SET views = views + 1 WHERE id = ?", p.id);
  html(res, V.productPage(v, p));
});
app.get("/brands.html", (req, res) => html(res, V.brandsPage(ctx(req))));
app.get("/about.html", (req, res) => html(res, V.aboutPage(ctx(req))));
app.get("/contact.html", (req, res) => html(res, V.contactPage(ctx(req))));
app.get("/quote-list.html", (req, res) => html(res, V.quoteListPage(ctx(req))));
app.get("/track.html", (req, res) => html(res, V.trackPage(ctx(req))));
app.get("/account", (req, res) => {
  const v = ctx(req);
  if (!req.user) return html(res, V.authPage(v, { next: str(req.query.next, 200).startsWith("/") ? str(req.query.next, 200) : "" }));
  const quotes = many("SELECT * FROM quotes WHERE user_id = ? ORDER BY id DESC", req.user.id).map((q) => {
    const items = many("SELECT qty, unit_price FROM quote_items WHERE quote_id = ?", q.id);
    return { ...q, item_count: items.length, total: quoteTotals(q, items).total };
  });
  html(res, V.accountPage(v, quotes));
});
app.get("/quote/:ref", (req, res) => {
  const q = quoteForVisitor(req);
  if (!q) return req.user ? html(res, V.notFoundPage(ctx(req)), 404) : res.redirect(`/account?next=${encodeURIComponent(req.originalUrl)}`);
  html(res, V.quoteViewPage(ctx(req), q, { justSent: req.query.sent === "1", key: str(req.query.k, 100) }));
});
app.get("/quote/:ref/print", (req, res) => {
  const q = quoteForVisitor(req);
  if (!q || !q.quoted_at) return html(res, V.notFoundPage(ctx(req)), 404);
  html(res, V.quotePrintPage(getSettings(), q));
});
// Group pages: /industrial.html, /agriculture.html (only groups with more than one category)
app.get("/:group.html", (req, res, next) => {
  const v = ctx(req); const g = v.groups.find((x) => x.slug === req.params.group);
  g && v.catsIn(g.slug).length > 1 ? html(res, V.groupPage(v, g)) : next();
});
app.get("/robots.txt", (_req, res) => res.type("text").send(`User-agent: *\nDisallow: /admin/\nDisallow: /api/\nDisallow: /account\nDisallow: /quote/\nAllow: /\n\nSitemap: ${getSettings().url}/sitemap.xml\n`));
app.get("/sitemap.xml", (req, res) => {
  const v = ctx(req); const base = v.site.url.replace(/\/+$/, "");
  const urls = ["/", "/products.html", "/brands.html", "/about.html", "/contact.html",
    ...v.groups.filter((g) => v.catsIn(g.slug).length > 1).map((g) => `/${g.slug}.html`),
    ...v.categories.map((c) => `/category/${c.slug}.html`), ...v.products.map((p) => `/products/${p.slug}.html`)];
  res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${base}${u}</loc></url>`).join("")}</urlset>\n`);
});

// ------------------------------------------------------------ public API
app.get("/api/catalog", (_req, res) => {
  const { products } = catalog();
  res.set("Cache-Control", "public, max-age=300").json(products.map((p) => ({ n: p.name, s: p.slug, c: p.category_name, i: imageUrls(p.image).small, u: p.unit, k: [p.summary, p.brand, p.sku, ...(p.options || []).flat()].join(" ") })));
});

app.post("/api/quotes", async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true, url: "/" }); // honeypot
  if (throttled(`quote:${ip(req)}`, 20, 3600e3)) return bad(res, "Too many requests from this connection. Please try again later or call us.", 429);
  const f = { name: str(b.name, 120), company: str(b.company, 160), email: str(b.email, 160).toLowerCase(), phone: str(b.phone, 40), location: str(b.location, 160), gstin: str(b.gstin, 20).toUpperCase(), message: str(b.message, 5000) };
  if (!f.name) return bad(res, "Enter your name.");
  if (!emailOk(f.email)) return bad(res, "Enter a valid email address.");
  if (f.phone.replace(/\D/g, "").length < 6) return bad(res, "Enter a phone number.");
  const raw = Array.isArray(b.items) ? b.items.slice(0, 200) : [];
  const items = [];
  for (const it of raw) {
    const qty = Math.min(1e7, Math.max(0.001, Number(it.qty) || 1));
    const p = it.slug ? one("SELECT id, slug, name, unit FROM products WHERE slug = ? AND active = 1", str(it.slug, 100)) : null;
    const name = p ? p.name : str(it.name, 200);
    if (!name) continue;
    items.push({ product_id: p?.id ?? null, product_slug: p?.slug ?? null, product_name: name, variant: str(it.variant, 300), qty, unit: p?.unit || str(it.unit, 20) || "pcs", notes: str(it.notes, 1000) });
  }
  if (!items.length && !f.message) return bad(res, "Add at least one product, or describe what you need in the notes.");
  if (!items.length) items.push({ product_id: null, product_slug: null, product_name: "As described in notes", variant: "", qty: 1, unit: "lot", notes: "" });
  const s = getSettings();
  const q = tx(() => {
    const r = run(`INSERT INTO quotes(access_key, user_id, name, company, email, phone, gstin, location, message, gst_rate, terms) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      randomKey(), req.user?.id ?? null, f.name, f.company, f.email, f.phone, f.gstin, f.location, f.message, Number(s.gstRate) || 0, s.quoteTerms || "");
    const id = Number(r.lastInsertRowid);
    run("UPDATE quotes SET ref = ? WHERE id = ?", `KK-${new Date().getFullYear()}-${String(id).padStart(5, "0")}`, id);
    const ins = db.prepare("INSERT INTO quote_items(quote_id, product_id, product_slug, product_name, variant, qty, unit, notes, sort) VALUES(?,?,?,?,?,?,?,?,?)");
    items.forEach((it, i) => ins.run(id, it.product_id, it.product_slug, it.product_name, it.variant, it.qty, it.unit, it.notes, i));
    addEvent(id, "new", "Quote request received", f.name);
    return loadQuote("id = ?", id);
  });
  const link = absUrl(quoteUrl(q, true));
  sendMail({ to: s.notifyEmail, replyTo: q.email, subject: `New quote request ${q.ref} from ${q.company || q.name}`,
    text: `${q.name}${q.company ? `, ${q.company}` : ""}\n${q.email} · ${q.phone}${q.location ? `\nDelivery: ${q.location}` : ""}${q.gstin ? `\nGSTIN: ${q.gstin}` : ""}\n\n${itemsText(q)}\n\n${q.message}\n\nOpen in admin: ${absUrl(`/admin/#/quotes/${q.id}`)}` });
  sendMail({ to: q.email, subject: `We received your quote request ${q.ref}`,
    text: `Dear ${q.name},\n\nThank you for your request. Our team will reply with a priced quotation, usually within one working day.\n\nReference: ${q.ref}\n${itemsText(q)}\n\nView your request at any time: ${link}\n\n${s.name}\n${s.phone} · ${s.email}` });
  res.json({ ok: true, ref: q.ref, url: quoteUrl(q, !req.user) + (req.user ? "?sent=1" : "&sent=1") });
});

app.post("/api/quotes/:ref/accept", (req, res) => {
  const q = quoteForVisitor(req);
  if (!q) return bad(res, "Quote not found.", 404);
  if (q.status !== "quoted") return bad(res, "This quotation can no longer be accepted online. Please contact us.");
  if (q.valid_until && new Date(q.valid_until + "T23:59:59") < new Date()) return bad(res, "This quotation has expired. Please contact us for an updated price.");
  const po = str(req.body?.po_number, 80); const note = str(req.body?.note, 2000);
  run("UPDATE quotes SET status = 'accepted', order_status = 'processing', accepted_at = datetime('now'), po_number = ?, updated_at = datetime('now') WHERE id = ?", po, q.id);
  addEvent(q.id, "accepted", "Quotation accepted, order placed", q.name);
  if (note) addEvent(q.id, "note", `Customer note: ${note}`, q.name, 0);
  sendMail({ to: getSettings().notifyEmail, replyTo: q.email, subject: `Quote ${q.ref} ACCEPTED by ${q.company || q.name}`, text: `Total: ₹${q.totals.total.toFixed(2)}${po ? `\nPO: ${po}` : ""}${note ? `\nNote: ${note}` : ""}\n\n${absUrl(`/admin/#/quotes/${q.id}`)}` });
  sendMail({ to: q.email, subject: `Order confirmed: ${q.ref}`, text: `Dear ${q.name},\n\nThank you. We have received your acceptance of quotation ${q.ref} and will send the proforma invoice and dispatch details shortly.\n\n${absUrl(quoteUrl(q, true))}` });
  res.json({ ok: true });
});
app.post("/api/quotes/:ref/decline", (req, res) => {
  const q = quoteForVisitor(req);
  if (!q) return bad(res, "Quote not found.", 404);
  if (q.status !== "quoted") return bad(res, "This quotation can no longer be changed online.");
  run("UPDATE quotes SET status = 'rejected', updated_at = datetime('now') WHERE id = ?", q.id);
  addEvent(q.id, "rejected", "Quotation declined by customer", q.name);
  sendMail({ to: getSettings().notifyEmail, subject: `Quote ${q.ref} declined by ${q.company || q.name}`, text: absUrl(`/admin/#/quotes/${q.id}`) });
  res.json({ ok: true });
});

app.post("/api/track", (req, res) => {
  if (throttled(`track:${ip(req)}`, 30, 3600e3)) return bad(res, "Too many attempts. Please try again later.", 429);
  const q = one("SELECT ref, access_key, email FROM quotes WHERE ref = ? AND email = ? COLLATE NOCASE", str(req.body?.ref, 40).toUpperCase(), str(req.body?.email, 160));
  if (!q) return bad(res, "We could not find a quote with that reference and email. Check both and try again.", 404);
  res.json({ ok: true, url: quoteUrl(q, true) });
});

app.post("/api/contact", (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });
  if (throttled(`contact:${ip(req)}`, 10, 3600e3)) return bad(res, "Too many messages from this connection. Please try again later.", 429);
  const m = { name: str(b.name, 120), email: str(b.email, 160), phone: str(b.phone, 40), subject: str(b.subject, 160), message: str(b.message, 5000) };
  if (!m.name || !emailOk(m.email) || !m.message) return bad(res, "Enter your name, a valid email and your message.");
  run("INSERT INTO messages(name, email, phone, subject, message) VALUES(?,?,?,?,?)", m.name, m.email, m.phone, m.subject, m.message);
  sendMail({ to: getSettings().notifyEmail, replyTo: m.email, subject: `Website message: ${m.subject || m.name}`, text: `${m.name}\n${m.email} ${m.phone}\n\n${m.message}` });
  res.json({ ok: true });
});

// ------------------------------------------------------------ accounts
app.post("/api/auth/register", (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });
  if (throttled(`reg:${ip(req)}`, 10, 3600e3)) return bad(res, "Too many sign-ups from this connection. Please try again later.", 429);
  const u = { name: str(b.name, 120), company: str(b.company, 160), email: str(b.email, 160).toLowerCase(), phone: str(b.phone, 40) };
  if (!u.name) return bad(res, "Enter your name.");
  if (!emailOk(u.email)) return bad(res, "Enter a valid email address.");
  if (!u.phone) return bad(res, "Enter a phone number.");
  const pwErr = passwordProblem(b.password); if (pwErr) return bad(res, pwErr);
  if (one("SELECT id FROM users WHERE email = ?", u.email)) return bad(res, "An account with this email already exists. Sign in instead.");
  const r = run("INSERT INTO users(email, name, company, phone, password_hash) VALUES(?,?,?,?,?)", u.email, u.name, u.company, u.phone, hashPassword(b.password));
  const id = Number(r.lastInsertRowid);
  startSession(req, res, id);
  res.json({ ok: true });
});
app.post("/api/auth/login", (req, res) => {
  const email = str(req.body?.email, 160).toLowerCase();
  const key = `login:${ip(req)}:${email}`;
  if (throttled(key, 10)) return bad(res, "Too many sign-in attempts. Wait 15 minutes and try again.", 429);
  const u = one("SELECT id, password_hash, active FROM users WHERE email = ?", email);
  if (!u || !u.active || !checkPassword(String(req.body?.password || ""), u.password_hash)) return bad(res, "Email or password is incorrect.", 401);
  clearThrottle(key);
  startSession(req, res, u.id);
  res.json({ ok: true });
});
app.post("/api/auth/logout", (req, res) => { endSession(req, res); res.json({ ok: true }); });
app.get("/api/auth/me", (req, res) => res.json({ user: req.user }));
app.put("/api/account", (req, res) => {
  if (!req.user) return bad(res, "Please sign in.", 401);
  const b = req.body || {};
  const name = str(b.name, 120), phone = str(b.phone, 40);
  if (!name || !phone) return bad(res, "Enter your name and phone number.");
  run("UPDATE users SET name = ?, company = ?, phone = ?, gstin = ?, address = ? WHERE id = ?", name, str(b.company, 160), phone, str(b.gstin, 20).toUpperCase(), str(b.address, 500), req.user.id);
  res.json({ ok: true });
});
app.post("/api/account/password", (req, res) => {
  if (!req.user) return bad(res, "Please sign in.", 401);
  const u = one("SELECT password_hash FROM users WHERE id = ?", req.user.id);
  if (!checkPassword(String(req.body?.current || ""), u.password_hash)) return bad(res, "Your current password is incorrect.");
  const pwErr = passwordProblem(req.body?.password); if (pwErr) return bad(res, pwErr);
  run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(req.body.password), req.user.id);
  res.json({ ok: true });
});

// ------------------------------------------------------------ admin API
const A = express.Router();
A.use(requireAdmin);

A.get("/dashboard", (_req, res) => {
  const count = (sql, ...a) => one(sql, ...a).n;
  const byStatus = Object.fromEntries(QUOTE_STATUSES.map((s) => [s, count("SELECT COUNT(*) n FROM quotes WHERE status = ?", s)]));
  const orders = Object.fromEntries(ORDER_STATUSES.map((s) => [s, count("SELECT COUNT(*) n FROM quotes WHERE order_status = ?", s)]));
  const accepted = many("SELECT * FROM quotes WHERE status = 'accepted' AND order_status != 'cancelled'");
  const orderValue = accepted.reduce((s, q) => s + quoteTotals(q, many("SELECT qty, unit_price FROM quote_items WHERE quote_id = ?", q.id)).total, 0);
  const last30 = many(`SELECT date(created_at) d, COUNT(*) n FROM quotes WHERE created_at >= date('now', '-29 days') GROUP BY d ORDER BY d`);
  const topProducts = many(`SELECT product_name name, product_slug slug, COUNT(*) n, SUM(qty) qty FROM quote_items GROUP BY product_name ORDER BY n DESC LIMIT 8`);
  const mostViewed = many("SELECT name, slug, views FROM products ORDER BY views DESC LIMIT 5");
  const recent = many("SELECT id, ref, name, company, status, order_status, created_at FROM quotes ORDER BY id DESC LIMIT 8");
  res.json({
    counts: { products: count("SELECT COUNT(*) n FROM products"), activeProducts: count("SELECT COUNT(*) n FROM products WHERE active = 1"), categories: count("SELECT COUNT(*) n FROM categories"),
      customers: count("SELECT COUNT(*) n FROM users WHERE role = 'customer'"), quotes: count("SELECT COUNT(*) n FROM quotes"), unreadMessages: count("SELECT COUNT(*) n FROM messages WHERE is_read = 0"),
      quotesThisMonth: count("SELECT COUNT(*) n FROM quotes WHERE created_at >= date('now', 'start of month')") },
    byStatus, orders, orderValue, last30, topProducts, mostViewed, recent, mail: mailEnabled(),
  });
});

// Catalogue
A.get("/catalog", (_req, res) => res.json(catalog({ includeInactive: true })));
const productFields = (b) => ({
  name: str(b.name, 200), category_id: Number(b.category_id), summary: str(b.summary, 400), description: str(b.description, 5000),
  options: JSON.stringify((Array.isArray(b.options) ? b.options : []).map(([k, v]) => [str(k, 80), str(v, 400)]).filter(([k, v]) => k && v).slice(0, 20)),
  specs: JSON.stringify((Array.isArray(b.specs) ? b.specs : []).map(([k, v]) => [str(k, 80), str(v, 400)]).filter(([k, v]) => k && v).slice(0, 30)),
  brand: str(b.brand, 80), sku: str(b.sku, 80), unit: str(b.unit, 20) || "pcs", moq: Math.max(1, Number(b.moq) || 1),
  featured: b.featured ? 1 : 0, active: b.active === false ? 0 : 1, sort: Number(b.sort) || 0,
});
function uniqueSlug(table, base, exceptId = 0) {
  let s = slugify(base), n = 1;
  while (one(`SELECT id FROM ${table} WHERE slug = ? AND id != ?`, s, exceptId)) s = `${slugify(base)}-${++n}`;
  return s;
}
A.post("/products", (req, res) => {
  const f = productFields(req.body || {});
  if (!f.name) return bad(res, "Enter a product name.");
  if (!one("SELECT id FROM categories WHERE id = ?", f.category_id)) return bad(res, "Choose a category.");
  const slug = uniqueSlug("products", str(req.body.slug, 80) || f.name);
  const r = run(`INSERT INTO products(slug, name, category_id, summary, description, options, specs, brand, sku, unit, moq, featured, active, sort) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    slug, f.name, f.category_id, f.summary, f.description, f.options, f.specs, f.brand, f.sku, f.unit, f.moq, f.featured, f.active, f.sort);
  res.json(parseProduct(one("SELECT * FROM products WHERE id = ?", r.lastInsertRowid)));
});
A.put("/products/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!one("SELECT id FROM products WHERE id = ?", id)) return bad(res, "Product not found.", 404);
  const f = productFields(req.body || {});
  if (!f.name) return bad(res, "Enter a product name.");
  if (!one("SELECT id FROM categories WHERE id = ?", f.category_id)) return bad(res, "Choose a category.");
  const slug = req.body.slug ? uniqueSlug("products", str(req.body.slug, 80), id) : one("SELECT slug FROM products WHERE id = ?", id).slug;
  run(`UPDATE products SET slug=?, name=?, category_id=?, summary=?, description=?, options=?, specs=?, brand=?, sku=?, unit=?, moq=?, featured=?, active=?, sort=?, updated_at=datetime('now') WHERE id=?`,
    slug, f.name, f.category_id, f.summary, f.description, f.options, f.specs, f.brand, f.sku, f.unit, f.moq, f.featured, f.active, f.sort, id);
  res.json(parseProduct(one("SELECT * FROM products WHERE id = ?", id)));
});
A.patch("/products/:id", (req, res) => { // quick toggles from the list
  const id = Number(req.params.id); const b = req.body || {};
  if ("active" in b) run("UPDATE products SET active = ? WHERE id = ?", b.active ? 1 : 0, id);
  if ("featured" in b) run("UPDATE products SET featured = ? WHERE id = ?", b.featured ? 1 : 0, id);
  res.json({ ok: true });
});
A.delete("/products/:id", (req, res) => {
  const p = one("SELECT image FROM products WHERE id = ?", Number(req.params.id));
  if (!p) return bad(res, "Product not found.", 404);
  run("DELETE FROM products WHERE id = ?", Number(req.params.id));
  removeUpload(p.image);
  res.json({ ok: true });
});

// Image upload: raw image body. Checked by its first bytes, not by the name or header.
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}
function removeUpload(image) {
  if (!image || !image.startsWith("upload:")) return;
  const base = path.basename(image.slice(7));
  const files = base.includes(".") ? [base] : PRODUCT_SIZES.map(([, s]) => `${base}${s}.webp`);
  for (const f of files) { const p = path.join(UPLOAD_DIR, f); if (existsSync(p)) try { unlinkSync(p); } catch {} }
}
// Uploads are re-encoded by sharp into 1600 / 800 / 400 px WebP, so a large camera photo becomes a fast HD image.
A.post("/products/:id/image", express.raw({ type: "image/*", limit: "20mb" }), async (req, res) => {
  const id = Number(req.params.id);
  const p = one("SELECT image FROM products WHERE id = ?", id);
  if (!p) return bad(res, "Product not found.", 404);
  if (!Buffer.isBuffer(req.body) || !sniff(req.body)) return bad(res, "Upload a JPG, PNG or WebP image (up to 20 MB).");
  const fit = req.query.fit === "cover" ? "cover" : "contain";
  const base = randomBytes(10).toString("hex");
  let info;
  try { info = await writeProductSet(req.body, UPLOAD_DIR, base, { fit }); }
  catch { return bad(res, "That image could not be read. Try saving it again as JPG or PNG."); }
  run("UPDATE products SET image = ?, updated_at = datetime('now') WHERE id = ?", `upload:${base}`, id);
  removeUpload(p.image);
  res.json({ ok: true, image: `upload:${base}`, url: `/uploads/${base}-800.webp`, width: info.width, height: info.height,
    note: Math.max(info.width, info.height) < 1200 ? "This photo is small, so it may look soft on HD screens. 1600 px or larger is best." : "" });
});

const categoryFields = (b) => ({ name: str(b.name, 120), short: str(b.short, 60) || null, group_slug: str(b.group_slug, 60), icon: str(b.icon, 30) || "pump", image: str(b.image, 120) || null,
  intro: str(b.intro, 1000), features: JSON.stringify((Array.isArray(b.features) ? b.features : []).map((x) => str(x, 200)).filter(Boolean).slice(0, 12)), sort: Number(b.sort) || 0, active: b.active === false ? 0 : 1 });
A.post("/categories", (req, res) => {
  const f = categoryFields(req.body || {});
  if (!f.name) return bad(res, "Enter a category name.");
  if (!one("SELECT slug FROM groups WHERE slug = ?", f.group_slug)) return bad(res, "Choose a menu group.");
  const slug = uniqueSlug("categories", str(req.body.slug, 80) || f.name);
  const r = run("INSERT INTO categories(slug, group_slug, name, short, icon, image, intro, features, sort, active) VALUES(?,?,?,?,?,?,?,?,?,?)", slug, f.group_slug, f.name, f.short, f.icon, f.image, f.intro, f.features, f.sort, f.active);
  res.json(parseCategory(one("SELECT * FROM categories WHERE id = ?", r.lastInsertRowid)));
});
A.put("/categories/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!one("SELECT id FROM categories WHERE id = ?", id)) return bad(res, "Category not found.", 404);
  const f = categoryFields(req.body || {});
  if (!f.name) return bad(res, "Enter a category name.");
  if (!one("SELECT slug FROM groups WHERE slug = ?", f.group_slug)) return bad(res, "Choose a menu group.");
  const slug = req.body.slug ? uniqueSlug("categories", str(req.body.slug, 80), id) : one("SELECT slug FROM categories WHERE id = ?", id).slug;
  run("UPDATE categories SET slug=?, group_slug=?, name=?, short=?, icon=?, image=?, intro=?, features=?, sort=?, active=? WHERE id=?", slug, f.group_slug, f.name, f.short, f.icon, f.image, f.intro, f.features, f.sort, f.active, id);
  res.json(parseCategory(one("SELECT * FROM categories WHERE id = ?", id)));
});
A.delete("/categories/:id", (req, res) => {
  const id = Number(req.params.id);
  if (one("SELECT COUNT(*) n FROM products WHERE category_id = ?", id).n) return bad(res, "Move or delete the products in this category first.");
  run("DELETE FROM categories WHERE id = ?", id);
  res.json({ ok: true });
});
A.post("/groups", (req, res) => {
  const name = str(req.body?.name, 60); if (!name) return bad(res, "Enter a group name.");
  const slug = slugify(str(req.body?.slug, 60) || name);
  if (one("SELECT slug FROM groups WHERE slug = ?", slug)) return bad(res, "A group with this address already exists.");
  if (["products", "brands", "about", "contact", "quote-list", "track", "index"].includes(slug)) return bad(res, "That name is reserved. Choose another.");
  run("INSERT INTO groups(slug, name, sort) VALUES(?,?,?)", slug, name, Number(req.body?.sort) || 0);
  res.json({ ok: true });
});
A.put("/groups/:slug", (req, res) => {
  const name = str(req.body?.name, 60); if (!name) return bad(res, "Enter a group name.");
  run("UPDATE groups SET name = ?, sort = ? WHERE slug = ?", name, Number(req.body?.sort) || 0, req.params.slug);
  res.json({ ok: true });
});
A.delete("/groups/:slug", (req, res) => {
  if (one("SELECT COUNT(*) n FROM categories WHERE group_slug = ?", req.params.slug).n) return bad(res, "Move or delete the categories in this group first.");
  run("DELETE FROM groups WHERE slug = ?", req.params.slug);
  res.json({ ok: true });
});

// Quotes and orders
A.get("/quotes", (req, res) => {
  const where = [], args = [];
  const s = str(req.query.status, 20);
  if (s === "orders") where.push("q.status = 'accepted'");
  else if (QUOTE_STATUSES.includes(s)) { where.push("q.status = ?"); args.push(s); }
  else if (ORDER_STATUSES.includes(s)) { where.push("q.order_status = ?"); args.push(s); }
  const term = str(req.query.q, 100);
  if (term) { where.push("(q.ref LIKE ? OR q.name LIKE ? OR q.company LIKE ? OR q.email LIKE ? OR q.phone LIKE ? OR EXISTS (SELECT 1 FROM quote_items i WHERE i.quote_id = q.id AND i.product_name LIKE ?))"); args.push(...Array(6).fill(`%${term}%`)); }
  const rows = many(`SELECT q.* FROM quotes q ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY q.id DESC LIMIT 500`, ...args);
  res.json(rows.map((q) => { const items = many("SELECT qty, unit_price FROM quote_items WHERE quote_id = ?", q.id); const t = quoteTotals(q, items); return { ...q, access_key: undefined, item_count: items.length, total: t.total, priced: t.priced }; }));
});
A.get("/quotes.csv", (_req, res) => {
  const rows = many("SELECT * FROM quotes ORDER BY id DESC");
  const cell = (v) => { const s = String(v ?? ""); return /[",\n]|^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
  const head = ["Reference", "Date", "Status", "Order status", "Name", "Company", "Email", "Phone", "Location", "GSTIN", "Items", "Total (INR)", "PO"];
  const lines = rows.map((q) => { const items = many("SELECT * FROM quote_items WHERE quote_id = ?", q.id); const t = quoteTotals(q, items);
    return [q.ref, q.created_at, STATUS_LABEL[q.status], STATUS_LABEL[q.order_status] || "", q.name, q.company, q.email, q.phone, q.location, q.gstin, items.map((i) => `${i.product_name} x ${i.qty}`).join("; "), q.quoted_at ? t.total.toFixed(2) : "", q.po_number].map(cell).join(","); });
  res.type("text/csv").attachment(`kuberkosh-quotes-${isoDate(new Date())}.csv`).send("﻿" + [head.join(","), ...lines].join("\r\n"));
});
A.get("/quotes/:id", (req, res) => {
  const q = loadQuote("id = ?", Number(req.params.id));
  if (!q) return bad(res, "Quote not found.", 404);
  q.customer = q.user_id ? one("SELECT id, name, email, company FROM users WHERE id = ?", q.user_id) : null;
  q.link = quoteUrl(q, true);
  res.json(q);
});
// Manual entry for requests that arrive by phone, WhatsApp or email
A.post("/quotes", (req, res) => {
  const b = req.body || {};
  const name = str(b.name, 120), email = str(b.email, 160).toLowerCase(), phone = str(b.phone, 40);
  if (!name || !emailOk(email) || !phone) return bad(res, "Enter the customer's name, a valid email and a phone number.");
  const s = getSettings();
  const user = one("SELECT id FROM users WHERE email = ?", email);
  const id = tx(() => {
    const r = run(`INSERT INTO quotes(access_key, user_id, name, company, email, phone, location, message, source, gst_rate, terms) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      randomKey(), user?.id ?? null, name, str(b.company, 160), email, phone, str(b.location, 160), str(b.message, 5000), str(b.source, 30) || "phone", Number(s.gstRate) || 0, s.quoteTerms || "");
    const id = Number(r.lastInsertRowid);
    run("UPDATE quotes SET ref = ? WHERE id = ?", `KK-${new Date().getFullYear()}-${String(id).padStart(5, "0")}`, id);
    addEvent(id, "new", "Quote request received", req.user.name);
    return id;
  });
  res.json({ id });
});
A.put("/quotes/:id", (req, res) => {
  const id = Number(req.params.id);
  const q = one("SELECT * FROM quotes WHERE id = ?", id);
  if (!q) return bad(res, "Quote not found.", 404);
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items.slice(0, 300) : null;
  tx(() => {
    run(`UPDATE quotes SET name=?, company=?, email=?, phone=?, gstin=?, location=?, gst_rate=?, freight=?, discount=?, valid_until=?, terms=?, customer_note=?, admin_note=?, tracking=?, po_number=?, updated_at=datetime('now') WHERE id=?`,
      str(b.name ?? q.name, 120), str(b.company ?? q.company, 160), str(b.email ?? q.email, 160), str(b.phone ?? q.phone, 40), str(b.gstin ?? q.gstin, 20), str(b.location ?? q.location, 160),
      Math.max(0, Number(b.gst_rate ?? q.gst_rate) || 0), Math.max(0, Number(b.freight ?? q.freight) || 0), Math.max(0, Number(b.discount ?? q.discount) || 0),
      /^\d{4}-\d{2}-\d{2}$/.test(b.valid_until || "") ? b.valid_until : q.valid_until, str(b.terms ?? q.terms, 4000), str(b.customer_note ?? q.customer_note, 4000),
      str(b.admin_note ?? q.admin_note, 4000), str(b.tracking ?? q.tracking, 1000), str(b.po_number ?? q.po_number, 80), id);
    if (items) {
      run("DELETE FROM quote_items WHERE quote_id = ?", id);
      const ins = db.prepare("INSERT INTO quote_items(quote_id, product_id, product_slug, product_name, variant, qty, unit, notes, unit_price, lead_time, sort) VALUES(?,?,?,?,?,?,?,?,?,?,?)");
      items.forEach((it, i) => {
        const name = str(it.product_name, 200); if (!name) return;
        const p = it.product_slug ? one("SELECT id, slug FROM products WHERE slug = ?", str(it.product_slug, 100)) : null;
        const price = it.unit_price === "" || it.unit_price == null ? null : Math.max(0, Number(it.unit_price) || 0);
        ins.run(id, p?.id ?? null, p?.slug ?? null, name, str(it.variant, 300), Math.max(0.001, Number(it.qty) || 1), str(it.unit, 20) || "pcs", str(it.notes, 1000), price, str(it.lead_time, 80), i);
      });
    }
    if (q.status === "new") { run("UPDATE quotes SET status = 'reviewing' WHERE id = ?", id); addEvent(id, "reviewing", "Our team is preparing your quotation", req.user.name); }
  });
  res.json(loadQuote("id = ?", id));
});
A.post("/quotes/:id/send", (req, res) => {
  const id = Number(req.params.id);
  const q = loadQuote("id = ?", id);
  if (!q) return bad(res, "Quote not found.", 404);
  if (!q.items.length) return bad(res, "Add at least one line before sending.");
  if (!q.totals.priced) return bad(res, "Enter a unit price for every line before sending the quotation.");
  if (["accepted"].includes(q.status)) return bad(res, "This quote has already been accepted.");
  const s = getSettings();
  const valid = q.valid_until && new Date(q.valid_until) > new Date() ? q.valid_until : isoDate(new Date(Date.now() + (Number(s.quoteValidityDays) || 15) * 864e5));
  run("UPDATE quotes SET status = 'quoted', quoted_at = datetime('now'), valid_until = ?, updated_at = datetime('now') WHERE id = ?", valid, id);
  addEvent(id, "quoted", q.quoted_at ? "Revised quotation sent" : "Quotation sent", req.user.name);
  const fresh = loadQuote("id = ?", id);
  sendMail({ to: q.email, replyTo: s.email, subject: `Your quotation ${q.ref} from ${s.name}`,
    text: `Dear ${q.name},\n\nYour quotation ${q.ref} is ready. Total: ₹${fresh.totals.total.toLocaleString("en-IN", { minimumFractionDigits: 2 })} (incl. GST), valid until ${valid}.\n\nView, download or accept it here:\n${absUrl(quoteUrl(fresh, true))}\n\n${q.customer_note ? q.customer_note + "\n\n" : ""}${s.name}\n${s.phone} · ${s.email}` });
  res.json(fresh);
});
A.post("/quotes/:id/status", (req, res) => {
  const id = Number(req.params.id);
  const q = one("SELECT * FROM quotes WHERE id = ?", id);
  if (!q) return bad(res, "Quote not found.", 404);
  const b = req.body || {};
  const note = str(b.note, 1000);
  if (b.status) {
    if (!QUOTE_STATUSES.includes(b.status)) return bad(res, "Unknown status.");
    run("UPDATE quotes SET status = ?, order_status = CASE WHEN ? = 'accepted' THEN COALESCE(order_status, 'processing') ELSE NULL END, accepted_at = CASE WHEN ? = 'accepted' THEN COALESCE(accepted_at, datetime('now')) ELSE accepted_at END, updated_at = datetime('now') WHERE id = ?", b.status, b.status, b.status, id);
    addEvent(id, b.status, note || STATUS_LABEL[b.status], req.user.name);
  }
  if (b.order_status) {
    if (!ORDER_STATUSES.includes(b.order_status)) return bad(res, "Unknown order status.");
    if (q.status !== "accepted" && !b.status) return bad(res, "Only accepted quotes have an order status.");
    run("UPDATE quotes SET order_status = ?, tracking = COALESCE(?, tracking), updated_at = datetime('now') WHERE id = ?", b.order_status, b.tracking != null ? str(b.tracking, 1000) : null, id);
    addEvent(id, b.order_status, note || STATUS_LABEL[b.order_status], req.user.name);
  }
  if (!b.status && !b.order_status && note) addEvent(id, "note", note, req.user.name, b.public ? 1 : 0);
  if (b.notify && (b.status || b.order_status)) {
    const label = STATUS_LABEL[b.order_status || b.status];
    sendMail({ to: q.email, subject: `Update on ${q.ref}: ${label}`, text: `Dear ${q.name},\n\nStatus of ${q.ref}: ${label}.${note ? `\n\n${note}` : ""}${b.tracking ? `\n\nDispatch details: ${b.tracking}` : ""}\n\n${absUrl(quoteUrl(q, true))}\n\n${getSettings().name}` });
  }
  res.json(loadQuote("id = ?", id));
});
A.delete("/quotes/:id", (req, res) => { run("DELETE FROM quotes WHERE id = ?", Number(req.params.id)); res.json({ ok: true }); });

// Customers and admins
A.get("/users", (req, res) => {
  const role = req.query.role === "admin" ? "admin" : "customer";
  res.json(many(`SELECT u.id, u.email, u.name, u.company, u.phone, u.gstin, u.address, u.role, u.active, u.created_at, u.last_login,
    (SELECT COUNT(*) FROM quotes q WHERE q.user_id = u.id) quotes, (SELECT COUNT(*) FROM quotes q WHERE q.user_id = u.id AND q.status = 'accepted') orders
    FROM users u WHERE u.role = ? ORDER BY u.id DESC`, role));
});
A.post("/users", (req, res) => { // add an admin
  const b = req.body || {};
  const email = str(b.email, 160).toLowerCase(), name = str(b.name, 120);
  if (!name || !emailOk(email)) return bad(res, "Enter a name and a valid email.");
  const pwErr = passwordProblem(b.password); if (pwErr) return bad(res, pwErr);
  const existing = one("SELECT id FROM users WHERE email = ?", email);
  if (existing) run("UPDATE users SET role = 'admin', password_hash = ?, active = 1 WHERE id = ?", hashPassword(b.password), existing.id);
  else run("INSERT INTO users(email, name, password_hash, role) VALUES(?,?,?, 'admin')", email, name, hashPassword(b.password));
  res.json({ ok: true });
});
A.patch("/users/:id", (req, res) => {
  const id = Number(req.params.id); const b = req.body || {};
  if (id === req.user.id && (b.active === false || b.role === "customer")) return bad(res, "You cannot disable or demote your own account.");
  if ("active" in b) { run("UPDATE users SET active = ? WHERE id = ?", b.active ? 1 : 0, id); if (!b.active) run("DELETE FROM sessions WHERE user_id = ?", id); }
  if (b.role === "customer" || b.role === "admin") run("UPDATE users SET role = ? WHERE id = ?", b.role, id);
  res.json({ ok: true });
});

// Messages
A.get("/messages", (_req, res) => res.json(many("SELECT * FROM messages ORDER BY id DESC LIMIT 500")));
A.patch("/messages/:id", (req, res) => { run("UPDATE messages SET is_read = ? WHERE id = ?", req.body?.is_read ? 1 : 0, Number(req.params.id)); res.json({ ok: true }); });
A.delete("/messages/:id", (req, res) => { run("DELETE FROM messages WHERE id = ?", Number(req.params.id)); res.json({ ok: true }); });

// Settings
A.get("/settings", (_req, res) => res.json({ ...getSettings(), mailEnabled: mailEnabled() }));
A.put("/settings", (req, res) => {
  const b = req.body || {}; const patch = {};
  for (const k of ["name", "tagline", "url", "description", "phone", "whatsapp", "email", "address", "notifyEmail", "quoteTerms", "gstin"]) if (k in b) patch[k] = str(b[k], 4000);
  if ("whatsapp" in patch) patch.whatsapp = patch.whatsapp.replace(/\D/g, "");
  if ("url" in patch) patch.url = patch.url.replace(/\/+$/, "");
  if ("gstRate" in b) patch.gstRate = Math.max(0, Number(b.gstRate) || 0);
  if ("quoteValidityDays" in b) patch.quoteValidityDays = Math.max(1, Math.round(Number(b.quoteValidityDays) || 15));
  if (b.social && typeof b.social === "object") patch.social = Object.fromEntries(["facebook", "instagram", "linkedin", "youtube"].map((k) => [k, /^https?:\/\//.test(str(b.social[k], 300)) ? str(b.social[k], 300) : ""]));
  for (const k of ["logoBrands", "otherBrands"]) if (Array.isArray(b[k])) patch[k] = b[k].map((x) => str(x, 80)).filter(Boolean).slice(0, 300);
  saveSettings(patch);
  res.json(getSettings());
});

app.use("/api/admin", A);
app.use("/api", (_req, res) => bad(res, "Not found.", 404));

// ------------------------------------------------------------ errors
app.use((req, res) => html(res, V.notFoundPage(ctx(req)), 404));
app.use((err, req, res, _next) => {
  if (err.type === "entity.too.large") return bad(res, "That file or request is too large.", 413);
  if (err.type === "entity.parse.failed") return bad(res, "The request could not be read.");
  console.error(err);
  if (req.path.startsWith("/api/")) return bad(res, "Something went wrong on our side. Please try again.", 500);
  res.status(500).type("text").send("Something went wrong. Please try again.");
});

// Clear out expired sessions and old throttle rows once an hour
setInterval(() => { run("DELETE FROM sessions WHERE expires_at < ?", Date.now()); run("DELETE FROM login_attempts WHERE first_at < ?", Date.now() - 864e5); }, 3600e3).unref();

const server = app.listen(PORT, () => console.log(`KuberKosh store running at http://localhost:${PORT}  (admin: http://localhost:${PORT}/admin/)`));

// On redeploy the host sends SIGTERM: finish open requests, then close the database cleanly.
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => {
  server.close(() => { try { db.close(); } catch {} process.exit(0); });
  setTimeout(() => process.exit(0), 8000).unref();
});
