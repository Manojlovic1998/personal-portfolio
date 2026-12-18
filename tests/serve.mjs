// Serves the built site (dist/) for the Playwright tests, the way GitHub
// Pages does: folders serve their index.html, unknown paths get 404.html
// with a 404 status. Used instead of `astro preview`, which runs as one
// background server per project and would hand the tests whatever build
// an already-open preview is serving.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const root = join(import.meta.dirname, "..", "dist");
const port = Number(process.argv[2] ?? 4329);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".glb": "model/gltf-binary",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".pdf": "application/pdf",
  ".wasm": "application/wasm",
};

const findFile = async (path) => {
  const file = join(root, normalize(decodeURIComponent(path)));
  if (!file.startsWith(root)) return undefined;
  for (const candidate of [file, join(file, "index.html")]) {
    const info = await stat(candidate).catch(() => undefined);
    if (info?.isFile()) return candidate;
  }
};

createServer(async (request, response) => {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;
  const file = await findFile(path);
  const served = file ?? join(root, "404.html");
  response.writeHead(file ? 200 : 404, {
    "Content-Type": TYPES[extname(served)] ?? "application/octet-stream",
  });
  createReadStream(served).pipe(response);
}).listen(port, () => console.log(`Serving dist/ on http://localhost:${port}`));
