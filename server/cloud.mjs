// Free hosting without a paid disk: keeps the SQLite database and the uploaded photos safe in Supabase Storage.
//
// Turned on by SUPABASE_URL + SUPABASE_SERVICE_KEY (see DEPLOY-RENDER.md). Without them this module does nothing,
// so running on your own computer is unchanged.
//
// How it works:
//  - On start, before the database opens, the latest saved copy (db/kuberkosh.db) and all photos (uploads/...)
//    are downloaded from the private bucket.
//  - After any change, a consistent copy of the database (VACUUM INTO) and any new or removed photos are
//    synced to the bucket a few seconds later, and once more when the server shuts down (Render sends SIGTERM
//    before a free instance sleeps or restarts).
// Run a single instance only (the free plan does): two servers would overwrite each other's copies.
import { readFile, writeFile, readdir, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";

const URL_ = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_KEY || "";
const BUCKET = process.env.SUPABASE_BUCKET || "kuberkosh";
export const cloudEnabled = !!(URL_ && KEY);

// Legacy service_role keys are JWTs (sent as apikey and Bearer); the newer sb_secret_... keys go in apikey only.
const isJwt = KEY.split(".").length === 3;
const headers = (extra = {}) => ({ apikey: KEY, ...(isJwt ? { Authorization: `Bearer ${KEY}` } : {}), ...extra });
const enc = (p) => p.split("/").map(encodeURIComponent).join("/");

async function call(method, route, body, extra) {
  const r = await fetch(`${URL_}/storage/v1/${route}`, { method, headers: headers(extra), body });
  return r;
}
async function ensureBucket() {
  const r = await call("GET", `bucket/${BUCKET}`);
  if (r.ok) return;
  const c = await call("POST", "bucket", JSON.stringify({ id: BUCKET, name: BUCKET, public: false }), { "Content-Type": "application/json" });
  if (!c.ok && c.status !== 409) throw new Error(`Supabase: cannot create bucket "${BUCKET}" (${c.status} ${await c.text()})`);
}
async function download(key) {
  const r = await call("GET", `object/${BUCKET}/${enc(key)}`);
  if (r.status === 404 || r.status === 400) return null;
  if (!r.ok) throw new Error(`Supabase download ${key}: ${r.status} ${await r.text()}`);
  return Buffer.from(await r.arrayBuffer());
}
async function upload(key, buf, type = "application/octet-stream") {
  const r = await call("POST", `object/${BUCKET}/${enc(key)}`, buf, { "Content-Type": type, "x-upsert": "true", "Cache-Control": "no-cache" });
  if (!r.ok) throw new Error(`Supabase upload ${key}: ${r.status} ${await r.text()}`);
}
async function removeKeys(keys) {
  for (let i = 0; i < keys.length; i += 100) {
    const r = await call("DELETE", `object/${BUCKET}`, JSON.stringify({ prefixes: keys.slice(i, i + 100) }), { "Content-Type": "application/json" });
    if (!r.ok) throw new Error(`Supabase delete: ${r.status} ${await r.text()}`);
  }
}
// All object names under a prefix (folders are walked).
async function list(prefix) {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await call("POST", `object/list/${BUCKET}`, JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }), { "Content-Type": "application/json" });
    if (!r.ok) throw new Error(`Supabase list ${prefix}: ${r.status} ${await r.text()}`);
    const rows = await r.json();
    for (const o of rows) {
      const full = prefix ? `${prefix}/${o.name}` : o.name;
      if (o.id === null || o.metadata == null) out.push(...(await list(full))); // a folder
      else out.push(full);
    }
    if (rows.length < 1000) return out;
  }
}
async function localFiles(dir, base = dir) {
  let ents = [];
  try { ents = await readdir(dir, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await localFiles(p, base)));
    else if (!e.name.startsWith(".")) out.push(path.relative(base, p).split(path.sep).join("/"));
  }
  return out;
}
const TYPES = { ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png" };

// ------------------------------------------------------------ start-up restore
let remoteUploads = new Set();
export async function restore(dbFile, uploadDir) {
  if (!cloudEnabled) return;
  await ensureBucket();
  const buf = await download("db/kuberkosh.db");
  if (buf) {
    for (const s of ["", "-wal", "-shm"]) await rm(dbFile + s, { force: true });
    await writeFile(dbFile, buf);
    console.log(`[cloud] database restored from Supabase (${Math.round(buf.length / 1024)} KB)`);
  } else console.log("[cloud] no saved database yet; starting fresh");
  const keys = (await list("uploads")).map((k) => k.slice("uploads/".length));
  remoteUploads = new Set(keys);
  let n = 0;
  for (const k of keys) {
    const local = path.join(uploadDir, ...k.split("/"));
    try { await stat(local); continue; } catch {}
    const b = await download(`uploads/${k}`);
    if (!b) continue;
    await mkdir(path.dirname(local), { recursive: true });
    await writeFile(local, b); n++;
  }
  if (keys.length) console.log(`[cloud] ${n} photo files restored (${keys.length} saved)`);
}

// ------------------------------------------------------------ saving
let snapshot = null;    // () => path of a fresh consistent DB copy (set by db.mjs)
let uploadsDir = "";
let dirty = false, timer = null, running = null, lastRun = 0;
const DELAY = 4000, MIN_GAP = 15000;

export function configure({ makeSnapshot, uploadDir }) { snapshot = makeSnapshot; uploadsDir = uploadDir; }

export function markDirty() {
  if (!cloudEnabled) return;
  dirty = true;
  if (timer) return;
  const wait = Math.max(DELAY, MIN_GAP - (Date.now() - lastRun));
  timer = setTimeout(() => { timer = null; save().catch((e) => console.error("[cloud] save failed:", e.message)); }, wait);
  timer.unref?.();
}

export async function save() {
  if (!cloudEnabled || !snapshot) return;
  if (running) { await running; if (!dirty) return; }
  running = (async () => {
    dirty = false; lastRun = Date.now();
    const f = snapshot();
    try { await upload("db/kuberkosh.db", await readFile(f), "application/x-sqlite3"); }
    finally { await rm(f, { force: true }); }
    const local = new Set(await localFiles(uploadsDir));
    for (const k of local) if (!remoteUploads.has(k)) {
      await upload(`uploads/${k}`, await readFile(path.join(uploadsDir, ...k.split("/"))), TYPES[path.extname(k).toLowerCase()] || "application/octet-stream");
      remoteUploads.add(k);
    }
    const gone = [...remoteUploads].filter((k) => !local.has(k));
    if (gone.length) { await removeKeys(gone.map((k) => `uploads/${k}`)); gone.forEach((k) => remoteUploads.delete(k)); }
  })();
  try { await running; } catch (e) { dirty = true; throw e; } finally { running = null; }
  if (dirty) markDirty();
}
