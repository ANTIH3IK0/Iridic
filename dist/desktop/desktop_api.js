import { signal } from "../ui/signals.js";
function getBridge() {
    if (typeof window !== "undefined" && window.__IRIDIC_DESKTOP__?.isElectron) {
        return window.__IRIDIC_DESKTOP__;
    }
    return null;
}
function uint8ToBase64(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}
export class IridicDesktopClient {
    _isDesktop = signal(Boolean(getBridge()));
    _isMaximized = signal(false);
    _isFullScreen = signal(false);
    _isAlwaysOnTop = signal(false);
    _isFocused = signal(true);
    shortcutHandlers = new Map();
    initialized = false;
    isDesktop = this._isDesktop;
    isMaximized = this._isMaximized;
    isFullScreen = this._isFullScreen;
    isAlwaysOnTop = this._isAlwaysOnTop;
    isFocused = this._isFocused;
    constructor() {
        this.initListeners();
    }
    initListeners() {
        if (this.initialized || typeof window === "undefined")
            return;
        this.initialized = true;
        const bridge = getBridge();
        if (bridge) {
            this._isDesktop.set(true);
            bridge.getWindowState().then((st) => this.applyWindowState(st)).catch(() => { });
            bridge.onWindowStateChange((st) => this.applyWindowState(st));
            bridge.onGlobalShortcut((id) => {
                this.shortcutHandlers.get(id)?.();
            });
        }
        else {
            document.addEventListener("fullscreenchange", () => {
                this._isFullScreen.set(Boolean(document.fullscreenElement));
                this._isMaximized.set(Boolean(document.fullscreenElement));
            });
            window.addEventListener("focus", () => this._isFocused.set(true));
            window.addEventListener("blur", () => this._isFocused.set(false));
        }
    }
    applyWindowState(st) {
        this._isMaximized.set(st.isMaximized);
        this._isFullScreen.set(st.isFullScreen);
        this._isAlwaysOnTop.set(st.isAlwaysOnTop);
        this._isFocused.set(st.isFocused);
    }
    /* --------------------------------------------------------------------------
     * Window Chrome & Native Window Controls (Electron IPC + Web Fullscreen)
     * ------------------------------------------------------------------------ */
    async minimize() {
        const bridge = getBridge();
        if (bridge) {
            await bridge.minimize();
        }
    }
    async toggleMaximize() {
        const bridge = getBridge();
        if (bridge) {
            const next = await bridge.toggleMaximize();
            this._isMaximized.set(next);
            return next;
        }
        if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen?.();
            return true;
        }
        else {
            await document.exitFullscreen?.();
            return false;
        }
    }
    async close() {
        const bridge = getBridge();
        if (bridge) {
            await bridge.close();
            return;
        }
        window.close();
    }
    async setFullScreen(flag) {
        const bridge = getBridge();
        if (bridge) {
            const next = await bridge.setFullScreen(flag);
            this._isFullScreen.set(next);
            return next;
        }
        if (flag && !document.fullscreenElement) {
            await document.documentElement.requestFullscreen?.();
        }
        else if (!flag && document.fullscreenElement) {
            await document.exitFullscreen?.();
        }
        return Boolean(document.fullscreenElement);
    }
    async toggleAlwaysOnTop() {
        const next = !this._isAlwaysOnTop.peek();
        return this.setAlwaysOnTop(next);
    }
    async setAlwaysOnTop(flag) {
        const bridge = getBridge();
        if (bridge) {
            const actual = await bridge.setAlwaysOnTop(flag);
            this._isAlwaysOnTop.set(actual);
            return actual;
        }
        this._isAlwaysOnTop.set(false);
        return false;
    }
    async setWindowOpacity(opacity) {
        const clamped = Math.max(0.25, Math.min(1.0, opacity));
        const bridge = getBridge();
        if (bridge) {
            await bridge.setWindowOpacity(clamped);
        }
    }
    async setTitle(title) {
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
    async openFileDialog(options = {}) {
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
                const results = [];
                for (const f of files) {
                    let content;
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
    async saveFileDialog(options) {
        const bridge = getBridge();
        if (bridge) {
            const payload = options.content instanceof Uint8Array
                ? {
                    ...options,
                    content: uint8ToBase64(options.content),
                    encoding: "base64",
                }
                : options;
            return bridge.saveFileDialog(payload);
        }
        // Browser Fallback via Blob anchor download
        const blobPart = options.content instanceof Uint8Array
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
    async readTextFile(filePath) {
        const bridge = getBridge();
        if (!bridge) {
            throw new Error("[iridicDesktop] Direct path reads require Electron Desktop mode.");
        }
        return bridge.readTextFile(filePath);
    }
    async writeTextFile(filePath, content) {
        const bridge = getBridge();
        if (!bridge) {
            throw new Error("[iridicDesktop] Direct path writes require Electron Desktop mode.");
        }
        return bridge.writeTextFile(filePath, content);
    }
    async revealInFolder(filePath) {
        const bridge = getBridge();
        if (bridge) {
            await bridge.revealInFolder(filePath);
        }
    }
    async openExternal(url) {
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
    async getSystemTelemetry() {
        const bridge = getBridge();
        if (bridge) {
            return bridge.getSystemTelemetry();
        }
        const perfMem = performance.memory;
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
    async writeClipboardText(text) {
        const bridge = getBridge();
        if (bridge) {
            await bridge.writeClipboardText(text);
            return;
        }
        await navigator.clipboard?.writeText(text);
    }
    async readClipboardText() {
        const bridge = getBridge();
        if (bridge) {
            return bridge.readClipboardText();
        }
        return (await navigator.clipboard?.readText()) ?? "";
    }
    async notify(options) {
        const bridge = getBridge();
        if (bridge) {
            await bridge.notify(options);
            return;
        }
        if (typeof Notification !== "undefined") {
            if (Notification.permission === "granted") {
                new Notification(options.title, { body: options.body, silent: options.silent });
            }
            else if (Notification.permission !== "denied") {
                const perm = await Notification.requestPermission();
                if (perm === "granted") {
                    new Notification(options.title, { body: options.body, silent: options.silent });
                }
            }
        }
    }
    async registerGlobalShortcut(accelerator, handler) {
        const id = `sc_${accelerator}`;
        this.shortcutHandlers.set(id, handler);
        const bridge = getBridge();
        if (bridge) {
            return bridge.registerGlobalShortcut(accelerator, id);
        }
        return false;
    }
    async unregisterAllShortcuts() {
        this.shortcutHandlers.clear();
        const bridge = getBridge();
        if (bridge) {
            await bridge.unregisterAllShortcuts();
        }
    }
}
export const iridicDesktop = new IridicDesktopClient();
