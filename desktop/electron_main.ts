import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Notification,
  shell,
} from "electron";
import * as fs from "node:fs/promises";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  DesktopNotificationOptions,
  OpenFileOptions,
  OpenedFileResult,
  SaveFileOptions,
  SystemTelemetry,
  WindowStateSnapshot,
} from "./desktop_api.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Compiled location: dist/desktop/electron_main.js -> project root is ../../
const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const DIST_DIR = path.join(PROJECT_ROOT, "dist");

// Enable WebGPU & Hardware GPU Acceleration flags before app 'ready'
app.commandLine.appendSwitch("enable-unsafe-webgpu");
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("enable-gpu-rasterization");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function generateEntryHtml(entryScript: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>IRIDIC // DESKTOP WORKSTATION</title>
  <style>
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #030304;
    }
  </style>
  <script type="importmap">
  {
    "imports": {
      "three": "/node_modules/three/build/three.module.js"
    }
  }
  </script>
</head>
<body>
  <script type="module" src="/dist/examples/${entryScript}.js"></script>
</body>
</html>`;
}

/**
 * Starts an internal loopback static server on 127.0.0.1 so ESM imports,
 * WebAssembly streaming, and WebGPU secure-context APIs work identically to Web.
 */
async function startEmbeddedAssetServer(entryScript: string): Promise<string> {
  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = (req.url ?? "/").split("?")[0];
      if (reqUrl === "/" || reqUrl === `/${entryScript}`) {
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cross-Origin-Opener-Policy": "same-origin",
          "Cross-Origin-Embedder-Policy": "require-corp",
        });
        res.end(generateEntryHtml(entryScript));
        return;
      }

      const relPath = decodeURIComponent(reqUrl).replace(/^\/+/, "");
      const resolved = path.resolve(PROJECT_ROOT, relPath);
      if (!resolved.startsWith(PROJECT_ROOT)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      const data = await fs.readFile(resolved);
      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
      });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end("Not Found");
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 3000;
  return `http://127.0.0.1:${port}/`;
}

let mainWindow: BrowserWindow | null = null;

function getWindowState(win: BrowserWindow): WindowStateSnapshot {
  return {
    isMaximized: win.isMaximized(),
    isFullScreen: win.isFullScreen(),
    isAlwaysOnTop: win.isAlwaysOnTop(),
    isFocused: win.isFocused(),
  };
}

function broadcastWindowState(win: BrowserWindow): void {
  if (!win.isDestroyed()) {
    win.webContents.send("iridic:win:stateChanged", getWindowState(win));
  }
}

function registerIpcHandlers(): void {
  // Window Controls
  ipcMain.handle("iridic:win:minimize", (e) => {
    BrowserWindow.fromWebContents(e.sender)?.minimize();
  });

  ipcMain.handle("iridic:win:toggleMaximize", (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return false;
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
    return win.isMaximized();
  });

  ipcMain.handle("iridic:win:close", (e) => {
    BrowserWindow.fromWebContents(e.sender)?.close();
  });

  ipcMain.handle("iridic:win:setFullScreen", (e, flag: boolean) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return false;
    win.setFullScreen(Boolean(flag));
    return win.isFullScreen();
  });

  ipcMain.handle("iridic:win:setAlwaysOnTop", (e, flag: boolean) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return false;
    win.setAlwaysOnTop(Boolean(flag), "floating");
    broadcastWindowState(win);
    return win.isAlwaysOnTop();
  });

  ipcMain.handle("iridic:win:setOpacity", (e, opacity: number) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    win?.setOpacity(Math.max(0.25, Math.min(1.0, opacity)));
  });

  ipcMain.handle("iridic:win:setTitle", (e, title: string) => {
    BrowserWindow.fromWebContents(e.sender)?.setTitle(String(title));
  });

  ipcMain.handle("iridic:win:getState", (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    return win
      ? getWindowState(win)
      : {
          isMaximized: false,
          isFullScreen: false,
          isAlwaysOnTop: false,
          isFocused: true,
        };
  });

  // Native File Dialogs & Disk I/O
  ipcMain.handle(
    "iridic:fs:openDialog",
    async (e, options: OpenFileOptions = {}): Promise<OpenedFileResult[]> => {
      const win = BrowserWindow.fromWebContents(e.sender);
      const props: Array<"openFile" | "multiSelections"> = ["openFile"];
      if (options.multiple) props.push("multiSelections");

      const res = win
        ? await dialog.showOpenDialog(win, {
            title: options.title ?? "Open File",
            filters: options.filters,
            properties: props,
          })
        : await dialog.showOpenDialog({
            title: options.title ?? "Open File",
            filters: options.filters,
            properties: props,
          });

      if (res.canceled || res.filePaths.length === 0) return [];

      const out: OpenedFileResult[] = [];
      for (const fp of res.filePaths) {
        let content: string | undefined;
        if (options.readContent !== false) {
          if (options.encoding === "base64") {
            const buf = await fs.readFile(fp);
            content = buf.toString("base64");
          } else {
            content = await fs.readFile(fp, "utf8");
          }
        }
        out.push({ path: fp, name: path.basename(fp), content });
      }
      return out;
    }
  );

  ipcMain.handle(
    "iridic:fs:saveDialog",
    async (e, options: SaveFileOptions): Promise<string | null> => {
      const win = BrowserWindow.fromWebContents(e.sender);
      const res = win
        ? await dialog.showSaveDialog(win, {
            title: options.title ?? "Save File",
            defaultPath: options.defaultPath,
            filters: options.filters,
          })
        : await dialog.showSaveDialog({
            title: options.title ?? "Save File",
            defaultPath: options.defaultPath,
            filters: options.filters,
          });

      if (res.canceled || !res.filePath) return null;

      if (options.encoding === "base64" && typeof options.content === "string") {
        await fs.writeFile(res.filePath, Buffer.from(options.content, "base64"));
      } else {
        await fs.writeFile(res.filePath, String(options.content), "utf8");
      }
      return res.filePath;
    }
  );

  ipcMain.handle("iridic:fs:readText", async (_e, filePath: string) => {
    return fs.readFile(filePath, "utf8");
  });

  ipcMain.handle(
    "iridic:fs:writeText",
    async (_e, filePath: string, content: string) => {
      await fs.writeFile(filePath, content, "utf8");
    }
  );

  ipcMain.handle("iridic:shell:reveal", (_e, filePath: string) => {
    shell.showItemInFolder(filePath);
  });

  ipcMain.handle("iridic:shell:openExternal", async (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  // System Hardware & OS Telemetry
  ipcMain.handle("iridic:sys:telemetry", (): SystemTelemetry => {
    const cpus = os.cpus();
    return {
      runtime: "electron",
      platform: `${os.platform()} ${os.release()}`,
      arch: os.arch(),
      cpuModel: cpus[0]?.model?.trim() ?? "Unknown CPU",
      cpuCores: cpus.length,
      totalMemoryMB: Math.round(os.totalmem() / (1024 * 1024)),
      freeMemoryMB: Math.round(os.freemem() / (1024 * 1024)),
      electronVersion: process.versions.electron,
      chromeVersion: process.versions.chrome,
      nodeVersion: process.versions.node,
    };
  });

  // Clipboard, Notifications & Global Hotkeys
  ipcMain.handle("iridic:clipboard:read", () => clipboard.readText());
  ipcMain.handle("iridic:clipboard:write", (_e, text: string) => {
    clipboard.writeText(String(text));
  });

  ipcMain.handle(
    "iridic:sys:notify",
    (_e, options: DesktopNotificationOptions) => {
      if (Notification.isSupported()) {
        new Notification({
          title: options.title,
          body: options.body,
          silent: options.silent,
        }).show();
      }
    }
  );

  ipcMain.handle(
    "iridic:shortcut:register",
    (e, accelerator: string, id: string) => {
      const sender = e.sender;
      try {
        return globalShortcut.register(accelerator, () => {
          if (!sender.isDestroyed()) {
            sender.send("iridic:shortcut:fired", id);
          }
        });
      } catch {
        return false;
      }
    }
  );

  ipcMain.handle("iridic:shortcut:unregisterAll", () => {
    globalShortcut.unregisterAll();
  });
}

async function createDesktopWindow(): Promise<void> {
  const entryScript = process.env.IRIDIC_ENTRY || "demo_app";
  const devServerUrl = process.env.IRIDIC_DEV_URL;
  const targetUrl =
    devServerUrl ?? (await startEmbeddedAssetServer(entryScript));

  const preloadPath = path.join(DIST_DIR, "desktop", "electron_preload.js");

  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    frame: false,
    backgroundColor: "#030304",
    titleBarStyle: "hidden",
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.on("maximize", () => mainWindow && broadcastWindowState(mainWindow));
  mainWindow.on("unmaximize", () => mainWindow && broadcastWindowState(mainWindow));
  mainWindow.on("enter-full-screen", () => mainWindow && broadcastWindowState(mainWindow));
  mainWindow.on("leave-full-screen", () => mainWindow && broadcastWindowState(mainWindow));
  mainWindow.on("focus", () => mainWindow && broadcastWindowState(mainWindow));
  mainWindow.on("blur", () => mainWindow && broadcastWindowState(mainWindow));

  await mainWindow.loadURL(targetUrl);
}

app.whenReady().then(async () => {
  registerIpcHandlers();
  await createDesktopWindow();

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createDesktopWindow();
    }
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});