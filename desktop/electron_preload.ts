import { contextBridge, ipcRenderer } from "electron";
import type {
  DesktopNotificationOptions,
  IridicElectronBridge,
  OpenFileOptions,
  SaveFileOptions,
  WindowStateSnapshot,
} from "./desktop_api.js";

const desktopBridge: IridicElectronBridge = {
  isElectron: true,
  platform: process.platform,

  // Window Controls
  minimize: () => ipcRenderer.invoke("iridic:win:minimize"),
  toggleMaximize: () => ipcRenderer.invoke("iridic:win:toggleMaximize"),
  close: () => ipcRenderer.invoke("iridic:win:close"),
  setFullScreen: (flag: boolean) =>
    ipcRenderer.invoke("iridic:win:setFullScreen", flag),
  setAlwaysOnTop: (flag: boolean) =>
    ipcRenderer.invoke("iridic:win:setAlwaysOnTop", flag),
  setWindowOpacity: (opacity: number) =>
    ipcRenderer.invoke("iridic:win:setOpacity", opacity),
  setTitle: (title: string) => ipcRenderer.invoke("iridic:win:setTitle", title),
  getWindowState: () => ipcRenderer.invoke("iridic:win:getState"),
  onWindowStateChange: (cb: (state: WindowStateSnapshot) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: WindowStateSnapshot) => {
      cb(state);
    };
    ipcRenderer.on("iridic:win:stateChanged", listener);
    return () => ipcRenderer.removeListener("iridic:win:stateChanged", listener);
  },

  // File System & OS Shell
  openFileDialog: (options?: OpenFileOptions) =>
    ipcRenderer.invoke("iridic:fs:openDialog", options),
  saveFileDialog: (options: SaveFileOptions) =>
    ipcRenderer.invoke("iridic:fs:saveDialog", options),
  readTextFile: (filePath: string) =>
    ipcRenderer.invoke("iridic:fs:readText", filePath),
  writeTextFile: (filePath: string, content: string) =>
    ipcRenderer.invoke("iridic:fs:writeText", filePath, content),
  revealInFolder: (filePath: string) =>
    ipcRenderer.invoke("iridic:shell:reveal", filePath),
  openExternal: (url: string) =>
    ipcRenderer.invoke("iridic:shell:openExternal", url),

  // System Telemetry
  getSystemTelemetry: () => ipcRenderer.invoke("iridic:sys:telemetry"),

  // Clipboard, Notifications & Global Shortcuts
  readClipboardText: () => ipcRenderer.invoke("iridic:clipboard:read"),
  writeClipboardText: (text: string) =>
    ipcRenderer.invoke("iridic:clipboard:write", text),
  notify: (options: DesktopNotificationOptions) =>
    ipcRenderer.invoke("iridic:sys:notify", options),
  registerGlobalShortcut: (accelerator: string, id: string) =>
    ipcRenderer.invoke("iridic:shortcut:register", accelerator, id),
  unregisterAllShortcuts: () =>
    ipcRenderer.invoke("iridic:shortcut:unregisterAll"),
  onGlobalShortcut: (cb: (id: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, id: string) => cb(id);
    ipcRenderer.on("iridic:shortcut:fired", listener);
    return () => ipcRenderer.removeListener("iridic:shortcut:fired", listener);
  },
};

contextBridge.exposeInMainWorld("__IRIDIC_DESKTOP__", desktopBridge);