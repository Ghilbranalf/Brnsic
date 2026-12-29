const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("BrnsicDesktop", {
  isDesktop: true,
  platform: process.platform,
  version: "1.0.0",
  updateState: (payload) => {
    try {
      ipcRenderer.send("brnsic:playback-state", payload);
    } catch {}
  },
  setDynamicIslandEnabled: (enabled) => {
    try {
      ipcRenderer.send("brnsic:island-enabled", Boolean(enabled));
    } catch {}
  },
  setDynamicIslandPosition: (position) => {
    try {
      ipcRenderer.send("brnsic:island-position", String(position || "center"));
    } catch {}
  },
  restoreDynamicIsland: () => {
    try {
      ipcRenderer.send("brnsic:island-restore");
    } catch {}
  },
  openExternalAuth: (url) => {
    try {
      ipcRenderer.send("brnsic:open-external-auth", String(url || ""));
    } catch {}
  },
  onAction: (callback) => {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, action, payload) => {
      try {
        callback(action, payload);
      } catch {}
    };
    ipcRenderer.on("brnsic:desktop-action", listener);
    return () => {
      ipcRenderer.removeListener("brnsic:desktop-action", listener);
    };
  }
});
