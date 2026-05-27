#!/usr/bin/env node
/**
 * Dev server: storefront on :3000 + proxy /mango/admin, /vptmago, /uploads → backend.
 * Open admin: http://localhost:3000/mango/admin/
 *
 * Env: MANGO_DEV_API (default http://127.0.0.1:5002), PORT (default 3000)
 */
const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const handler = require("serve-handler");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const API = new URL(process.env.MANGO_DEV_API || "http://127.0.0.1:5002");

function readServeJson() {
  try {
    const p = path.join(ROOT, "serve.json");
    if (!fs.existsSync(p)) return {};
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return {};
  }
}

const serveOpts = { public: ROOT, ...readServeJson() };

function shouldProxy(pathOnly) {
  return (
    pathOnly === "/mango/admin" ||
    pathOnly.startsWith("/mango/admin/") ||
    pathOnly === "/admin" ||
    pathOnly.startsWith("/admin/") ||
    pathOnly.startsWith("/vptmago") ||
    pathOnly.startsWith("/uploads")
  );
}

function stripHopByHop(headers) {
  const drop = new Set([
    "connection",
    "keep-alive",
    "proxy-connection",
    "transfer-encoding",
    "upgrade",
  ]);
  const out = {};
  for (const [k, v] of Object.entries(headers)) {
    if (!drop.has(String(k).toLowerCase())) out[k] = v;
  }
  return out;
}

function proxyToApi(req, res) {
  const incoming = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
  const pathAndQuery = incoming.pathname + incoming.search;

  const headers = stripHopByHop(req.headers);
  const port = API.port || (API.protocol === "https:" ? 443 : 80);
  headers.host = port === 80 || port === 443 ? API.hostname : `${API.hostname}:${port}`;

  const opts = {
    hostname: API.hostname,
    port: String(port),
    path: pathAndQuery,
    method: req.method,
    headers,
  };

  const lib = API.protocol === "https:" ? https : http;

  const pReq = lib.request(opts, (pRes) => {
    const outHeaders = { ...pRes.headers };
    res.writeHead(pRes.statusCode || 502, outHeaders);
    pRes.pipe(res);
  });

  pReq.on("error", (err) => {
    res.statusCode = 502;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(
      `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Backend unreachable</title></head><body style="font-family:system-ui;padding:2rem;">` +
        `<h1>Cannot reach API</h1><p>${String(err.message)}</p>` +
        `<p>Start the backend (default <code>http://127.0.0.1:5002</code>):</p>` +
        `<pre>cd backend && npm start</pre>` +
        `<p>Then open <a href="/mango/admin/">/mango/admin/</a>.</p></body></html>`
    );
  });

  req.pipe(pReq);
}

const server = http.createServer((req, res) => {
  const raw = req.url || "/";
  const pathOnly = raw.split("?")[0] || "/";

  if (shouldProxy(pathOnly)) {
    return proxyToApi(req, res);
  }

  return handler(req, res, serveOpts);
});

server.listen(PORT, () => {
  console.log(`Store:  http://localhost:${PORT}/`);
  console.log(`Admin:  http://localhost:${PORT}/mango/admin/  (proxied → ${API.origin})`);
  console.log(`API:    ${API.origin}/vptmago/v1  (ensure backend is running)`);
});
