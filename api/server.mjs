import fs from "node:fs";
import path from "node:path";

const DEFAULT_PAGE = "demo_app";
const ROOT = process.cwd();
const EXAMPLES_DIR = path.join(ROOT, "dist", "examples");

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
  const direct = path.join(ROOT, cleanPath);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;

  if (!path.extname(direct)) {
    const asJs = `${direct}.js`;
    if (fs.existsSync(asJs) && fs.statSync(asJs).isFile()) return asJs;

    const asIndexJs = path.join(direct, "index.js");
    if (fs.existsSync(asIndexJs) && fs.statSync(asIndexJs).isFile()) return asIndexJs;
  }

  const base = path.basename(cleanPath);
  if (base === "iridic_kernel.mjs" || base === "iridic_kernel.wasm") {
    const candidates = [
      path.join(ROOT, "dist", base),
      path.join(ROOT, "kernel", "dist", base),
      path.join(ROOT, "kernel", base),
      path.join(ROOT, base),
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

export default function handler(req, res) {
  const urlObj = new URL(req.url || "/", `https://${req.headers.host || "localhost"}`);
  const rawUrl = urlObj.searchParams.get("path") || urlObj.pathname;
  const cleanPath = rawUrl.length > 1 && rawUrl.endsWith("/") ? rawUrl.slice(0, -1) : rawUrl;

  if (
    cleanPath.startsWith("/dist/") ||
    cleanPath.startsWith("/kernel/") ||
    cleanPath.startsWith("/node_modules/")
  ) {
    const filePath = resolveAssetFile(cleanPath);
    if (filePath) {
      const ext = path.extname(filePath);
      res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
      res.status(200).send(fs.readFileSync(filePath));
    } else {
      res.status(404).send(`Asset not found: ${cleanPath}`);
    }
    return;
  }

  const pageName =
    cleanPath === "/" || cleanPath === "/index.html"
      ? DEFAULT_PAGE
      : cleanPath.replace(/^\/+/, "").replace(/\.html$/, "");

  const candidateScript = path.join(EXAMPLES_DIR, `${pageName}.js`);
  if (fs.existsSync(candidateScript) && fs.statSync(candidateScript).isFile()) {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(200).send(renderBootstrapHtml(`/dist/examples/${pageName}.js`));
    return;
  }

  const routes = getAvailablePages().map((p) => `/${p}`).join(", ");
  res.status(404).send(`Route "${cleanPath}" not found.\nAvailable pages: /, ${routes}`);
}