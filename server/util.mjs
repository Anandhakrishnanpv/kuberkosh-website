// Small helpers shared by the storefront API (index.mjs) and the admin API (admin.mjs).
import { getSettings } from "./db.mjs";

export const str = (v, max = 500) => String(v ?? "").trim().slice(0, max);
export const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
export const ip = (req) => req.ip || req.socket.remoteAddress || "";
export const slugify = (s) => String(s).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "item";
export const quoteUrl = (q, withKey) => `/quote/${q.ref}${withKey ? `?k=${q.access_key}` : ""}`;
export const absUrl = (rel) => getSettings().url.replace(/\/+$/, "") + rel;
export const isoDate = (d) => d.toISOString().slice(0, 10);
export const itemsText = (q) => q.items.map((i, n) => `${n + 1}. ${i.product_name}${i.variant ? ` (${i.variant})` : ""} x ${i.qty} ${i.unit}${i.notes ? ` - ${i.notes}` : ""}`).join("\n");
export const quoteRef = (id) => `KK-${new Date().getFullYear()}-${String(id).padStart(5, "0")}`;

// CSV: cells that start with = + - @ are prefixed with ' so spreadsheet apps do not run them as formulas.
export const csvCell = (v) => { const s = String(v ?? ""); return /[",\n\r]|^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
export const csv = (head, rows) => "﻿" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
// Parses CSV text (quotes, commas and line breaks inside quotes) into an array of rows.
export function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  text = String(text).replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
