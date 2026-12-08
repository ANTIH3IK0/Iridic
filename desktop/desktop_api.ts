import { ReadonlySignal, signal } from "../ui/signals.js";

export interface DesktopFileFilter {
  name: string;
  extensions: string[];
}

export interface OpenFileOptions {
  title?: string;
  filters?: DesktopFileFilter[];
  multiple?: boolean;
  readContent?: boolean;
  encoding?: "utf8" | "base64";
}

export interface OpenedFileResult {
  path: string;
  name: string;
  content?: string;
}

export interface SaveFileOptions {
  title?: string;
  defaultPath?: string;
  filters?: DesktopFileFilter[];
  content: string | Uint8Array;
  encoding?: "utf8" | "base64";
}

export interface SystemTelemetry {
  runtime: "electron" | "web";
  platform: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  totalMemoryMB: number;
  freeMemoryMB: number;
  electronVersion?: string;
  chromeVersion?: string;
  nodeVersion?: string;
}

export interface DesktopNotificationOptions {
  title: string;
  body: string;
  silent?: boolean;
}

export interface WindowStateSnapshot {
  isMaximized: boolean;
  isFullScreen: boolean;
  isAlwaysOnTop: boolean;
  isFocused: boolean;
}

/**
 * Raw IPC surface injected by `desktop/electron_preload.ts` via `contextBridge`.
 */
export interface IridicElectronBridge {
  readonly isElectron: true;
  readonly platform: string;

  // Window management
  minimize(): Promise<void>;
  toggleMaximize(): Promise<boolean>;
  close(): Promise<void>;
  setFullScreen(flag: boolean): Promise<boolean>;
  setAlwaysOnTop(flag: boolean): Promise<boolean>;
  setWindowOpacity(opacity: number): Promise<void>;
  setTitle(title: string): Promise<void>;
  getWindowState(): Promise<WindowStateSnapshot>;
  onWindowStateChange(cb: (state: WindowStateSnapshot) => void): () => void;

  // Native File System & OS Shell
  openFileDialog(options?: OpenFileOptions): Promise<OpenedFileResult[]>;
  saveFileDialog(options: SaveFileOptions): Promise<string | null>;
  readTextFile(filePath: string): Promise<string>;
  writeTextFile(filePath: string, content: string): Promise<void>;
  revealInFolder(filePath: string): Promise<void>;
  openExternal(url: string): Promise<void>;

  // Hardware & System Telemetry
  getSystemTelemetry(): Promise<SystemTelemetry>;

  // Clipboard, Notifications & Global Shortcuts
  readClipboardText(): Promise<string>;
  writeClipboardText(text: string): Promise<void>;
  notify(options: DesktopNotificationOptions): Promise<void>;
  registerGlobalShortcut(accelerator: string, id: string): Promise<boolean>;
  unregisterAllShortcuts(): Promise<void>;
  onGlobalShortcut(cb: (id: string) => void): () => void;
}

declare global {
  interface Window {
    __IRIDIC_DESKTOP__?: IridicElectronBridge;
  }
}

function getBridge(): IridicElectronBridge | null {
  if (typeof window !== "undefined" && window.__IRIDIC_DESKTOP__?.isElectron) {
    return window.__IRIDIC_DESKTOP__;
  }
  return null;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export class IridicDesktopClient {
  private readonly _isDesktop = signal<boolean>(Boolean(getBridge()));
  private readonly _isMaximized = signal<boolean>(false);
  private readonly _isFullScreen = signal<boolean>(false);
  private readonly _isAlwaysOnTop = signal<boolean>(false);
  private readonly _isFocused = signal<boolean>(true);
  private readonly shortcutHandlers = new Map<string, () => void>();
  private initialized = false;

  public readonly isDesktop: ReadonlySignal<boolean> = this._isDesktop;
  public readonly isMaximized: ReadonlySignal<boolean> = this._isMaximized;
  public readonly isFullScreen: ReadonlySignal<boolean> = this._isFullScreen;
  public readonly isAlwaysOnTop: ReadonlySignal<boolean> = this._isAlwaysOnTop;
  public readonly isFocused: ReadonlySignal<boolean> = this._isFocused;

  constructor() {
    this.initListeners();
  }

  private initListeners(): void {
    if (this.initialized || typeof window === "undefined") return;
    this.initialized = true;

    const bridge = getBridge();
    if (bridge) {
      this._isDesktop.set(true);
      bridge.getWindowState().then((st) => this.applyWindowState(st)).catch(() => {});
      bridge.onWindowStateChange((st) => this.applyWindowState(st));
      bridge.onGlobalShortcut((id) => {
        this.shortcutHandlers.get(id)?.();
      });
    } else {
      document.addEventListener("fullscreenchange", () => {
        this._isFullScreen.set(Boolean(document.fullscreenElement));
        this._isMaximized.set(Boolean(document.fullscreenElement));
      });
      window.addEventListener("focus", () => this._isFocused.set(true));
      window.addEventListener("blur", () => this._isFocused.set(false));
    }
  }

  private applyWindowState(st: WindowStateSnapshot): void {
    this._isMaximized.set(st.isMaximized);
    this._isFullScreen.set(st.isFullScreen);
    this._isAlwaysOnTop.set(st.isAlwaysOnTop);
    this._isFocused.set(st.isFocused);
  }

  /* --------------------------------------------------------------------------
   * Window Chrome & Native Window Controls (Electron IPC + Web Fullscreen)
   * ------------------------------------------------------------------------ */

  public async minimize(): Promise<void> {
    const bridge = getBridge();
    if (bridge) {
      await bridge.minimize();
    }
  }

  public async toggleMaximize(): Promise<boolean> {
    const bridge = getBridge();
    if (bridge) {
      const next = await bridge.toggleMaximize();
      this._isMaximized.set(next);
      return next;
    }
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
      return true;
    } else {
      await document.exitFullscreen?.();
      return false;
    }
  }

  public async close(): Promise<void> {
    const bridge = getBridge();
    if (bridge) {
      await bridge.close();
      return;
    }
    window.close();
  }

  public async setFullScreen(flag: boolean): Promise<boolean> {
    const bridge = getBridge();
    if (bridge) {
      const next = await bridge.setFullScreen(flag);
      this._isFullScreen.set(next);
      return next;
    }
    if (flag && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
    } else if (!flag && document.fullscreenElement) {
      await document.exitFullscreen?.();
    }
    return Boolean(document.fullscreenElement);
  }

  public async toggleAlwaysOnTop(): Promise<boolean> {
    const next = !this._isAlwaysOnTop.peek();
    return this.setAlwaysOnTop(next);
  }

  public async setAlwaysOnTop(flag: boolean): Promise<boolean> {
    const bridge = getBridge();
    if (bridge) {
      const actual = await bridge.setAlwaysOnTop(flag);
      this._isAlwaysOnTop.set(actual);
      return actual;
    }
    this._isAlwaysOnTop.set(false);
    return false;
  }

  public async setWindowOpacity(opacity: number): Promise<void> {
    const clamped = Math.max(0.25, Math.min(1.0, opacity));
    const bridge = getBridge();
    if (bridge) {
      await bridge.setWindowOpacity(clamped);
    }
  }

  public async setTitle(title: string): Promise<void> {
    if (typeof document !== "undefined") {
      document.title = title;
    }
    const bridge = getBridge();
    if (bridge) {
      await bridge.setTitle(title);
    }
  }

  /* --------------------------------------------------------------------------
   * Native File Dialogs & Disk I/O (Electron IPC + Web File Picker/Download)
   * ------------------------------------------------------------------------ */

  public async openFileDialog(
    options: OpenFileOptions = {}
  ): Promise<OpenedFileResult[]> {
    const bridge = getBridge();
    if (bridge) {
      return bridge.openFileDialog(options);
    }

    // Browser Fallback via <input type="file">
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = Boolean(options.multiple);
      if (options.filters && options.filters.length > 0) {
        input.accept = options.filters
          .flatMap((f) => f.extensions.map((ext) => `.${ext.replace(/^\./, "")}`))
          .join(",");
      }
      input.onchange = async () => {
        const files = Array.from(input.files ?? []);
        const results: OpenedFileResult[] = [];
        for (const f of files) {
          let content: string | undefined;
          if (options.readContent !== false) {
            content = await f.text();
          }
          results.push({ path: f.name, name: f.name, content });
        }
        resolve(results);
      };
      input.click();
    });
  }

  public async saveFileDialog(
    options: SaveFileOptions
  ): Promise<string | null> {
    const bridge = getBridge();
    if (bridge) {
      const payload =
        options.content instanceof Uint8Array
          ? {
              ...options,
              content: uint8ToBase64(options.content),
              encoding: "base64" as const,
            }
          : options;
      return bridge.saveFileDialog(payload);
    }

    // Browser Fallback via Blob anchor download
    const blobPart: BlobPart =
      options.content instanceof Uint8Array
        ? new Uint8Array(options.content)
        : options.content;
    const blob = new Blob([blobPart], {
      type: "application/octet-stream",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = options.defaultPath ?? "iridic-export.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return a.download;
  }

  public async readTextFile(filePath: string): Promise<string> {
    const bridge = getBridge();
    if (!bridge) {
      throw new Error("[iridicDesktop] Direct path reads require Electron Desktop mode.");
    }
    return bridge.readTextFile(filePath);
  }

  public async writeTextFile(filePath: string, content: string): Promise<void> {
    const bridge = getBridge();
    if (!bridge) {
      throw new Error("[iridicDesktop] Direct path writes require Electron Desktop mode.");
    }
    return bridge.writeTextFile(filePath, content);
  }

  public async revealInFolder(filePath: string): Promise<void> {
    const bridge = getBridge();
    if (bridge) {
      await bridge.revealInFolder(filePath);
    }
  }

  public async openExternal(url: string): Promise<void> {
    const bridge = getBridge();
    if (bridge) {
      await bridge.openExternal(url);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  /* --------------------------------------------------------------------------
   * Hardware Telemetry, Clipboard, OS Notifications & Global Hotkeys
   * ------------------------------------------------------------------------ */

  public async getSystemTelemetry(): Promise<SystemTelemetry> {
    const bridge = getBridge();
    if (bridge) {
      return bridge.getSystemTelemetry();
    }

    const perfMem = (
      performance as Performance & {
        memory?: { jsHeapSizeLimit: number; usedJSHeapSize: number };
      }
    ).memory;

    const totalMB = perfMem
      ? Math.round(perfMem.jsHeapSizeLimit / (1024 * 1024))
      : 4096;
    const usedMB = perfMem
      ? Math.round(perfMem.usedJSHeapSize / (1024 * 1024))
      : 128;

    return {
      runtime: "web",
      platform: navigator.platform || "WebBrowser",
      arch: "wasm32-simd128",
      cpuModel: "Browser WebAssembly Sandbox",
      cpuCores: navigator.hardwareConcurrency || 4,
      totalMemoryMB: totalMB,
      freeMemoryMB: Math.max(0, totalMB - usedMB),
    };
  }

  public async writeClipboardText(text: string): Promise<void> {
    const bridge = getBridge();
    if (bridge) {
      await bridge.writeClipboardText(text);
      return;
    }
    await navigator.clipboard?.writeText(text);
  }

  public async readClipboardText(): Promise<string> {
    const bridge = getBridge();
    if (bridge) {
      return bridge.readClipboardText();
    }
    return (await navigator.clipboard?.readText()) ?? "";
  }

  public async notify(options: DesktopNotificationOptions): Promise<void> {
    const bridge = getBridge();
    if (bridge) {
      await bridge.notify(options);
      return;
    }
    if (typeof Notification !== "undefined") {
      if (Notification.permission === "granted") {
        new Notification(options.title, { body: options.body, silent: options.silent });
      } else if (Notification.permission !== "denied") {
        const perm = await Notification.requestPermission();
        if (perm === "granted") {
          new Notification(options.title, { body: options.body, silent: options.silent });
        }
      }
    }
  }

  public async registerGlobalShortcut(
    accelerator: string,
    handler: () => void
  ): Promise<boolean> {
    const id = `sc_${accelerator}`;
    this.shortcutHandlers.set(id, handler);
    const bridge = getBridge();
    if (bridge) {
      return bridge.registerGlobalShortcut(accelerator, id);
    }
    return false;
  }

  public async unregisterAllShortcuts(): Promise<void> {
    this.shortcutHandlers.clear();
    const bridge = getBridge();
    if (bridge) {
      await bridge.unregisterAllShortcuts();
    }
  }
}

export const iridicDesktop = new IridicDesktopClient();