import { ReadonlySignal } from "../ui/signals.js";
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
    minimize(): Promise<void>;
    toggleMaximize(): Promise<boolean>;
    close(): Promise<void>;
    setFullScreen(flag: boolean): Promise<boolean>;
    setAlwaysOnTop(flag: boolean): Promise<boolean>;
    setWindowOpacity(opacity: number): Promise<void>;
    setTitle(title: string): Promise<void>;
    getWindowState(): Promise<WindowStateSnapshot>;
    onWindowStateChange(cb: (state: WindowStateSnapshot) => void): () => void;
    openFileDialog(options?: OpenFileOptions): Promise<OpenedFileResult[]>;
    saveFileDialog(options: SaveFileOptions): Promise<string | null>;
    readTextFile(filePath: string): Promise<string>;
    writeTextFile(filePath: string, content: string): Promise<void>;
    revealInFolder(filePath: string): Promise<void>;
    openExternal(url: string): Promise<void>;
    getSystemTelemetry(): Promise<SystemTelemetry>;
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
export declare class IridicDesktopClient {
    private readonly _isDesktop;
    private readonly _isMaximized;
    private readonly _isFullScreen;
    private readonly _isAlwaysOnTop;
    private readonly _isFocused;
    private readonly shortcutHandlers;
    private initialized;
    readonly isDesktop: ReadonlySignal<boolean>;
    readonly isMaximized: ReadonlySignal<boolean>;
    readonly isFullScreen: ReadonlySignal<boolean>;
    readonly isAlwaysOnTop: ReadonlySignal<boolean>;
    readonly isFocused: ReadonlySignal<boolean>;
    constructor();
    private initListeners;
    private applyWindowState;
    minimize(): Promise<void>;
    toggleMaximize(): Promise<boolean>;
    close(): Promise<void>;
    setFullScreen(flag: boolean): Promise<boolean>;
    toggleAlwaysOnTop(): Promise<boolean>;
    setAlwaysOnTop(flag: boolean): Promise<boolean>;
    setWindowOpacity(opacity: number): Promise<void>;
    setTitle(title: string): Promise<void>;
    openFileDialog(options?: OpenFileOptions): Promise<OpenedFileResult[]>;
    saveFileDialog(options: SaveFileOptions): Promise<string | null>;
    readTextFile(filePath: string): Promise<string>;
    writeTextFile(filePath: string, content: string): Promise<void>;
    revealInFolder(filePath: string): Promise<void>;
    openExternal(url: string): Promise<void>;
    getSystemTelemetry(): Promise<SystemTelemetry>;
    writeClipboardText(text: string): Promise<void>;
    readClipboardText(): Promise<string>;
    notify(options: DesktopNotificationOptions): Promise<void>;
    registerGlobalShortcut(accelerator: string, handler: () => void): Promise<boolean>;
    unregisterAllShortcuts(): Promise<void>;
}
export declare const iridicDesktop: IridicDesktopClient;
