const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("IslandBridge", {
  setIgnoreMouse: (ignore) => {
    try {
      ipcRenderer.send("island:set-ignore-mouse", Boolean(ignore));
    } catch {}
  },
  sendAction: (action, payload) => {
    try {
      ipcRenderer.send("island:action", { action, payload });
    } catch {}
  },
  focusApp: () => {
    try {
      ipcRenderer.send("island:focus-app");
    } catch {}
  },
  changePosition: (pos) => {
    try {
      ipcRenderer.send("brnsic:island-position", pos);
    } catch {}
  },
  onState: (callback) => {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, state) => {
      try {
        callback(state);
      } catch {}
    };
    ipcRenderer.on("island:state", listener);
    return () => {
      ipcRenderer.removeListener("island:state", listener);
    };
  },
  onPosition: (callback) => {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, pos) => {
      try {
        callback(pos);
      } catch {}
    };
    ipcRenderer.on("island:position", listener);
    return () => {
      ipcRenderer.removeListener("island:position", listener);
    };
  }
});
