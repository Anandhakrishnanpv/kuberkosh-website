// Local preview of dist/, served the way GitHub Pages serves a project site: under /kuberkosh/, 404.html for unknown paths.
// Usage: npm run serve  →  http://localhost:4300/kuberkosh/
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
const BASE = "/kuberkosh/";
const PORT = Number(process.argv[2] || 4300);
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".xml": "application/xml", ".txt": "text/plain", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };

createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p === "/") { res.writeHead(302, { Location: BASE }); return res.end(); }
  try {
    if (!p.startsWith(BASE)) throw new Error();
    let file = path.join(DIST, p.slice(BASE.length));
    if (!file.startsWith(DIST)) throw new Error();
    if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": TYPES[".html"] });
    res.end(await readFile(path.join(DIST, "404.html")));
  }
}).listen(PORT, () => console.log(`Preview: http://localhost:${PORT}${BASE}`));
