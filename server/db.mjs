// SQLite database (Node's built-in node:sqlite, no native modules to compile).
// On first run the catalogue in src/catalog.mjs is copied in; after that the admin panel is the source of truth.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, existsSync, statSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { restore, configure, markDirty, cloudEnabled } from "./cloud.mjs";
import path from "node:path";
import { groups as seedGroups, categories as seedCats, products as seedProducts, logoBrands, otherBrands, site as seedSite } from "../src/catalog.mjs";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, "data");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
mkdirSync(UPLOAD_DIR, { recursive: true });

const DB_FILE = path.join(DATA_DIR, "kuberkosh.db");
// Free hosting: fetch the saved database and photos from Supabase before opening (no-op when not configured)
if (cloudEnabled) await restore(DB_FILE, UPLOAD_DIR);
export const db = new DatabaseSync(DB_FILE);
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");

db.exec(`
CREATE TABLE IF NOT EXISTS groups (
  slug TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, group_slug TEXT NOT NULL REFERENCES groups(slug) ON UPDATE CASCADE,
  name TEXT NOT NULL, short TEXT, icon TEXT DEFAULT 'pump', image TEXT, intro TEXT DEFAULT '', features TEXT DEFAULT '[]',
  sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  summary TEXT DEFAULT '', description TEXT DEFAULT '', options TEXT DEFAULT '[]', specs TEXT DEFAULT '[]',
  brand TEXT DEFAULT '', sku TEXT DEFAULT '', unit TEXT DEFAULT 'pcs', moq INTEGER DEFAULT 1,
  image TEXT, featured INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL COLLATE NOCASE, name TEXT NOT NULL, company TEXT DEFAULT '', phone TEXT DEFAULT '',
  gstin TEXT DEFAULT '', address TEXT DEFAULT '', password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer',
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_login TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY, ref TEXT UNIQUE, access_key TEXT NOT NULL, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL, company TEXT DEFAULT '', email TEXT NOT NULL, phone TEXT NOT NULL, gstin TEXT DEFAULT '',
  location TEXT DEFAULT '', message TEXT DEFAULT '', source TEXT DEFAULT 'website',
  status TEXT NOT NULL DEFAULT 'new',          -- new, reviewing, quoted, accepted, rejected, closed
  order_status TEXT,                           -- processing, dispatched, delivered, cancelled (after acceptance)
  gst_rate REAL DEFAULT 18, freight REAL DEFAULT 0, discount REAL DEFAULT 0, valid_until TEXT,
  terms TEXT DEFAULT '', customer_note TEXT DEFAULT '', admin_note TEXT DEFAULT '', tracking TEXT DEFAULT '',
  po_number TEXT DEFAULT '',
  quoted_at TEXT, accepted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS quote_items (
  id INTEGER PRIMARY KEY, quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL, product_name TEXT NOT NULL, product_slug TEXT,
  variant TEXT DEFAULT '', qty REAL NOT NULL DEFAULT 1, unit TEXT DEFAULT 'pcs', notes TEXT DEFAULT '',
  unit_price REAL, lead_time TEXT DEFAULT '', sort INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS quote_events (
  id INTEGER PRIMARY KEY, quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  at TEXT NOT NULL DEFAULT (datetime('now')), actor TEXT DEFAULT '', kind TEXT NOT NULL, text TEXT DEFAULT '', public INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT DEFAULT '', subject TEXT DEFAULT '',
  message TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS login_attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, first_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_products_cat ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_quotes_user ON quotes(user_id);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes(status);
CREATE INDEX IF NOT EXISTS idx_items_quote ON quote_items(quote_id);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY, quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  amount REAL NOT NULL, method TEXT DEFAULT '', reference TEXT DEFAULT '', paid_on TEXT NOT NULL, note TEXT DEFAULT '',
  created_by TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_payments_quote ON payments(quote_id);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL DEFAULT (datetime('now')), user_id INTEGER, user_name TEXT DEFAULT '',
  action TEXT NOT NULL, entity TEXT DEFAULT '', entity_id TEXT DEFAULT '', details TEXT DEFAULT ''
);
`);

// Columns added after the first release (older databases get them on start)
function addColumn(table, col, def) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
addColumn("products", "list_price", "REAL");            // internal price, pre-fills quotation lines; never shown publicly
addColumn("users", "notes", "TEXT DEFAULT ''");          // internal notes about a customer
addColumn("quotes", "invoice_no", "TEXT DEFAULT ''");    // proforma invoice number
addColumn("quotes", "invoice_date", "TEXT");
addColumn("quotes", "assigned_to", "INTEGER");          // admin / staff member handling the quote
// role: 'admin' (everything), 'staff' (daily work, no settings / users / deletes), 'customer'

// ------------------------------------------------------------ small helpers
export const one = (sql, ...a) => db.prepare(sql).get(...a);
export const many = (sql, ...a) => db.prepare(sql).all(...a);
export const run = (sql, ...a) => { const r = db.prepare(sql).run(...a); if (r.changes) markDirty(); return r; };
export function tx(fn) {
  markDirty();
  db.exec("BEGIN");
  try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; }
}
const J = (v, d) => { try { return v == null ? d : JSON.parse(v); } catch { return d; } };

// ------------------------------------------------------------ settings
const DEFAULT_SETTINGS = {
  name: seedSite.name,
  tagline: "Reliable Components. Smarter Operations. A Stronger Tomorrow.",
  // Render sets RENDER_EXTERNAL_URL (https://<name>.onrender.com) automatically
  url: (process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:4300").replace(/\/+$/, ""),
  description: seedSite.description,
  phone: seedSite.phone,
  whatsapp: seedSite.whatsapp,
  email: seedSite.email,
  address: seedSite.address,
  notifyEmail: seedSite.email,
  gstRate: 18,
  quoteValidityDays: 15,
  quoteTerms: "Prices are ex-works Bengaluru unless stated. GST extra as shown. Payment: 100% against proforma invoice unless agreed otherwise. Delivery period as stated per line, from receipt of purchase order.",
  gstin: "",
  social: { facebook: "", instagram: "", linkedin: "", youtube: "" },
  logoBrands, otherBrands,
  // Website content (Admin > Website)
  announcement: "", announcementLink: "",
  heroKicker: "Industrial, agriculture and borewell supplier, Bengaluru",
  heroLead: "Industrial components, agriculture equipment and borewell solutions from trusted global brands.",
  aboutText: "KuberKosh Industrial Solutions is an industrial material and equipment supplier based in Bengaluru, Karnataka, trading electrical equipment, mechanical switchgear, agriculture equipment and borewell products in India and abroad.\n\nOur portfolio covers motors and gearboxes, valves, gauges, switchgear, fuses, relays, circuit breakers, transformers, wires and cables, along with pumps, safety equipment and other industrial components.\n\nFor agriculture we supply sprayers and watering equipment, drip irrigation, sprinklers, mulch films, pipes and fittings, sensors and monitoring equipment, pumps and motors, and pest-control equipment. We also supply complete borewell solutions: submersible pumps and motors, cables, pipes, borewell cameras, water level sensors and drilling equipment.",
  vision: "To be a globally trusted industrial solutions provider, recognised for innovation, quality and sustainable growth in power, connectivity and industrial infrastructure.",
  mission: "To deliver high-performance products and customised solutions that empower industries, exceed customer expectations, ensure operational efficiency and build a sustainable future.",
  // Proforma invoices
  invoicePrefix: "KK/PI/", nextInvoiceNo: 1, bankDetails: "",
};
export function getSettings() {
  const s = { ...DEFAULT_SETTINGS };
  for (const row of many("SELECT key, value FROM settings")) s[row.key] = J(row.value, s[row.key]);
  s.phoneHref = "tel:+" + String(s.whatsapp || "").replace(/\D/g, "");
  return s;
}
export function saveSettings(patch) {
  const up = db.prepare("INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  tx(() => { for (const [k, v] of Object.entries(patch)) if (k in DEFAULT_SETTINGS) up.run(k, JSON.stringify(v)); });
}

// ------------------------------------------------------------ catalogue reads
export const parseCategory = (c) => c && { ...c, features: J(c.features, []), active: !!c.active };
export const parseProduct = (p) => p && { ...p, options: J(p.options, []), specs: J(p.specs, []), featured: !!p.featured, active: !!p.active };

export function catalog({ includeInactive = false } = {}) {
  const groups = many("SELECT * FROM groups ORDER BY sort, name");
  const categories = many(`SELECT * FROM categories ${includeInactive ? "" : "WHERE active = 1"} ORDER BY sort, id`).map(parseCategory);
  const catIds = new Set(categories.map((c) => c.id));
  const products = many(`SELECT p.*, c.slug AS category, c.name AS category_name FROM products p JOIN categories c ON c.id = p.category_id
    ${includeInactive ? "" : "WHERE p.active = 1 AND c.active = 1"} ORDER BY c.sort, c.id, p.sort, p.id`).map(parseProduct).filter((p) => catIds.has(p.category_id));
  return { groups, categories, products };
}

// Image path helpers. Seeded images live in src/img/products (with -400 versions); uploads live in data/uploads.
// Returns { small: 400 px, src: 800 px, large: 1600 px (or the best available) }.
// Per image: whether a 1600 px version exists, and a version tag from the file's modified time,
// so browsers fetch a replaced photo at once instead of showing the cached old one.
const hdCache = new Map();
const imgInfo = (slug) => {
  if (!hdCache.has(slug)) {
    const dir = path.join(ROOT, "src/img/products");
    let v = "";
    try { v = Math.round(statSync(path.join(dir, `${slug}.webp`)).mtimeMs).toString(36); } catch {}
    hdCache.set(slug, { hd: existsSync(path.join(dir, `${slug}-1600.webp`)), v: v ? `?v=${v}` : "" });
  }
  return hdCache.get(slug);
};
export const forgetHd = () => hdCache.clear();
export function imageUrls(image) {
  if (!image) { const f = "/assets/img/site/og.jpg"; return { src: f, small: f, large: f }; }
  if (image.startsWith("upload:")) {
    const f = image.slice(7);
    if (f.includes(".")) return { src: `/uploads/${f}`, small: `/uploads/${f}`, large: `/uploads/${f}` }; // older single-file upload
    return { src: `/uploads/${f}-800.webp`, small: `/uploads/${f}-400.webp`, large: `/uploads/${f}.webp` };
  }
  const base = `/assets/img/products/${image}`;
  const { hd, v } = imgInfo(image);
  return { src: `${base}.webp${v}`, small: `${base}-400.webp${v}`, large: `${base}${hd ? "-1600" : ""}.webp${v}` };
}

// ------------------------------------------------------------ first-run seed
export function seedIfEmpty() {
  if (one("SELECT COUNT(*) n FROM groups").n > 0) return false;
  tx(() => {
    seedGroups.forEach((g, i) => run("INSERT INTO groups(slug, name, sort) VALUES(?,?,?)", g.slug, g.name, i));
    const catId = {};
    seedCats.forEach((c, i) => {
      const r = run("INSERT INTO categories(slug, group_slug, name, short, icon, image, intro, features, sort) VALUES(?,?,?,?,?,?,?,?,?)",
        c.slug, c.group, c.name, c.short || null, c.icon || "pump", c.image || null, c.intro || "", JSON.stringify(c.features || []), i);
      catId[c.slug] = Number(r.lastInsertRowid);
    });
    const order = {};
    for (const p of seedProducts) {
      order[p.category] = (order[p.category] || 0) + 1;
      const imgOk = existsSync(path.join(ROOT, "src/img/products", `${p.slug}.webp`));
      run(`INSERT INTO products(slug, name, category_id, summary, description, options, image, featured, sort) VALUES(?,?,?,?,?,?,?,?,?)`,
        p.slug, p.name, catId[p.category], p.summary || "", p.description || "", JSON.stringify(p.options || []), imgOk ? p.slug : null, p.featured ? 1 : 0, order[p.category]);
    }
  });
  return true;
}

// ------------------------------------------------------------ quotes
export const QUOTE_STATUSES = ["new", "reviewing", "quoted", "accepted", "rejected", "closed"];
export const ORDER_STATUSES = ["processing", "dispatched", "delivered", "cancelled"];
export const STATUS_LABEL = { new: "Received", reviewing: "Under review", quoted: "Quotation sent", accepted: "Accepted", rejected: "Declined", closed: "Closed",
  processing: "Order processing", dispatched: "Dispatched", delivered: "Delivered", cancelled: "Cancelled" };

export function quoteTotals(q, items) {
  const priced = items.every((i) => i.unit_price != null);
  const subtotal = items.reduce((s, i) => s + (i.unit_price || 0) * i.qty, 0);
  const discount = Number(q.discount) || 0;
  const freight = Number(q.freight) || 0;
  const taxable = Math.max(0, subtotal - discount) + freight;
  const gst = taxable * ((Number(q.gst_rate) || 0) / 100);
  return { priced, subtotal, discount, freight, taxable, gst, total: taxable + gst };
}

export function loadQuote(where, ...args) {
  const q = one(`SELECT * FROM quotes WHERE ${where}`, ...args);
  if (!q) return null;
  q.items = many("SELECT * FROM quote_items WHERE quote_id = ? ORDER BY sort, id", q.id);
  q.events = many("SELECT * FROM quote_events WHERE quote_id = ? ORDER BY id", q.id);
  q.totals = quoteTotals(q, q.items);
  q.payments = many("SELECT * FROM payments WHERE quote_id = ? ORDER BY paid_on, id", q.id);
  Object.assign(q.totals, paymentInfo(q.totals.total, q.payments.reduce((s, p) => s + p.amount, 0)));
  return q;
}
export function paymentInfo(total, paid) {
  const balance = Math.round((total - paid) * 100) / 100;
  return { paid, balance, payment_status: paid <= 0 ? "unpaid" : balance > 0.5 ? "partial" : "paid" };
}
export const isStaff = (u) => !!u && (u.role === "admin" || u.role === "staff");

export function addEvent(quoteId, kind, text = "", actor = "", isPublic = 1) {
  run("INSERT INTO quote_events(quote_id, kind, text, actor, public) VALUES(?,?,?,?,?)", quoteId, kind, text, actor, isPublic ? 1 : 0);
}

// Consistent copy of the live database for the Supabase backup (cloud.mjs)
configure({
  uploadDir: UPLOAD_DIR,
  makeSnapshot: () => {
    const f = path.join(DATA_DIR, `.snapshot-${randomBytes(4).toString("hex")}.db`);
    rmSync(f, { force: true });
    db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
    return f;
  },
});
