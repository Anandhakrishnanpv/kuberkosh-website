// Passwords (scrypt), sessions (random token in an HttpOnly cookie, only its hash stored) and login throttling.
import { scryptSync, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { one, run } from "./db.mjs";

const COOKIE = "kk_session";
const DAYS = 30;
const sha = (s) => createHash("sha256").update(s).digest("hex");

export function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = scryptSync(String(pw), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}
export function checkPassword(pw, stored) {
  const [alg, saltHex, keyHex] = String(stored || "").split("$");
  if (alg !== "scrypt" || !saltHex || !keyHex) return false;
  const key = scryptSync(String(pw), Buffer.from(saltHex, "hex"), 64, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(keyHex, "hex");
  return want.length === key.length && timingSafeEqual(want, key);
}
export const passwordProblem = (pw) => (String(pw || "").length < 8 ? "Use at least 8 characters for the password." : "");

function readCookie(req, name) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}

export function startSession(req, res, userId) {
  const token = randomBytes(32).toString("base64url");
  run("INSERT INTO sessions(token_hash, user_id, expires_at) VALUES(?,?,?)", sha(token), userId, Date.now() + DAYS * 864e5);
  run("UPDATE users SET last_login = datetime('now') WHERE id = ?", userId);
  const secure = req.secure || req.headers["x-forwarded-proto"] === "https";
  res.setHeader("Set-Cookie", `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86400}${secure ? "; Secure" : ""}`);
}
export function endSession(req, res) {
  const token = readCookie(req, COOKIE);
  if (token) run("DELETE FROM sessions WHERE token_hash = ?", sha(token));
  res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

// Express middleware: sets req.user (or null) for every request.
export function loadUser(req, _res, next) {
  req.user = null;
  const token = readCookie(req, COOKIE);
  if (token) {
    const row = one(`SELECT u.id, u.email, u.name, u.company, u.phone, u.gstin, u.address, u.role, s.expires_at
      FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND u.active = 1`, sha(token));
    if (row && row.expires_at > Date.now()) { delete row.expires_at; req.user = row; req.sessionHash = sha(token); }
    else if (row) run("DELETE FROM sessions WHERE token_hash = ?", sha(token));
  }
  next();
}

// Simple fixed-window throttle kept in the database (survives restarts): 10 tries per 15 minutes per key.
export function throttled(key, max = 10, windowMs = 15 * 60e3) {
  const now = Date.now();
  const row = one("SELECT * FROM login_attempts WHERE key = ?", key);
  if (!row || now - row.first_at > windowMs) { run("INSERT OR REPLACE INTO login_attempts(key, count, first_at) VALUES(?,1,?)", key, now); return false; }
  run("UPDATE login_attempts SET count = count + 1 WHERE key = ?", key);
  return row.count + 1 > max;
}
export const clearThrottle = (key) => run("DELETE FROM login_attempts WHERE key = ?", key);
export const randomPassword = () => randomBytes(9).toString("base64url");
export const randomKey = () => randomBytes(18).toString("base64url");
