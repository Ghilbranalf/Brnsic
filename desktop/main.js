const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  Tray,
  screen,
  shell,
  session,
  nativeImage
} = require("electron");
const fs = require("fs");
const path = require("path");

const BRNSIC_URL = "https://brnsic.vercel.app";
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// Bounding box for the transparent frameless Dynamic Island overlay (100% click-through outside capsule!)
const ISLAND_WIN_WIDTH = 424;
const ISLAND_WIN_HEIGHT = 232;
const ISLAND_TOP_MARGIN = 6;

let mainWindow = null;
let islandWindow = null;
let tray = null;
let isQuitting = false;
let pendingDeepLinkUrl = null;
let islandIgnoreMouse = true;

let settings = {
  enabled: true,
  position: "center" // "left" | "center" | "right"
};

let latestState = {
  active: false,
  id: "",
  title: "",
  artist: "",
  cover: "",
  isPlaying: false,
  isLoading: false,
  isLiked: false,
  currentTime: 0,
  duration: 210
};

function getSettingsPath() {
  return path.join(app.getPath("userData"), "brnsic-desktop-settings.json");
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(getSettingsPath(), "utf8");
    const parsed = JSON.parse(raw);
    if (typeof parsed.enabled === "boolean") settings.enabled = parsed.enabled;
    if (parsed.position === "left" || parsed.position === "center" || parsed.position === "right") {
      settings.position = parsed.position;
    }
  } catch {}
}

function saveSettings() {
  try {
    fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), "utf8");
  } catch {}
}

function extractProtocolUrl(argv) {
  if (!Array.isArray(argv)) return null;
  return argv.find((arg) => typeof arg === "string" && arg.startsWith("brnsic://")) || null;
}

function handleDeepLink(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "brnsic:") return;
    const qs = parsed.searchParams.toString();
    const targetUrl = qs ? `${BRNSIC_URL}/?${qs}` : BRNSIC_URL;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadURL(targetUrl);
      restoreMainWindow();
    } else {
      pendingDeepLinkUrl = targetUrl;
    }
  } catch {}
}

function restoreMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function computeIslandBounds() {
  const display = screen.getPrimaryDisplay();
  const area = display.bounds || display.workArea;
  const sideMargin = 14;
  let x = Math.round(area.x + (area.width - ISLAND_WIN_WIDTH) / 2);
  if (settings.position === "left") {
    x = Math.round(area.x + sideMargin);
  } else if (settings.position === "right") {
    x = Math.round(area.x + area.width - ISLAND_WIN_WIDTH - sideMargin);
  }
  const y = Math.round(area.y + ISLAND_TOP_MARGIN);
  return { x, y, width: ISLAND_WIN_WIDTH, height: ISLAND_WIN_HEIGHT };
}

function positionIslandWindow() {
  if (!islandWindow || islandWindow.isDestroyed()) return;
  const bounds = computeIslandBounds();
  try {
    // Use setPosition (not setBounds) so transparent non-resizable windows never shrink on Windows 125%/150% DPI scaling
    islandWindow.setPosition(bounds.x, bounds.y, false);
    islandWindow.webContents.send("island:position", settings.position);
  } catch {}
}

function ensureIslandOnTop() {
  if (!islandWindow || islandWindow.isDestroyed()) return;
  if (!settings.enabled || !latestState.active) return;
  const hasTrack = Boolean(latestState.title && latestState.title.trim().length > 0);
  if (!hasTrack) return;
  positionIslandWindow();
  try {
    if (!islandWindow.isVisible()) {
      // showInactive NEVER steals focus from games, Word, Chrome, or VS Code!
      islandWindow.showInactive();
    }
    islandWindow.setAlwaysOnTop(true, "screen-saver");
    islandWindow.moveTop();
  } catch {}
}

function syncIslandVisibility() {
  if (!islandWindow || islandWindow.isDestroyed()) return;
  const hasTrack = Boolean(latestState.title && latestState.title.trim().length > 0);
  const shouldShow = settings.enabled && Boolean(latestState.active) && hasTrack;

  if (shouldShow) {
    ensureIslandOnTop();
  } else if (islandWindow.isVisible()) {
    islandWindow.hide();
  }
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const nowPlayingLabel = latestState.title
    ? `${latestState.isPlaying ? "▶" : "⏸"} ${latestState.title.slice(0, 34)}`
    : "Brnsic Music Desktop";

  tray.setToolTip(
    latestState.title
      ? `Brnsic — ${latestState.title}${latestState.artist ? ` (${latestState.artist})` : ""}`
      : "Brnsic Music Desktop"
  );

  const menu = Menu.buildFromTemplate([
    { label: nowPlayingLabel, enabled: false },
    { type: "separator" },
    {
      label: "Buka Brnsic",
      click: () => restoreMainWindow()
    },
    {
      label: latestState.isPlaying ? "Jeda Lagu" : "Putar Lagu",
      enabled: Boolean(latestState.title),
      click: () => forwardActionToMain("togglePlay")
    },
    {
      label: "Lagu Berikutnya",
      enabled: Boolean(latestState.title),
      click: () => forwardActionToMain("next")
    },
    {
      label: "Lagu Sebelumnya",
      enabled: Boolean(latestState.title),
      click: () => forwardActionToMain("prev")
    },
    { type: "separator" },
    {
      label: "Dynamic Island di Desktop",
      type: "checkbox",
      checked: settings.enabled,
      click: (item) => {
        settings.enabled = item.checked;
        saveSettings();
        syncIslandVisibility();
        if (settings.enabled && islandWindow && !islandWindow.isDestroyed() && latestState.title) {
          positionIslandWindow();
          islandWindow.showInactive();
        } else if (!settings.enabled && islandWindow && !islandWindow.isDestroyed()) {
          islandWindow.hide();
        }
        updateTrayMenu();
      }
    },
    {
      label: "Posisi Dynamic Island",
      submenu: [
        {
          label: "Kiri Atas",
          type: "radio",
          checked: settings.position === "left",
          click: () => setIslandPosition("left")
        },
        {
          label: "Tengah Atas (iPhone)",
          type: "radio",
          checked: settings.position === "center",
          click: () => setIslandPosition("center")
        },
        {
          label: "Kanan Atas",
          type: "radio",
          checked: settings.position === "right",
          click: () => setIslandPosition("right")
        }
      ]
    },
    { type: "separator" },
    {
      label: "Keluar Brnsic",
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(menu);
}

function setIslandPosition(pos) {
  if (pos !== "left" && pos !== "center" && pos !== "right") return;
  settings.position = pos;
  saveSettings();
  positionIslandWindow();
  updateTrayMenu();
  forwardActionToMain("changePosition", pos);
}

function forwardActionToMain(action, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    mainWindow.webContents.send("brnsic:desktop-action", action, payload);
  } catch {}
}

function createIslandWindow() {
  if (islandWindow && !islandWindow.isDestroyed()) return;

  // Allow cross-origin cover image color extraction cleanly inside island overlay partition
  const islandSession = session.fromPartition("persist:brnsic-island");
  islandSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...(details.responseHeaders || {}) };
    const resourceType = details.resourceType;
    if (resourceType === "image") {
      delete headers["access-control-allow-origin"];
      delete headers["Access-Control-Allow-Origin"];
      headers["Access-Control-Allow-Origin"] = ["*"];
    }
    callback({ responseHeaders: headers });
  });

  const bounds = computeIslandBounds();
  islandWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    type: process.platform === "win32" ? "toolbar" : undefined,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload-island.js"),
      partition: "persist:brnsic-island",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  islandWindow.setMenuBarVisibility(false);
  try {
    islandWindow.setAlwaysOnTop(true, "screen-saver");
    islandWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    islandWindow.setIgnoreMouseEvents(true, { forward: true });
    islandIgnoreMouse = true;
  } catch {}

  islandWindow.loadFile(path.join(__dirname, "island.html"));

  islandWindow.webContents.on("did-finish-load", () => {
    if (!islandWindow || islandWindow.isDestroyed()) return;
    islandWindow.webContents.send("island:position", settings.position);
    islandWindow.webContents.send("island:state", latestState);
    syncIslandVisibility();
  });

  islandWindow.on("closed", () => {
    islandWindow = null;
  });
}

function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) return;

  const iconPath = path.join(__dirname, "assets", "icon.png");

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: "#000000",
    title: "Brnsic",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload-main.js"),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false // Keep audio & lyrics timer silky smooth even when minimized to tray!
    }
  });

  mainWindow.webContents.setUserAgent(CHROME_UA);

  // Route external links & Google OAuth cleanly to user's system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  const startUrl = pendingDeepLinkUrl || BRNSIC_URL;
  pendingDeepLinkUrl = null;
  mainWindow.loadURL(startUrl);

  // Keep frameless Dynamic Island floating smoothly on Desktop whenever main window minimizes or hides to tray
  mainWindow.on("minimize", () => {
    setTimeout(() => ensureIslandOnTop(), 120);
  });

  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      setTimeout(() => ensureIslandOnTop(), 120);
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function createTray() {
  if (tray && !tray.isDestroyed()) return;
  const iconPath = path.join(__dirname, "assets", "icon.png");
  const trayIcon = fs.existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty();

  tray = new Tray(trayIcon);
  tray.on("click", () => restoreMainWindow());
  tray.on("double-click", () => restoreMainWindow());
  updateTrayMenu();
}

// IPC wiring
ipcMain.on("brnsic:playback-state", (_event, payload) => {
  if (!payload || typeof payload !== "object") return;
  const prevTitle = latestState.title;
  const prevPlaying = latestState.isPlaying;
  latestState = {
    ...latestState,
    ...payload
  };

  if (islandWindow && !islandWindow.isDestroyed()) {
    islandWindow.webContents.send("island:state", latestState);
  }
  syncIslandVisibility();

  if (prevTitle !== latestState.title || prevPlaying !== latestState.isPlaying) {
    updateTrayMenu();
  }
});

ipcMain.on("brnsic:island-enabled", (_event, enabled) => {
  settings.enabled = Boolean(enabled);
  saveSettings();
  if (settings.enabled && latestState.title && islandWindow && !islandWindow.isDestroyed()) {
    positionIslandWindow();
    islandWindow.showInactive();
  } else if (!settings.enabled && islandWindow && !islandWindow.isDestroyed()) {
    islandWindow.hide();
  }
  updateTrayMenu();
});

ipcMain.on("brnsic:island-position", (_event, pos) => {
  setIslandPosition(pos);
});

ipcMain.on("brnsic:island-restore", () => {
  settings.enabled = true;
  saveSettings();
  if (islandWindow && !islandWindow.isDestroyed()) {
    positionIslandWindow();
    islandWindow.showInactive();
  }
  updateTrayMenu();
});

ipcMain.on("brnsic:open-external-auth", (_event, url) => {
  if (typeof url === "string" && (url.startsWith("https://") || url.startsWith("http://"))) {
    shell.openExternal(url);
  }
});

ipcMain.on("island:set-ignore-mouse", (_event, ignore) => {
  if (!islandWindow || islandWindow.isDestroyed()) return;
  const next = Boolean(ignore);
  if (next === islandIgnoreMouse) return;
  islandIgnoreMouse = next;
  try {
    if (next) {
      islandWindow.setIgnoreMouseEvents(true, { forward: true });
    } else {
      islandWindow.setIgnoreMouseEvents(false);
    }
  } catch {}
});

ipcMain.on("island:action", (_event, data) => {
  if (!data || !data.action) return;
  if (data.action === "focusApp") {
    restoreMainWindow();
    return;
  }
  forwardActionToMain(data.action, data.payload);
});

ipcMain.on("island:focus-app", () => {
  restoreMainWindow();
});

// Single-instance lock + brnsic:// protocol support on Windows
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  // Register brnsic:// custom protocol handler for seamless Web-to-Desktop auto-login
  try {
    if (process.defaultApp && process.argv.length >= 2) {
      app.setAsDefaultProtocolClient("brnsic", process.execPath, [path.resolve(process.argv[1])]);
    } else {
      app.setAsDefaultProtocolClient("brnsic");
    }
  } catch {}

  app.on("second-instance", (_event, argv) => {
    const deepUrl = extractProtocolUrl(argv);
    if (deepUrl) {
      handleDeepLink(deepUrl);
    } else {
      restoreMainWindow();
    }
  });

  app.whenReady().then(() => {
    loadSettings();

    const initialDeepUrl = extractProtocolUrl(process.argv);
    if (initialDeepUrl) {
      handleDeepLink(initialDeepUrl);
    }

    createTray();
    createIslandWindow();
    createMainWindow();

    screen.on("display-metrics-changed", () => positionIslandWindow());
    screen.on("display-added", () => positionIslandWindow());
    screen.on("display-removed", () => positionIslandWindow());
  });

  app.on("before-quit", () => {
    isQuitting = true;
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.destroy();
    }
  });

  app.on("window-all-closed", () => {
    if (isQuitting) {
      app.quit();
    }
  });
}
