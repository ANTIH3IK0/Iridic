import { contextBridge, ipcRenderer } from "electron";
const desktopBridge = {
    isElectron: true,
    platform: process.platform,
    // Window Controls
    minimize: () => ipcRenderer.invoke("iridic:win:minimize"),
    toggleMaximize: () => ipcRenderer.invoke("iridic:win:toggleMaximize"),
    close: () => ipcRenderer.invoke("iridic:win:close"),
    setFullScreen: (flag) => ipcRenderer.invoke("iridic:win:setFullScreen", flag),
    setAlwaysOnTop: (flag) => ipcRenderer.invoke("iridic:win:setAlwaysOnTop", flag),
    setWindowOpacity: (opacity) => ipcRenderer.invoke("iridic:win:setOpacity", opacity),
    setTitle: (title) => ipcRenderer.invoke("iridic:win:setTitle", title),
    getWindowState: () => ipcRenderer.invoke("iridic:win:getState"),
    onWindowStateChange: (cb) => {
        const listener = (_event, state) => {
            cb(state);
        };
        ipcRenderer.on("iridic:win:stateChanged", listener);
        return () => ipcRenderer.removeListener("iridic:win:stateChanged", listener);
    },
    // File System & OS Shell
    openFileDialog: (options) => ipcRenderer.invoke("iridic:fs:openDialog", options),
    saveFileDialog: (options) => ipcRenderer.invoke("iridic:fs:saveDialog", options),
    readTextFile: (filePath) => ipcRenderer.invoke("iridic:fs:readText", filePath),
    writeTextFile: (filePath, content) => ipcRenderer.invoke("iridic:fs:writeText", filePath, content),
    revealInFolder: (filePath) => ipcRenderer.invoke("iridic:shell:reveal", filePath),
    openExternal: (url) => ipcRenderer.invoke("iridic:shell:openExternal", url),
    // System Telemetry
    getSystemTelemetry: () => ipcRenderer.invoke("iridic:sys:telemetry"),
    // Clipboard, Notifications & Global Shortcuts
    readClipboardText: () => ipcRenderer.invoke("iridic:clipboard:read"),
    writeClipboardText: (text) => ipcRenderer.invoke("iridic:clipboard:write", text),
    notify: (options) => ipcRenderer.invoke("iridic:sys:notify", options),
    registerGlobalShortcut: (accelerator, id) => ipcRenderer.invoke("iridic:shortcut:register", accelerator, id),
    unregisterAllShortcuts: () => ipcRenderer.invoke("iridic:shortcut:unregisterAll"),
    onGlobalShortcut: (cb) => {
        const listener = (_event, id) => cb(id);
        ipcRenderer.on("iridic:shortcut:fired", listener);
        return () => ipcRenderer.removeListener("iridic:shortcut:fired", listener);
    },
};
contextBridge.exposeInMainWorld("__IRIDIC_DESKTOP__", desktopBridge);
