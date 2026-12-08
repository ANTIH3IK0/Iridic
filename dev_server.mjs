import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const PORT = 3000;
const DEFAULT_PAGE = process.argv[2] || "demo_app";
const EXAMPLES_DIR = path.join(process.cwd(), "dist", "examples");

const MIME = {
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

function getAvailablePages() {
  if (!fs.existsSync(EXAMPLES_DIR)) return [];
  return fs
    .readdirSync(EXAMPLES_DIR)
    .filter((f) => f.endsWith(".js") && f !== "nav_bar.js")
    .map((f) => f.slice(0, -3));
}

function resolveAssetFile(cleanPath) {
  const direct = path.join(process.cwd(), cleanPath);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;

  // Resolve extensionless TypeScript ESM imports (e.g. /dist/ui/extern -> /dist/ui/extern.js)
  if (!path.extname(direct)) {
    const asJs = `${direct}.js`;
    if (fs.existsSync(asJs) && fs.statSync(asJs).isFile()) return asJs;

    const asIndexJs = path.join(direct, "index.js");
    if (fs.existsSync(asIndexJs) && fs.statSync(asIndexJs).isFile()) return asIndexJs;
  }

  // Fallback lookup if iridic_kernel.{mjs,wasm} was placed in kernel/dist or root
  const base = path.basename(cleanPath);
  if (base === "iridic_kernel.mjs" || base === "iridic_kernel.wasm") {
    const candidates = [
      path.join(process.cwd(), "dist", base),
      path.join(process.cwd(), "kernel", "dist", base),
      path.join(process.cwd(), "kernel", base),
      path.join(process.cwd(), base),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    }
  }
  return null;
}

function renderBootstrapHtml(entryModule) {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/"}}</script>
  <script>
    (function () {
      function showBootError(title, detail) {
        var box = document.getElementById("iridic-boot-err");
        if (!box) {
          box = document.createElement("pre");
          box.id = "iridic-boot-err";
          box.style.cssText = "position:fixed;inset:16px;z-index:99999;margin:0;padding:20px;background:#0d1117;color:#f87171;border:1px solid #ef4444;border-radius:8px;font:13px/1.5 monospace;white-space:pre-wrap;overflow:auto;";
          document.body.appendChild(box);
        }
        box.textContent += "[" + title + "]\\n" + detail + "\\n\\n";
      }
      window.addEventListener("error", function (e) {
        showBootError("RUNTIME / MODULE ERROR", (e.message || "Script error") + (e.filename ? "\\nFile: " + e.filename + ":" + e.lineno : ""));
      });
      window.addEventListener("unhandledrejection", function (e) {
        var r = e.reason;
        showBootError("UNHANDLED PROMISE REJECTION", (r && r.stack) ? r.stack : String(r));
      });
    })();
  </script>
</head>
<body style="margin:0;background:#050608;overflow:hidden">
  <script type="module" src="${entryModule}"></script>
</body>
</html>`;
}

http
  .createServer((req, res) => {
    const rawUrl = (req.url || "/").split("?")[0];
    const cleanPath = rawUrl.length > 1 && rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;

    if (
      cleanPath.startsWith("/dist/") ||
      cleanPath.startsWith("/kernel/") ||
      cleanPath.startsWith("/node_modules/")
    ) {
      const filePath = resolveAssetFile(cleanPath);
      if (filePath) {
        const ext = path.extname(filePath);
        res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
        fs.createReadStream(filePath).pipe(res);
      } else {
        console.error(`[404 Asset] ${cleanPath}`);
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(`Asset not found: ${cleanPath}`);
      }
      return;
    }

    const pageName =
      cleanPath === "/" || cleanPath === "/index.html"
        ? DEFAULT_PAGE
        : cleanPath.replace(/^\/+/, "").replace(/\.html$/, "");

    const candidateScript = path.join(EXAMPLES_DIR, `${pageName}.js`);
    if (fs.existsSync(candidateScript) && fs.statSync(candidateScript).isFile()) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderBootstrapHtml(`/dist/examples/${pageName}.js`));
      return;
    }

    const routes = getAvailablePages().map((p) => `/${p}`).join(", ");
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`Route "${cleanPath}" not found.\nAvailable pages: /, ${routes}`);
  })
  .listen(PORT, () => {
    const pages = getAvailablePages();
    console.log(`[Iridic DevServer] Listening on http://localhost:${PORT}`);
    console.log(`[Iridic Routes]    / (default: ${DEFAULT_PAGE})`);
    for (const p of pages) {
      console.log(`                   http://localhost:${PORT}/${p}`);
    }
  });