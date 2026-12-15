// Serves this repository for the test stack, with /config.js pointing at the test backend. No caching, so a test
// always loads the files as they are on disk.
//   API_URL=http://127.0.0.1:18700 FE_PORT=18701 node tests/stack/serve.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const PORT = Number(process.env.FE_PORT || 18701);
const API_URL = process.env.API_URL || "http://127.0.0.1:18700";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".md": "text/markdown" };

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const headers = { "Cache-Control": "no-store" };
  if (path === "/config.js") {
    res.writeHead(200, { ...headers, "Content-Type": "text/javascript" });
    return res.end(`window.ONTALPHA_CONFIG = { apiBase: ${JSON.stringify(API_URL)} };\n`);
  }
  const file = normalize(join(ROOT, path.endsWith("/") ? `${path}index.html` : path));
  if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403, headers); return res.end(); }
  try {
    const body = await readFile(file);
    res.writeHead(200, { ...headers, "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, headers); res.end();
  }
}).listen(PORT, "127.0.0.1", () => console.log(`front end on http://127.0.0.1:${PORT}/ (API ${API_URL})`));
