// Admin API, mounted at /api/admin. Everything the admin panel (server/public/admin) does goes through here.
// Roles: 'admin' can do everything; 'staff' handles daily work (quotes, orders, payments, products, customers,
// messages) but cannot change settings, manage team accounts, delete records, import, or download backups.
import express from "express";
import path from "node:path";
import { existsSync, unlinkSync, mkdirSync, rmSync, copyFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import {
  DATA_DIR, UPLOAD_DIR, db, one, many, run, tx, catalog, getSettings, saveSettings, parseProduct, parseCategory,
  loadQuote, addEvent, quoteTotals, paymentInfo, isStaff, QUOTE_STATUSES, ORDER_STATUSES, STATUS_LABEL,
} from "./db.mjs";
import { hashPassword, passwordProblem, randomPassword, randomKey } from "./auth.mjs";
import { sendMail, mailEnabled, testMail } from "./mail.mjs";
import { writeProductSet, writeBannerSet, PRODUCT_SIZES } from "./images.mjs";
import { str, emailOk, bad, slugify, quoteUrl, absUrl, isoDate, quoteRef, csv, parseCsv } from "./util.mjs";

export const A = express.Router();
export const SITE_UPLOADS = path.join(UPLOAD_DIR, "site");
mkdirSync(SITE_UPLOADS, { recursive: true });

A.use((req, res, next) => {
  if (!req.user) return bad(res, "Please sign in.", 401);
  if (!isStaff(req.user)) return bad(res, "Admins only.", 403);
  next();
});
function adminOnly(req, res, next) {
  if (req.user.role !== "admin") return bad(res, "Only a full admin can do this. Ask an admin.", 403);
  next();
}

// ------------------------------------------------------------ activity log
// Every successful change is written to audit_log. Routes describe themselves with log(res, ...);
// anything without a description is logged by method and path.
A.use((req, res, next) => {
  if (req.method === "GET") return next();
  res.on("finish", () => {
    if (res.statusCode >= 400 || res.locals.audit === false) return;
    const [action, entity = "", id = "", details = ""] = res.locals.audit || [`${req.method} ${req.path}`];
    try {
      run("INSERT INTO audit_log(user_id, user_name, action, entity, entity_id, details) VALUES(?,?,?,?,?,?)",
        req.user?.id ?? null, req.user?.name || "", action, entity, String(id ?? ""), String(details ?? "").slice(0, 1000));
    } catch (e) { console.error("[audit]", e.message); }
  });
  next();
});
const log = (res, action, entity = "", id = "", details = "") => { res.locals.audit = [action, entity, id, details]; };

// ------------------------------------------------------------ helpers
const money = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const paidFor = (id) => one("SELECT COALESCE(SUM(amount), 0) s FROM payments WHERE quote_id = ?", id).s;
function quoteSummary(q) {
  const items = many("SELECT qty, unit_price FROM quote_items WHERE quote_id = ?", q.id);
  const t = quoteTotals(q, items);
  return { ...q, access_key: undefined, item_count: items.length, total: t.total, priced: t.priced, ...(q.status === "accepted" ? paymentInfo(t.total, paidFor(q.id)) : {}) };
}
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}
const uploadFiles = (image) => {
  if (!image || !image.startsWith("upload:")) return [];
  const base = path.basename(image.slice(7));
  return base.includes(".") ? [base] : PRODUCT_SIZES.map(([, s]) => `${base}${s}.webp`);
};
function removeUpload(image) {
  if (image && one("SELECT COUNT(*) n FROM products WHERE image = ?", image).n) return; // still used by another product
  for (const f of uploadFiles(image)) { const p = path.join(UPLOAD_DIR, f); if (existsSync(p)) try { unlinkSync(p); } catch {} }
}
function uniqueSlug(table, base, exceptId = 0) {
  let s = slugify(base), n = 1;
  while (one(`SELECT id FROM ${table} WHERE slug = ? AND id != ?`, s, exceptId)) s = `${slugify(base)}-${++n}`;
  return s;
}
const range = (req) => {
  const to = DATE.test(req.query.to || "") ? req.query.to : isoDate(new Date());
  const d = new Date(); d.setMonth(d.getMonth() - 11, 1);
  const from = DATE.test(req.query.from || "") ? req.query.from : isoDate(d);
  return { from, to };
};

// ------------------------------------------------------------ dashboard and search
A.get("/dashboard", (_req, res) => {
  const count = (sql, ...a) => one(sql, ...a).n;
  const byStatus = Object.fromEntries(QUOTE_STATUSES.map((s) => [s, count("SELECT COUNT(*) n FROM quotes WHERE status = ?", s)]));
  const orders = Object.fromEntries(ORDER_STATUSES.map((s) => [s, count("SELECT COUNT(*) n FROM quotes WHERE order_status = ?", s)]));
  const accepted = many("SELECT * FROM quotes WHERE status = 'accepted' AND order_status != 'cancelled'").map(quoteSummary);
  const orderValue = accepted.reduce((s, q) => s + q.total, 0);
  const unpaid = accepted.filter((q) => q.balance > 0.5).sort((a, b) => b.balance - a.balance);
  const last30 = many(`SELECT date(created_at) d, COUNT(*) n FROM quotes WHERE created_at >= date('now', '-29 days') GROUP BY d ORDER BY d`);
  const topProducts = many(`SELECT product_name name, product_slug slug, COUNT(*) n, SUM(qty) qty FROM quote_items GROUP BY product_name ORDER BY n DESC LIMIT 8`);
  const mostViewed = many("SELECT name, slug, views FROM products ORDER BY views DESC LIMIT 5");
  const recent = many("SELECT id, ref, name, company, status, order_status, created_at FROM quotes ORDER BY id DESC LIMIT 8");
  const attention = {
    waiting: many("SELECT id, ref, name, company, created_at FROM quotes WHERE status = 'new' AND created_at < datetime('now', '-1 day') ORDER BY id LIMIT 8"),
    expiring: many("SELECT id, ref, name, company, valid_until FROM quotes WHERE status = 'quoted' AND valid_until BETWEEN date('now') AND date('now', '+3 days') ORDER BY valid_until LIMIT 8"),
    expired: many("SELECT id, ref, name, company, valid_until FROM quotes WHERE status = 'quoted' AND valid_until < date('now') ORDER BY valid_until DESC LIMIT 8"),
    slow: many("SELECT id, ref, name, company, accepted_at FROM quotes WHERE status = 'accepted' AND order_status = 'processing' AND accepted_at < datetime('now', '-7 days') ORDER BY accepted_at LIMIT 8"),
    unpaid: unpaid.slice(0, 8).map((q) => ({ id: q.id, ref: q.ref, name: q.name, company: q.company, balance: q.balance, order_status: q.order_status })),
  };
  res.json({
    counts: { products: count("SELECT COUNT(*) n FROM products"), activeProducts: count("SELECT COUNT(*) n FROM products WHERE active = 1"), categories: count("SELECT COUNT(*) n FROM categories"),
      customers: count("SELECT COUNT(*) n FROM users WHERE role = 'customer'"), quotes: count("SELECT COUNT(*) n FROM quotes"), unreadMessages: count("SELECT COUNT(*) n FROM messages WHERE is_read = 0"),
      quotesThisMonth: count("SELECT COUNT(*) n FROM quotes WHERE created_at >= date('now', 'start of month')"),
      paidThisMonth: one("SELECT COALESCE(SUM(amount), 0) s FROM payments WHERE paid_on >= date('now', 'start of month')").s },
    byStatus, orders, orderValue, receivable: unpaid.reduce((s, q) => s + q.balance, 0), last30, topProducts, mostViewed, recent, attention, mail: mailEnabled(),
  });
});

A.get("/search", (req, res) => {
  const t = str(req.query.q, 100);
  if (t.length < 2) return res.json({ quotes: [], products: [], customers: [], messages: [] });
  const like = `%${t}%`, L = (n) => Array(n).fill(like);
  res.json({
    quotes: many("SELECT id, ref, name, company, status, order_status FROM quotes WHERE ref LIKE ? OR name LIKE ? OR company LIKE ? OR email LIKE ? OR phone LIKE ? OR po_number LIKE ? OR invoice_no LIKE ? ORDER BY id DESC LIMIT 6", ...L(7)),
    products: many("SELECT id, name, slug, sku, brand, active FROM products WHERE name LIKE ? OR sku LIKE ? OR brand LIKE ? OR slug LIKE ? ORDER BY name LIMIT 6", ...L(4)),
    customers: many("SELECT id, name, email, company FROM users WHERE role = 'customer' AND (name LIKE ? OR email LIKE ? OR company LIKE ? OR phone LIKE ? OR gstin LIKE ?) ORDER BY id DESC LIMIT 6", ...L(5)),
    messages: many("SELECT id, name, email, subject FROM messages WHERE name LIKE ? OR email LIKE ? OR subject LIKE ? OR message LIKE ? ORDER BY id DESC LIMIT 4", ...L(4)),
  });
});

// ------------------------------------------------------------ catalogue
A.get("/catalog", (_req, res) => res.json(catalog({ includeInactive: true })));
const price = (v) => (v === "" || v == null ? null : Math.max(0, Number(v) || 0));
const pairs = (v, n) => JSON.stringify((Array.isArray(v) ? v : []).map(([k, x]) => [str(k, 80), str(x, 400)]).filter(([k, x]) => k && x).slice(0, n));
const productFields = (b) => ({
  name: str(b.name, 200), category_id: Number(b.category_id), summary: str(b.summary, 400), description: str(b.description, 5000),
  options: pairs(b.options, 20), specs: pairs(b.specs, 30),
  brand: str(b.brand, 80), sku: str(b.sku, 80), unit: str(b.unit, 20) || "pcs", moq: Math.max(1, Number(b.moq) || 1), list_price: price(b.list_price),
  featured: b.featured ? 1 : 0, active: b.active === false ? 0 : 1, sort: Number(b.sort) || 0,
});
const PRODUCT_COLS = ["name", "category_id", "summary", "description", "options", "specs", "brand", "sku", "unit", "moq", "list_price", "featured", "active", "sort"];
function insertProduct(slug, f, image = null) {
  const r = run(`INSERT INTO products(slug, ${PRODUCT_COLS.join(", ")}, image) VALUES(?${",?".repeat(PRODUCT_COLS.length)},?)`, slug, ...PRODUCT_COLS.map((k) => f[k]), image);
  return Number(r.lastInsertRowid);
}
A.post("/products", (req, res) => {
  const f = productFields(req.body || {});
  if (!f.name) return bad(res, "Enter a product name.");
  if (!one("SELECT id FROM categories WHERE id = ?", f.category_id)) return bad(res, "Choose a category.");
  const id = insertProduct(uniqueSlug("products", str(req.body.slug, 80) || f.name), f);
  log(res, "Added product", "product", id, f.name);
  res.json(parseProduct(one("SELECT * FROM products WHERE id = ?", id)));
});
A.put("/products/:id", (req, res) => {
  const id = Number(req.params.id);
  const old = one("SELECT slug FROM products WHERE id = ?", id);
  if (!old) return bad(res, "Product not found.", 404);
  const f = productFields(req.body || {});
  if (!f.name) return bad(res, "Enter a product name.");
  if (!one("SELECT id FROM categories WHERE id = ?", f.category_id)) return bad(res, "Choose a category.");
  const slug = req.body.slug ? uniqueSlug("products", str(req.body.slug, 80), id) : old.slug;
  run(`UPDATE products SET slug = ?, ${PRODUCT_COLS.map((k) => `${k} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ?`, slug, ...PRODUCT_COLS.map((k) => f[k]), id);
  log(res, "Edited product", "product", id, f.name);
  res.json(parseProduct(one("SELECT * FROM products WHERE id = ?", id)));
});
A.patch("/products/:id", (req, res) => { // quick toggles and price from the list
  const id = Number(req.params.id); const b = req.body || {};
  const p = one("SELECT name FROM products WHERE id = ?", id);
  if (!p) return bad(res, "Product not found.", 404);
  if ("active" in b) run("UPDATE products SET active = ? WHERE id = ?", b.active ? 1 : 0, id);
  if ("featured" in b) run("UPDATE products SET featured = ? WHERE id = ?", b.featured ? 1 : 0, id);
  if ("list_price" in b) run("UPDATE products SET list_price = ? WHERE id = ?", price(b.list_price), id);
  log(res, "Changed product", "product", id, `${p.name}: ${Object.entries(b).map(([k, v]) => `${k} = ${v}`).join(", ")}`);
  res.json({ ok: true });
});
A.delete("/products/:id", adminOnly, (req, res) => {
  const p = one("SELECT name, image FROM products WHERE id = ?", Number(req.params.id));
  if (!p) return bad(res, "Product not found.", 404);
  run("DELETE FROM products WHERE id = ?", Number(req.params.id));
  removeUpload(p.image);
  log(res, "Deleted product", "product", req.params.id, p.name);
  res.json({ ok: true });
});
A.post("/products/:id/duplicate", (req, res) => {
  const p = one("SELECT * FROM products WHERE id = ?", Number(req.params.id));
  if (!p) return bad(res, "Product not found.", 404);
  let image = p.image;
  if (image?.startsWith("upload:")) { // copy the files so deleting one product never removes the other's photo
    const base = randomBytes(10).toString("hex"), old = image.slice(7);
    try {
      if (old.includes(".")) { const ext = path.extname(old); copyFileSync(path.join(UPLOAD_DIR, old), path.join(UPLOAD_DIR, base + ext)); image = `upload:${base}${ext}`; }
      else { for (const [, s] of PRODUCT_SIZES) copyFileSync(path.join(UPLOAD_DIR, `${old}${s}.webp`), path.join(UPLOAD_DIR, `${base}${s}.webp`)); image = `upload:${base}`; }
    } catch { image = null; }
  }
  const id = insertProduct(uniqueSlug("products", `${p.slug}-copy`), { ...p, name: `${p.name} (copy)`, active: 0, featured: 0 }, image);
  log(res, "Duplicated product", "product", id, `${p.name} → copy (hidden)`);
  res.json({ id });
});
A.post("/products/bulk", (req, res) => {
  const b = req.body || {};
  const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Number.isInteger).slice(0, 2000);
  if (!ids.length) return bad(res, "Select at least one product.");
  const ph = ids.map(() => "?").join(",");
  const sets = { show: "active = 1", hide: "active = 0", feature: "featured = 1", unfeature: "featured = 0" };
  if (sets[b.action]) run(`UPDATE products SET ${sets[b.action]}, updated_at = datetime('now') WHERE id IN (${ph})`, ...ids);
  else if (b.action === "move") {
    if (!one("SELECT id FROM categories WHERE id = ?", Number(b.category_id))) return bad(res, "Choose a category.");
    run(`UPDATE products SET category_id = ?, updated_at = datetime('now') WHERE id IN (${ph})`, Number(b.category_id), ...ids);
  } else if (b.action === "price") {
    const pct = Number(b.percent);
    if (!pct || pct < -90 || pct > 500) return bad(res, "Enter a percentage between -90 and 500.");
    run(`UPDATE products SET list_price = ROUND(list_price * (1 + ? / 100.0), 2), updated_at = datetime('now') WHERE list_price IS NOT NULL AND id IN (${ph})`, pct, ...ids);
  } else if (b.action === "delete") {
    if (req.user.role !== "admin") return bad(res, "Only a full admin can delete products.", 403);
    const imgs = many(`SELECT image FROM products WHERE id IN (${ph})`, ...ids).map((r) => r.image);
    run(`DELETE FROM products WHERE id IN (${ph})`, ...ids);
    imgs.forEach(removeUpload);
  } else return bad(res, "Unknown action.");
  log(res, `Bulk: ${b.action}`, "product", "", `${ids.length} products${b.action === "price" ? `, ${b.percent}%` : ""}`);
  res.json({ ok: true, count: ids.length });
});

// Products CSV: export, edit in Excel / Google Sheets, import again. Matched by "slug" (the web address).
// Options and specifications are written as "Label: value | Label: value".
const CSV_HEAD = ["slug", "name", "category", "summary", "description", "brand", "sku", "unit", "moq", "list_price", "featured", "active", "sort", "options", "specs"];
const pairText = (j) => (Array.isArray(j) ? j : []).map(([k, v]) => `${k}: ${v}`).join(" | ");
const textPairs = (s) => String(s || "").split("|").map((x) => { const i = x.indexOf(":"); return i > 0 ? [x.slice(0, i).trim(), x.slice(i + 1).trim()] : null; }).filter((p) => p && p[0] && p[1]);
A.get("/products.csv", (_req, res) => {
  const rows = many("SELECT p.*, c.slug cat FROM products p JOIN categories c ON c.id = p.category_id ORDER BY c.sort, c.id, p.sort, p.id").map(parseProduct);
  res.type("text/csv").attachment(`kuberkosh-products-${isoDate(new Date())}.csv`).send(csv(CSV_HEAD, rows.map((p) =>
    [p.slug, p.name, p.cat, p.summary, p.description, p.brand, p.sku, p.unit, p.moq, p.list_price ?? "", p.featured ? 1 : 0, p.active ? 1 : 0, p.sort, pairText(p.options), pairText(p.specs)])));
});
A.post("/products/import", adminOnly, (req, res) => {
  const rows = parseCsv(String(req.body?.csv || "").slice(0, 5e6));
  if (rows.length < 2) return bad(res, "The file has no product rows. Export the products first to see the expected columns.");
  const head = rows[0].map((h) => h.trim().toLowerCase());
  if (!head.includes("slug") && !head.includes("name")) return bad(res, "The first row must contain column names, including slug or name.");
  const cats = new Map(); for (const c of many("SELECT id, slug, name FROM categories")) { cats.set(c.slug.toLowerCase(), c.id); cats.set(c.name.toLowerCase(), c.id); }
  const has = (k) => head.includes(k);
  const yes = (v) => /^(1|yes|y|true)$/i.test(String(v).trim());
  const result = { created: 0, updated: 0, errors: [] };
  const work = () => rows.slice(1).forEach((cells, n) => {
    const line = n + 2;
    const r = Object.fromEntries(head.map((h, i) => [h, (cells[i] ?? "").trim()]));
    const existing = r.slug ? one("SELECT * FROM products WHERE slug = ?", slugify(r.slug)) : null;
    let category_id = existing?.category_id;
    if (has("category") && r.category) { category_id = cats.get(r.category.toLowerCase()); if (!category_id) return result.errors.push({ line, error: `Unknown category "${r.category}"` }); }
    if (has("list_price") && r.list_price && isNaN(Number(r.list_price.replace(/[,₹\s]/g, "")))) return result.errors.push({ line, error: `Price "${r.list_price}" is not a number` });
    const base = existing ? parseProduct(existing) : { summary: "", description: "", options: [], specs: [], brand: "", sku: "", unit: "pcs", moq: 1, list_price: null, featured: false, active: true, sort: 0 };
    const merged = { ...base, category_id };
    for (const k of ["name", "summary", "description", "brand", "sku", "unit"]) if (has(k)) merged[k] = r[k];
    if (has("moq")) merged.moq = r.moq; if (has("sort")) merged.sort = r.sort;
    if (has("list_price")) merged.list_price = r.list_price.replace(/[,₹\s]/g, "");
    if (has("featured")) merged.featured = yes(r.featured);
    if (has("active")) merged.active = r.active === "" ? true : yes(r.active);
    if (has("options")) merged.options = textPairs(r.options);
    if (has("specs")) merged.specs = textPairs(r.specs);
    const f = productFields(merged);
    if (!f.name) return result.errors.push({ line, error: "Name is empty" });
    if (!f.category_id) return result.errors.push({ line, error: "Category is missing" });
    if (existing) {
      run(`UPDATE products SET ${PRODUCT_COLS.map((k) => `${k} = ?`).join(", ")}, updated_at = datetime('now') WHERE id = ?`, ...PRODUCT_COLS.map((k) => f[k]), existing.id);
      result.updated++;
    } else { insertProduct(uniqueSlug("products", r.slug || f.name), f); result.created++; }
  });
  // All or nothing: a check run (dryRun) or a file with any mistake is rolled back, so nothing changes.
  db.exec("BEGIN");
  try { work(); } catch (e) { db.exec("ROLLBACK"); throw e; }
  const keep = !req.body?.dryRun && !result.errors.length;
  db.exec(keep ? "COMMIT" : "ROLLBACK");
  if (!keep) { res.locals.audit = false; return res.json({ ...result, saved: false }); }
  log(res, "Imported products", "product", "", `${result.created} added, ${result.updated} updated`);
  res.json({ ...result, saved: true });
});

// Image upload: raw image body, checked by its first bytes. Re-encoded into 1600 / 800 / 400 px WebP.
A.post("/products/:id/image", express.raw({ type: "image/*", limit: "20mb" }), async (req, res) => {
  const id = Number(req.params.id);
  const p = one("SELECT name, image FROM products WHERE id = ?", id);
  if (!p) return bad(res, "Product not found.", 404);
  if (!Buffer.isBuffer(req.body) || !sniff(req.body)) return bad(res, "Upload a JPG, PNG or WebP image (up to 20 MB).");
  const base = randomBytes(10).toString("hex");
  let info;
  try { info = await writeProductSet(req.body, UPLOAD_DIR, base, { fit: req.query.fit === "cover" ? "cover" : "contain" }); }
  catch { return bad(res, "That image could not be read. Try saving it again as JPG or PNG."); }
  run("UPDATE products SET image = ?, updated_at = datetime('now') WHERE id = ?", `upload:${base}`, id);
  removeUpload(p.image);
  log(res, "Changed product photo", "product", id, p.name);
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
  log(res, "Added category", "category", r.lastInsertRowid, f.name);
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
  log(res, "Edited category", "category", id, f.name);
  res.json(parseCategory(one("SELECT * FROM categories WHERE id = ?", id)));
});
A.delete("/categories/:id", adminOnly, (req, res) => {
  const id = Number(req.params.id);
  if (one("SELECT COUNT(*) n FROM products WHERE category_id = ?", id).n) return bad(res, "Move or delete the products in this category first.");
  const c = one("SELECT name FROM categories WHERE id = ?", id);
  run("DELETE FROM categories WHERE id = ?", id);
  log(res, "Deleted category", "category", id, c?.name);
  res.json({ ok: true });
});
A.post("/groups", (req, res) => {
  const name = str(req.body?.name, 60); if (!name) return bad(res, "Enter a group name.");
  const slug = slugify(str(req.body?.slug, 60) || name);
  if (one("SELECT slug FROM groups WHERE slug = ?", slug)) return bad(res, "A group with this address already exists.");
  if (["products", "brands", "about", "contact", "quote-list", "track", "index"].includes(slug)) return bad(res, "That name is reserved. Choose another.");
  run("INSERT INTO groups(slug, name, sort) VALUES(?,?,?)", slug, name, Number(req.body?.sort) || 0);
  log(res, "Added menu group", "group", slug, name);
  res.json({ ok: true });
});
A.put("/groups/:slug", (req, res) => {
  const name = str(req.body?.name, 60); if (!name) return bad(res, "Enter a group name.");
  run("UPDATE groups SET name = ?, sort = ? WHERE slug = ?", name, Number(req.body?.sort) || 0, req.params.slug);
  log(res, "Edited menu group", "group", req.params.slug, name);
  res.json({ ok: true });
});
A.delete("/groups/:slug", adminOnly, (req, res) => {
  if (one("SELECT COUNT(*) n FROM categories WHERE group_slug = ?", req.params.slug).n) return bad(res, "Move or delete the categories in this group first.");
  run("DELETE FROM groups WHERE slug = ?", req.params.slug);
  log(res, "Deleted menu group", "group", req.params.slug);
  res.json({ ok: true });
});

// ------------------------------------------------------------ quotes and orders
function quoteFilter(req) {
  const where = [], args = [];
  const s = str(req.query.status, 20);
  if (s === "orders") where.push("q.status = 'accepted'");
  else if (QUOTE_STATUSES.includes(s)) { where.push("q.status = ?"); args.push(s); }
  else if (ORDER_STATUSES.includes(s)) { where.push("q.order_status = ?"); args.push(s); }
  const term = str(req.query.q, 100);
  if (term) { where.push("(q.ref LIKE ? OR q.name LIKE ? OR q.company LIKE ? OR q.email LIKE ? OR q.phone LIKE ? OR q.po_number LIKE ? OR q.invoice_no LIKE ? OR EXISTS (SELECT 1 FROM quote_items i WHERE i.quote_id = q.id AND i.product_name LIKE ?))"); args.push(...Array(8).fill(`%${term}%`)); }
  if (DATE.test(req.query.from || "")) { where.push("date(q.created_at) >= ?"); args.push(req.query.from); }
  if (DATE.test(req.query.to || "")) { where.push("date(q.created_at) <= ?"); args.push(req.query.to); }
  const a = str(req.query.assigned, 10);
  if (a === "none") where.push("q.assigned_to IS NULL");
  else if (Number(a)) { where.push("q.assigned_to = ?"); args.push(Number(a)); }
  const src = str(req.query.source, 20);
  if (src) { where.push("q.source = ?"); args.push(src); }
  return { W: where.length ? "WHERE " + where.join(" AND ") : "", args };
}
A.get("/quotes", (req, res) => {
  const { W, args } = quoteFilter(req);
  const per = Math.min(200, Math.max(10, Number(req.query.per) || 50)), page = Math.max(1, Number(req.query.page) || 1);
  const total = one(`SELECT COUNT(*) n FROM quotes q ${W}`, ...args).n;
  const rows = many(`SELECT q.*, u.name assigned_name FROM quotes q LEFT JOIN users u ON u.id = q.assigned_to ${W} ORDER BY q.id DESC LIMIT ? OFFSET ?`, ...args, per, (page - 1) * per);
  res.json({ rows: rows.map(quoteSummary), total, page, pages: Math.max(1, Math.ceil(total / per)) });
});
A.get("/quotes.csv", (req, res) => {
  const { W, args } = quoteFilter(req);
  const rows = many(`SELECT q.*, u.name assigned_name FROM quotes q LEFT JOIN users u ON u.id = q.assigned_to ${W} ORDER BY q.id DESC`, ...args);
  const head = ["Reference", "Date", "Status", "Order status", "Name", "Company", "Email", "Phone", "Location", "GSTIN", "Source", "Items", "Total (INR)", "Paid (INR)", "Balance (INR)", "PO", "Invoice", "Handled by"];
  res.type("text/csv").attachment(`kuberkosh-quotes-${isoDate(new Date())}.csv`).send(csv(head, rows.map((q) => {
    const items = many("SELECT * FROM quote_items WHERE quote_id = ?", q.id); const t = quoteTotals(q, items);
    const p = q.status === "accepted" ? paymentInfo(t.total, paidFor(q.id)) : null;
    return [q.ref, q.created_at, STATUS_LABEL[q.status], STATUS_LABEL[q.order_status] || "", q.name, q.company, q.email, q.phone, q.location, q.gstin, q.source,
      items.map((i) => `${i.product_name} x ${i.qty}`).join("; "), q.quoted_at ? t.total.toFixed(2) : "", p ? p.paid.toFixed(2) : "", p ? p.balance.toFixed(2) : "", q.po_number, q.invoice_no, q.assigned_name || ""];
  })));
});
A.get("/quotes/:id", (req, res) => {
  const q = loadQuote("id = ?", Number(req.params.id));
  if (!q) return bad(res, "Quote not found.", 404);
  q.customer = q.user_id ? one("SELECT id, name, email, company FROM users WHERE id = ?", q.user_id) : null;
  q.link = quoteUrl(q, true);
  q.team = many("SELECT id, name FROM users WHERE role IN ('admin', 'staff') AND active = 1 ORDER BY name");
  q.related = many("SELECT id, ref, status, order_status, created_at FROM quotes WHERE email = ? COLLATE NOCASE AND id != ? ORDER BY id DESC LIMIT 10", q.email, q.id);
  res.json(q);
});
function newQuote(f, items, actor, note = "Quote request received") {
  const s = getSettings();
  const user = one("SELECT id FROM users WHERE email = ? AND role = 'customer'", f.email);
  return tx(() => {
    const r = run(`INSERT INTO quotes(access_key, user_id, name, company, email, phone, gstin, location, message, source, gst_rate, terms, freight, discount, customer_note, status, assigned_to) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      randomKey(), user?.id ?? null, f.name, f.company || "", f.email, f.phone || "", f.gstin || "", f.location || "", f.message || "", f.source || "phone",
      f.gst_rate ?? (Number(s.gstRate) || 0), f.terms ?? (s.quoteTerms || ""), f.freight || 0, f.discount || 0, f.customer_note || "", f.status || "new", f.assigned_to ?? null);
    const id = Number(r.lastInsertRowid);
    run("UPDATE quotes SET ref = ? WHERE id = ?", quoteRef(id), id);
    const ins = db.prepare("INSERT INTO quote_items(quote_id, product_id, product_slug, product_name, variant, qty, unit, notes, unit_price, lead_time, sort) VALUES(?,?,?,?,?,?,?,?,?,?,?)");
    items.forEach((it, i) => ins.run(id, it.product_id ?? null, it.product_slug ?? null, it.product_name, it.variant || "", it.qty || 1, it.unit || "pcs", it.notes || "", it.unit_price ?? null, it.lead_time || "", i));
    addEvent(id, "new", note, actor);
    return id;
  });
}
// Manual entry for requests that arrive by phone, WhatsApp, email or a visit
A.post("/quotes", (req, res) => {
  const b = req.body || {};
  const f = { name: str(b.name, 120), company: str(b.company, 160), email: str(b.email, 160).toLowerCase(), phone: str(b.phone, 40), location: str(b.location, 160), message: str(b.message, 5000), source: str(b.source, 30) || "phone", assigned_to: req.user.id };
  if (!f.name || !emailOk(f.email) || !f.phone) return bad(res, "Enter the customer's name, a valid email and a phone number.");
  const id = newQuote(f, [], req.user.name);
  log(res, "Recorded enquiry", "quote", id, `${f.company || f.name} via ${f.source}`);
  res.json({ id });
});
A.post("/quotes/:id/duplicate", (req, res) => {
  const q = loadQuote("id = ?", Number(req.params.id));
  if (!q) return bad(res, "Quote not found.", 404);
  const id = newQuote({ ...q, source: q.source, status: "reviewing", assigned_to: req.user.id }, q.items, req.user.name, `Copied from ${q.ref}`);
  log(res, "Copied quote", "quote", id, `from ${q.ref}`);
  res.json({ id });
});
A.put("/quotes/:id", (req, res) => {
  const id = Number(req.params.id);
  const q = one("SELECT * FROM quotes WHERE id = ?", id);
  if (!q) return bad(res, "Quote not found.", 404);
  const b = req.body || {};
  if (b.email != null && !emailOk(str(b.email, 160))) return bad(res, "Enter a valid email address.");
  let assigned = q.assigned_to;
  if ("assigned_to" in b) {
    assigned = b.assigned_to ? Number(b.assigned_to) : null;
    if (assigned && !one("SELECT id FROM users WHERE id = ? AND role IN ('admin', 'staff')", assigned)) return bad(res, "Choose a team member.");
  }
  const items = Array.isArray(b.items) && q.status !== "accepted" ? b.items.slice(0, 300) : null;
  tx(() => {
    run(`UPDATE quotes SET name=?, company=?, email=?, phone=?, gstin=?, location=?, gst_rate=?, freight=?, discount=?, valid_until=?, terms=?, customer_note=?, admin_note=?, tracking=?, po_number=?, assigned_to=?, updated_at=datetime('now') WHERE id=?`,
      str(b.name ?? q.name, 120), str(b.company ?? q.company, 160), str(b.email ?? q.email, 160).toLowerCase(), str(b.phone ?? q.phone, 40), str(b.gstin ?? q.gstin, 20).toUpperCase(), str(b.location ?? q.location, 160),
      Math.max(0, Number(b.gst_rate ?? q.gst_rate) || 0), Math.max(0, Number(b.freight ?? q.freight) || 0), Math.max(0, Number(b.discount ?? q.discount) || 0),
      DATE.test(b.valid_until || "") ? b.valid_until : b.valid_until === "" ? null : q.valid_until, str(b.terms ?? q.terms, 4000), str(b.customer_note ?? q.customer_note, 4000),
      str(b.admin_note ?? q.admin_note, 4000), str(b.tracking ?? q.tracking, 1000), str(b.po_number ?? q.po_number, 80), assigned, id);
    if (items) {
      run("DELETE FROM quote_items WHERE quote_id = ?", id);
      const ins = db.prepare("INSERT INTO quote_items(quote_id, product_id, product_slug, product_name, variant, qty, unit, notes, unit_price, lead_time, sort) VALUES(?,?,?,?,?,?,?,?,?,?,?)");
      items.forEach((it, i) => {
        const name = str(it.product_name, 200); if (!name) return;
        const p = it.product_slug ? one("SELECT id, slug FROM products WHERE slug = ?", str(it.product_slug, 100)) : null;
        ins.run(id, p?.id ?? null, p?.slug ?? null, name, str(it.variant, 300), Math.max(0.001, Number(it.qty) || 1), str(it.unit, 20) || "pcs", str(it.notes, 1000), price(it.unit_price), str(it.lead_time, 80), i);
      });
    }
    if (q.status === "new") { run("UPDATE quotes SET status = 'reviewing' WHERE id = ?", id); addEvent(id, "reviewing", "Our team is preparing your quotation", req.user.name); }
  });
  log(res, "Edited quote", "quote", id, q.ref);
  res.json(loadQuote("id = ?", id));
});
A.post("/quotes/:id/send", (req, res) => {
  const id = Number(req.params.id);
  const q = loadQuote("id = ?", id);
  if (!q) return bad(res, "Quote not found.", 404);
  if (!q.items.length) return bad(res, "Add at least one line before sending.");
  if (!q.totals.priced) return bad(res, "Enter a unit price for every line before sending the quotation.");
  if (q.status === "accepted") return bad(res, "This quote has already been accepted.");
  const s = getSettings();
  const valid = q.valid_until && new Date(q.valid_until) > new Date() ? q.valid_until : isoDate(new Date(Date.now() + (Number(s.quoteValidityDays) || 15) * 864e5));
  run("UPDATE quotes SET status = 'quoted', quoted_at = datetime('now'), valid_until = ?, updated_at = datetime('now') WHERE id = ?", valid, id);
  addEvent(id, "quoted", q.quoted_at ? "Revised quotation sent" : "Quotation sent", req.user.name);
  const fresh = loadQuote("id = ?", id);
  sendMail({ to: q.email, replyTo: s.email, subject: `Your quotation ${q.ref} from ${s.name}`,
    text: `Dear ${q.name},\n\nYour quotation ${q.ref} is ready. Total: ${money(fresh.totals.total)} (incl. GST), valid until ${valid}.\n\nView, download or accept it here:\n${absUrl(quoteUrl(fresh, true))}\n\n${q.customer_note ? q.customer_note + "\n\n" : ""}${s.name}\n${s.phone} · ${s.email}` });
  log(res, q.quoted_at ? "Resent quotation" : "Sent quotation", "quote", id, `${q.ref}, ${money(fresh.totals.total)}`);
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
    if (q.status !== "accepted" && b.status !== "accepted") return bad(res, "Only accepted quotes have an order status.");
    run("UPDATE quotes SET order_status = ?, tracking = COALESCE(?, tracking), updated_at = datetime('now') WHERE id = ?", b.order_status, b.tracking != null ? str(b.tracking, 1000) : null, id);
    addEvent(id, b.order_status, note || STATUS_LABEL[b.order_status], req.user.name);
  }
  if (!b.status && !b.order_status && note) addEvent(id, "note", note, req.user.name, b.public ? 1 : 0);
  if (b.notify && (b.status || b.order_status)) {
    const label = STATUS_LABEL[b.order_status || b.status];
    sendMail({ to: q.email, subject: `Update on ${q.ref}: ${label}`, text: `Dear ${q.name},\n\nStatus of ${q.ref}: ${label}.${note ? `\n\n${note}` : ""}${b.tracking ? `\n\nDispatch details: ${b.tracking}` : ""}\n\n${absUrl(quoteUrl(q, true))}\n\n${getSettings().name}` });
  }
  const what = b.order_status ? `Order ${STATUS_LABEL[b.order_status]}` : b.status ? `Status: ${STATUS_LABEL[b.status]}` : "Added note";
  log(res, what, "quote", id, q.ref);
  res.json(loadQuote("id = ?", id));
});
A.delete("/quotes/:id", adminOnly, (req, res) => {
  const q = one("SELECT ref FROM quotes WHERE id = ?", Number(req.params.id));
  run("DELETE FROM quotes WHERE id = ?", Number(req.params.id));
  log(res, "Deleted quote", "quote", req.params.id, q?.ref);
  res.json({ ok: true });
});

// Payments against accepted orders
A.post("/quotes/:id/payments", (req, res) => {
  const id = Number(req.params.id);
  const q = one("SELECT ref, status FROM quotes WHERE id = ?", id);
  if (!q) return bad(res, "Quote not found.", 404);
  if (q.status !== "accepted") return bad(res, "Payments can be recorded once the quotation is accepted.");
  const b = req.body || {};
  const amount = Math.round(Number(b.amount) * 100) / 100;
  if (!(amount > 0)) return bad(res, "Enter the amount received.");
  const paidOn = DATE.test(b.paid_on || "") ? b.paid_on : isoDate(new Date());
  run("INSERT INTO payments(quote_id, amount, method, reference, paid_on, note, created_by) VALUES(?,?,?,?,?,?,?)", id, amount, str(b.method, 40), str(b.reference, 120), paidOn, str(b.note, 500), req.user.name);
  addEvent(id, "payment", `Payment of ${money(amount)} received`, req.user.name, 1);
  log(res, "Recorded payment", "quote", id, `${q.ref}: ${money(amount)}${b.method ? ` by ${str(b.method, 40)}` : ""}`);
  res.json(loadQuote("id = ?", id));
});
A.delete("/payments/:id", adminOnly, (req, res) => {
  const p = one("SELECT p.*, q.ref FROM payments p JOIN quotes q ON q.id = p.quote_id WHERE p.id = ?", Number(req.params.id));
  if (!p) return bad(res, "Payment not found.", 404);
  run("DELETE FROM payments WHERE id = ?", p.id);
  addEvent(p.quote_id, "note", `Payment of ${money(p.amount)} removed`, req.user.name, 0);
  log(res, "Removed payment", "quote", p.quote_id, `${p.ref}: ${money(p.amount)}`);
  res.json(loadQuote("id = ?", p.quote_id));
});
// Proforma invoice: gives an accepted order the next invoice number; printed from /quote/<ref>/print?doc=proforma
A.post("/quotes/:id/invoice", (req, res) => {
  const id = Number(req.params.id);
  const q = loadQuote("id = ?", id);
  if (!q) return bad(res, "Quote not found.", 404);
  if (q.status !== "accepted") return bad(res, "A proforma invoice can be issued once the quotation is accepted.");
  if (!q.invoice_no) {
    const s = getSettings();
    let n = Math.max(1, Number(s.nextInvoiceNo) || 1), no;
    do { no = `${s.invoicePrefix || ""}${String(n).padStart(4, "0")}`; n++; } while (one("SELECT id FROM quotes WHERE invoice_no = ?", no));
    run("UPDATE quotes SET invoice_no = ?, invoice_date = date('now'), updated_at = datetime('now') WHERE id = ?", no, id);
    saveSettings({ nextInvoiceNo: n });
    addEvent(id, "invoice", `Proforma invoice ${no} issued`, req.user.name, 1);
    q.invoice_no = no;
  }
  if (req.body?.notify) {
    const s = getSettings();
    sendMail({ to: q.email, replyTo: s.email, subject: `Proforma invoice ${q.invoice_no} for ${q.ref}`,
      text: `Dear ${q.name},\n\nPlease find your proforma invoice ${q.invoice_no} for order ${q.ref} (total ${money(q.totals.total)}) here:\n${absUrl(`/quote/${q.ref}/print?doc=proforma&k=${q.access_key}`)}\n\n${s.bankDetails ? `Bank details:\n${s.bankDetails}\n\n` : ""}${s.name}\n${s.phone} · ${s.email}` });
  }
  log(res, "Issued proforma invoice", "quote", id, `${q.ref}: ${q.invoice_no}`);
  res.json(loadQuote("id = ?", id));
});

// ------------------------------------------------------------ customers and team
const publicUser = "u.id, u.email, u.name, u.company, u.phone, u.gstin, u.address, u.notes, u.role, u.active, u.created_at, u.last_login";
A.get("/users", (req, res) => {
  const team = req.query.role === "admin" || req.query.role === "team";
  res.json(many(`SELECT ${publicUser},
    (SELECT COUNT(*) FROM quotes q WHERE q.user_id = u.id) quotes, (SELECT COUNT(*) FROM quotes q WHERE q.user_id = u.id AND q.status = 'accepted') orders
    FROM users u WHERE ${team ? "u.role IN ('admin', 'staff')" : "u.role = 'customer'"} ORDER BY u.id DESC`));
});
A.get("/users.csv", (_req, res) => {
  const rows = many(`SELECT ${publicUser}, (SELECT COUNT(*) FROM quotes q WHERE q.user_id = u.id) quotes FROM users u WHERE u.role = 'customer' ORDER BY u.id`);
  res.type("text/csv").attachment(`kuberkosh-customers-${isoDate(new Date())}.csv`).send(csv(["Name", "Company", "Email", "Phone", "GSTIN", "Address", "Quotes", "Joined", "Last sign-in", "Active", "Notes"],
    rows.map((u) => [u.name, u.company, u.email, u.phone, u.gstin, u.address, u.quotes, u.created_at, u.last_login || "", u.active ? "Yes" : "No", u.notes])));
});
A.get("/users/:id", (req, res) => {
  const u = one(`SELECT ${publicUser} FROM users u WHERE u.id = ?`, Number(req.params.id));
  if (!u) return bad(res, "Customer not found.", 404);
  if (u.role !== "customer" && req.user.role !== "admin") return bad(res, "Only a full admin can open team accounts.", 403);
  const quotes = many("SELECT * FROM quotes WHERE user_id = ? OR (user_id IS NULL AND email = ? COLLATE NOCASE) ORDER BY id DESC", u.id, u.email).map(quoteSummary);
  const orders = quotes.filter((q) => q.status === "accepted" && q.order_status !== "cancelled");
  res.json({ ...u, quotes, summary: { quotes: quotes.length, orders: orders.length, value: orders.reduce((s, q) => s + q.total, 0), paid: orders.reduce((s, q) => s + q.paid, 0), balance: orders.reduce((s, q) => s + Math.max(0, q.balance), 0) } });
});
const profile = (b) => ({ name: str(b.name, 120), company: str(b.company, 160), email: str(b.email, 160).toLowerCase(), phone: str(b.phone, 40), gstin: str(b.gstin, 20).toUpperCase(), address: str(b.address, 500), notes: str(b.notes, 4000) });
// Create a customer account (e.g. for a phone customer). Their earlier guest quotes with the same email are linked to it.
A.post("/customers", (req, res) => {
  const f = profile(req.body || {});
  if (!f.name || !emailOk(f.email)) return bad(res, "Enter a name and a valid email.");
  if (one("SELECT id FROM users WHERE email = ?", f.email)) return bad(res, "An account with this email already exists.");
  const pw = str(req.body.password, 200) || randomPassword();
  const pwErr = passwordProblem(pw); if (pwErr) return bad(res, pwErr);
  const r = run("INSERT INTO users(email, name, company, phone, gstin, address, notes, password_hash, role) VALUES(?,?,?,?,?,?,?,?, 'customer')", f.email, f.name, f.company, f.phone, f.gstin, f.address, f.notes, hashPassword(pw));
  const id = Number(r.lastInsertRowid);
  const linked = run("UPDATE quotes SET user_id = ? WHERE user_id IS NULL AND email = ? COLLATE NOCASE", id, f.email).changes;
  log(res, "Added customer", "user", id, `${f.name} <${f.email}>${linked ? `, linked ${linked} earlier quotes` : ""}`);
  res.json({ id, password: req.body.password ? undefined : pw, linked });
});
A.put("/users/:id", (req, res) => {
  const id = Number(req.params.id);
  const u = one("SELECT * FROM users WHERE id = ?", id);
  if (!u) return bad(res, "Account not found.", 404);
  if (u.role !== "customer" && req.user.role !== "admin" && id !== req.user.id) return bad(res, "Only a full admin can edit team accounts.", 403);
  const f = profile({ ...u, ...req.body });
  if (!f.name || !emailOk(f.email)) return bad(res, "Enter a name and a valid email.");
  if (one("SELECT id FROM users WHERE email = ? AND id != ?", f.email, id)) return bad(res, "Another account already uses this email.");
  run("UPDATE users SET name = ?, company = ?, email = ?, phone = ?, gstin = ?, address = ?, notes = ? WHERE id = ?", f.name, f.company, f.email, f.phone, f.gstin, f.address, f.notes, id);
  log(res, "Edited account", "user", id, `${f.name} <${f.email}>`);
  res.json({ ok: true });
});
// Set a new password (typed, or generated and shown once). Signs the account out everywhere.
A.post("/users/:id/password", (req, res) => {
  const id = Number(req.params.id);
  const u = one("SELECT id, name, email, role FROM users WHERE id = ?", id);
  if (!u) return bad(res, "Account not found.", 404);
  if (u.role !== "customer" && req.user.role !== "admin") return bad(res, "Only a full admin can reset team passwords.", 403);
  const pw = str(req.body?.password, 200) || randomPassword();
  const pwErr = passwordProblem(pw); if (pwErr) return bad(res, pwErr);
  run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(pw), id);
  run("DELETE FROM sessions WHERE user_id = ?", id);
  log(res, "Reset password", "user", id, `${u.name} <${u.email}>`);
  res.json({ ok: true, password: req.body?.password ? undefined : pw });
});
A.post("/users", adminOnly, (req, res) => { // add a team member (admin or staff)
  const b = req.body || {};
  const email = str(b.email, 160).toLowerCase(), name = str(b.name, 120), role = b.role === "staff" ? "staff" : "admin";
  if (!name || !emailOk(email)) return bad(res, "Enter a name and a valid email.");
  const pwErr = passwordProblem(b.password); if (pwErr) return bad(res, pwErr);
  const existing = one("SELECT id FROM users WHERE email = ?", email);
  if (existing) run("UPDATE users SET role = ?, password_hash = ?, active = 1 WHERE id = ?", role, hashPassword(b.password), existing.id);
  else run("INSERT INTO users(email, name, password_hash, role) VALUES(?,?,?,?)", email, name, hashPassword(b.password), role);
  log(res, `Added ${role}`, "user", existing?.id || "", `${name} <${email}>`);
  res.json({ ok: true });
});
A.patch("/users/:id", (req, res) => {
  const id = Number(req.params.id); const b = req.body || {};
  const u = one("SELECT id, name, email, role FROM users WHERE id = ?", id);
  if (!u) return bad(res, "Account not found.", 404);
  if ((u.role !== "customer" || "role" in b) && req.user.role !== "admin") return bad(res, "Only a full admin can change team accounts.", 403);
  if (id === req.user.id && (b.active === false || (b.role && b.role !== req.user.role))) return bad(res, "You cannot disable your own account or change your own role.");
  const otherAdmins = one("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND active = 1 AND id != ?", id).n;
  if (u.role === "admin" && (b.active === false || (b.role && b.role !== "admin")) && !otherAdmins) return bad(res, "Keep at least one active admin.");
  if ("active" in b) { run("UPDATE users SET active = ? WHERE id = ?", b.active ? 1 : 0, id); if (!b.active) run("DELETE FROM sessions WHERE user_id = ?", id); }
  if (["customer", "staff", "admin"].includes(b.role)) { run("UPDATE users SET role = ? WHERE id = ?", b.role, id); run("DELETE FROM sessions WHERE user_id = ?", id); }
  log(res, "active" in b ? (b.active ? "Enabled account" : "Disabled account") : `Changed role to ${b.role}`, "user", id, `${u.name} <${u.email}>`);
  res.json({ ok: true });
});
// Sign out this admin's other devices
A.post("/me/signout-others", (req, res) => {
  const n = run("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", req.user.id, req.sessionHash || "").changes;
  log(res, "Signed out other devices", "user", req.user.id, `${n} sessions`);
  res.json({ ok: true, count: n });
});

// ------------------------------------------------------------ messages
A.get("/messages", (req, res) => {
  const f = str(req.query.filter, 10);
  res.json(many(`SELECT * FROM messages ${f === "unread" ? "WHERE is_read = 0" : ""} ORDER BY id DESC LIMIT 500`));
});
A.patch("/messages/:id", (req, res) => { run("UPDATE messages SET is_read = ? WHERE id = ?", req.body?.is_read ? 1 : 0, Number(req.params.id)); res.locals.audit = false; res.json({ ok: true }); });
A.post("/messages/read-all", (_req, res) => { run("UPDATE messages SET is_read = 1 WHERE is_read = 0"); res.locals.audit = false; res.json({ ok: true }); });
A.delete("/messages/:id", (req, res) => {
  const m = one("SELECT name, subject FROM messages WHERE id = ?", Number(req.params.id));
  run("DELETE FROM messages WHERE id = ?", Number(req.params.id));
  log(res, "Deleted message", "message", req.params.id, m ? `${m.name}: ${m.subject}` : "");
  res.json({ ok: true });
});
A.post("/messages/:id/quote", (req, res) => {
  const m = one("SELECT * FROM messages WHERE id = ?", Number(req.params.id));
  if (!m) return bad(res, "Message not found.", 404);
  const id = newQuote({ name: m.name, email: m.email.toLowerCase(), phone: m.phone, message: `${m.subject ? m.subject + "\n\n" : ""}${m.message}`, source: "contact form", assigned_to: req.user.id }, [], req.user.name);
  run("UPDATE messages SET is_read = 1 WHERE id = ?", m.id);
  log(res, "Made quote from message", "quote", id, m.name);
  res.json({ id });
});

// ------------------------------------------------------------ reports
A.get("/reports", (req, res) => {
  const { from, to } = range(req);
  const created = many("SELECT * FROM quotes WHERE date(created_at) BETWEEN ? AND ?", from, to);
  const orders = many("SELECT * FROM quotes WHERE status = 'accepted' AND order_status != 'cancelled' AND date(accepted_at) BETWEEN ? AND ?", from, to).map(quoteSummary);
  const quoted = created.filter((q) => q.quoted_at);
  const won = created.filter((q) => q.status === "accepted").length;
  const value = orders.reduce((s, q) => s + q.total, 0);
  const payments = one("SELECT COALESCE(SUM(amount), 0) s, COUNT(*) n FROM payments WHERE paid_on BETWEEN ? AND ?", from, to);
  const response = one("SELECT AVG((julianday(quoted_at) - julianday(created_at)) * 24) h FROM quotes WHERE quoted_at IS NOT NULL AND date(created_at) BETWEEN ? AND ?", from, to).h;
  const allOpen = many("SELECT * FROM quotes WHERE status = 'accepted' AND order_status != 'cancelled'").map(quoteSummary);
  // month by month
  const months = []; const d = new Date(from + "T00:00:00Z"); d.setUTCDate(1);
  while (isoDate(d).slice(0, 7) <= to.slice(0, 7) && months.length < 60) { months.push(isoDate(d).slice(0, 7)); d.setUTCMonth(d.getUTCMonth() + 1); }
  const byMonth = (rows, key, val) => { const m = {}; for (const r of rows) { const k = String(r[key] || "").slice(0, 7); m[k] = (m[k] || 0) + val(r); } return m; };
  const reqM = byMonth(created, "created_at", () => 1), valM = byMonth(orders, "accepted_at", (q) => q.total);
  const payM = byMonth(many("SELECT paid_on, amount FROM payments WHERE paid_on BETWEEN ? AND ?", from, to), "paid_on", (p) => p.amount);
  // order lines (before discount, freight and GST)
  const ids = orders.map((q) => q.id);
  const lines = ids.length ? many(`SELECT i.*, c.name cat FROM quote_items i LEFT JOIN products p ON p.id = i.product_id LEFT JOIN categories c ON c.id = p.category_id WHERE i.quote_id IN (${ids.map(() => "?").join(",")})`, ...ids) : [];
  const group = (key) => { const m = new Map(); for (const l of lines) { const k = key(l); const e = m.get(k) || { name: k, qty: 0, value: 0, orders: new Set() }; e.qty += l.qty; e.value += (l.unit_price || 0) * l.qty; e.orders.add(l.quote_id); m.set(k, e); } return [...m.values()].map((e) => ({ ...e, orders: e.orders.size })).sort((a, b) => b.value - a.value); };
  const cust = new Map();
  for (const q of orders) { const k = q.email.toLowerCase(); const e = cust.get(k) || { name: q.name, company: q.company, email: q.email, user_id: q.user_id, orders: 0, value: 0 }; e.orders++; e.value += q.total; cust.set(k, e); }
  const sources = {}; for (const q of created) sources[q.source || "website"] = (sources[q.source || "website"] || 0) + 1;
  res.json({
    from, to,
    kpi: { requests: created.length, quoted: quoted.length, won, conversion: quoted.length ? won / quoted.length : 0, orders: orders.length, value, avgOrder: orders.length ? value / orders.length : 0,
      received: payments.s, paymentsCount: payments.n, receivable: allOpen.reduce((s, q) => s + Math.max(0, q.balance), 0), responseHours: response },
    months: months.map((m) => ({ m, requests: reqM[m] || 0, value: valM[m] || 0, received: payM[m] || 0 })),
    categories: group((l) => l.cat || "Unlisted items").slice(0, 15),
    products: group((l) => l.product_name).slice(0, 15),
    customers: [...cust.values()].sort((a, b) => b.value - a.value).slice(0, 15),
    sources: Object.entries(sources).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    statuses: QUOTE_STATUSES.map((s) => ({ name: s, n: created.filter((q) => q.status === s).length })),
  });
});
A.get("/reports/orders.csv", (req, res) => {
  const { from, to } = range(req);
  const orders = many("SELECT * FROM quotes WHERE status = 'accepted' AND date(accepted_at) BETWEEN ? AND ? ORDER BY accepted_at", from, to).map(quoteSummary);
  res.type("text/csv").attachment(`kuberkosh-orders-${from}-to-${to}.csv`).send(csv(
    ["Reference", "Accepted", "Order status", "Customer", "Company", "Email", "GSTIN", "PO", "Invoice", "Total (INR)", "Paid (INR)", "Balance (INR)", "Payment"],
    orders.map((q) => [q.ref, q.accepted_at, STATUS_LABEL[q.order_status] || "", q.name, q.company, q.email, q.gstin, q.po_number, q.invoice_no, q.total.toFixed(2), q.paid.toFixed(2), q.balance.toFixed(2), q.payment_status])));
});

// ------------------------------------------------------------ activity log
A.get("/activity", adminOnly, (req, res) => {
  const per = 100, page = Math.max(1, Number(req.query.page) || 1);
  const where = [], args = [];
  if (Number(req.query.user)) { where.push("user_id = ?"); args.push(Number(req.query.user)); }
  if (req.query.entity) { where.push("entity = ?"); args.push(str(req.query.entity, 20)); }
  const W = where.length ? "WHERE " + where.join(" AND ") : "";
  const total = one(`SELECT COUNT(*) n FROM audit_log ${W}`, ...args).n;
  res.json({ rows: many(`SELECT * FROM audit_log ${W} ORDER BY id DESC LIMIT ? OFFSET ?`, ...args, per, (page - 1) * per), total, page, pages: Math.max(1, Math.ceil(total / per)) });
});

// ------------------------------------------------------------ settings, website content, system
A.get("/settings", (_req, res) => res.json({ ...getSettings(), mailEnabled: mailEnabled(), siteImages: siteImages() }));
const TEXT_KEYS = ["name", "tagline", "url", "description", "phone", "whatsapp", "email", "address", "notifyEmail", "quoteTerms", "gstin",
  "announcement", "announcementLink", "heroKicker", "heroLead", "aboutText", "vision", "mission", "invoicePrefix", "bankDetails"];
A.put("/settings", adminOnly, (req, res) => {
  const b = req.body || {}; const patch = {};
  for (const k of TEXT_KEYS) if (k in b) patch[k] = str(b[k], 8000);
  if ("whatsapp" in patch) patch.whatsapp = patch.whatsapp.replace(/\D/g, "");
  if ("url" in patch) patch.url = patch.url.replace(/\/+$/, "");
  if ("announcementLink" in patch && patch.announcementLink && !/^(\/|https?:\/\/)/.test(patch.announcementLink)) return bad(res, "The announcement link must start with / or https://");
  if ("invoicePrefix" in patch) patch.invoicePrefix = patch.invoicePrefix.slice(0, 20);
  if ("gstRate" in b) patch.gstRate = Math.max(0, Number(b.gstRate) || 0);
  if ("quoteValidityDays" in b) patch.quoteValidityDays = Math.max(1, Math.round(Number(b.quoteValidityDays) || 15));
  if ("nextInvoiceNo" in b) patch.nextInvoiceNo = Math.max(1, Math.round(Number(b.nextInvoiceNo) || 1));
  if (b.social && typeof b.social === "object") patch.social = Object.fromEntries(["facebook", "instagram", "linkedin", "youtube"].map((k) => [k, /^https?:\/\//.test(str(b.social[k], 300)) ? str(b.social[k], 300) : ""]));
  for (const k of ["logoBrands", "otherBrands"]) if (Array.isArray(b[k])) patch[k] = b[k].map((x) => str(x, 80)).filter(Boolean).slice(0, 300);
  saveSettings(patch);
  log(res, "Changed settings", "settings", "", Object.keys(patch).join(", "));
  res.json(getSettings());
});
A.post("/settings/test-email", adminOnly, async (req, res) => {
  if (!mailEnabled()) return bad(res, "Email is not set up on the server (SMTP settings). See README, section Email.");
  const to = str(req.body?.to, 160) || req.user.email;
  try { await testMail(to); } catch (e) { return bad(res, `Sending failed: ${e.message}`); }
  log(res, "Sent test email", "settings", "", to);
  res.json({ ok: true, to });
});

// Home and About banner photos uploaded from the admin panel. Stored with the uploads (persistent disk);
// when present they replace the built-in banners in src/img/site.
const BANNERS = { hero: 1190 / 515, about: 1190 / 410 };
export const siteImages = () => Object.fromEntries(Object.keys(BANNERS).map((n) => [n, existsSync(path.join(SITE_UPLOADS, `${n}.webp`))]));
A.post("/site-image/:name", adminOnly, express.raw({ type: "image/*", limit: "25mb" }), async (req, res) => {
  const name = req.params.name;
  if (!BANNERS[name]) return bad(res, "Unknown banner.", 404);
  if (!Buffer.isBuffer(req.body) || !sniff(req.body)) return bad(res, "Upload a JPG, PNG or WebP image (up to 25 MB).");
  try { await writeBannerSet(req.body, SITE_UPLOADS, name, [1190, 1920, 2560], BANNERS[name]); }
  catch { return bad(res, "That image could not be read. Try saving it again as JPG or PNG."); }
  log(res, "Changed banner photo", "settings", name);
  res.json({ ok: true, url: `/uploads/site/${name}.webp?v=${Date.now().toString(36)}` });
});
A.delete("/site-image/:name", adminOnly, (req, res) => {
  if (!BANNERS[req.params.name]) return bad(res, "Unknown banner.", 404);
  for (const s of ["", "-1920", "-2560"]) rmSync(path.join(SITE_UPLOADS, `${req.params.name}${s}.webp`), { force: true });
  log(res, "Restored original banner", "settings", req.params.name);
  res.json({ ok: true });
});

// Database backup: a consistent copy of the live database (VACUUM INTO), downloaded and then removed.
A.get("/backup", adminOnly, (req, res) => {
  const name = `kuberkosh-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.db`;
  const f = path.join(DATA_DIR, `backup-tmp-${randomBytes(6).toString("hex")}.db`);
  db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
  run("INSERT INTO audit_log(user_id, user_name, action, entity) VALUES(?,?,?,?)", req.user.id, req.user.name, "Downloaded database backup", "settings");
  res.download(f, name, (err) => {
    rmSync(f, { force: true });
    if (err && !res.headersSent) bad(res, "The backup could not be sent. Please try again.", 500);
  });
});
