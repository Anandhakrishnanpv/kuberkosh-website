// KuberKosh store server: storefront pages, customer accounts, quote requests and the admin API.
// Start with `npm start` (see README). Data lives in data/ (SQLite database + uploaded images).
import express from "express";
import path from "node:path";
import { writeFileSync } from "node:fs";
import {
  ROOT, DATA_DIR, UPLOAD_DIR, db, one, many, run, tx, catalog, getSettings, seedIfEmpty,
  loadQuote, addEvent, quoteTotals, imageUrls, isStaff,
} from "./db.mjs";
import { hashPassword, checkPassword, passwordProblem, startSession, endSession, loadUser, throttled, clearThrottle, randomPassword, randomKey } from "./auth.mjs";
import { sendMail } from "./mail.mjs";
import * as V from "./views.mjs";
import { A } from "./admin.mjs";
import { cloudEnabled, save as saveToCloud } from "./cloud.mjs";
import { str, emailOk, bad, ip, quoteUrl, absUrl, itemsText, quoteRef } from "./util.mjs";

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
const html = (res, body, code = 200) => res.status(code).type("html").send(body);

// The customer can open a quote when signed in as its owner, or with its private link key.
function quoteForVisitor(req) {
  const q = loadQuote("ref = ?", str(req.params.ref, 40).toUpperCase());
  if (!q) return null;
  const k = str(req.query.k, 100);
  const owner = req.user && (q.user_id === req.user.id || isStaff(req.user));
  return owner || (k && k === q.access_key) ? q : null;
}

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
  html(res, V.quotePrintPage(getSettings(), q, { proforma: req.query.doc === "proforma" && !!q.invoice_no }));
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
    run("UPDATE quotes SET ref = ? WHERE id = ?", quoteRef(id), id);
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

// ------------------------------------------------------------ admin API (server/admin.mjs)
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

const server = app.listen(PORT, () => {
  console.log(cloudEnabled ? "Saving data to Supabase Storage (free hosting mode)" : "Saving data on this computer (data/ folder)");
  console.log(`KuberKosh store running at http://localhost:${PORT}  (admin: http://localhost:${PORT}/admin/)`);
});

// On redeploy or sleep the host sends SIGTERM. Stop taking new connections, save to Supabase straight away
// (free hosting; the host's proxy may keep connections open, so we do not wait for them), then close the database.
let stopping = false;
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, async () => {
  if (stopping) return; stopping = true;
  console.log(`${sig} received, shutting down`);
  setTimeout(() => process.exit(0), 25000).unref();
  server.close();
  server.closeIdleConnections?.();
  if (cloudEnabled) { try { await saveToCloud(); console.log("[cloud] saved before shutdown"); } catch (e) { console.error("[cloud] final save failed:", e.message); } }
  try { db.close(); } catch {}
  process.exit(0);
});
