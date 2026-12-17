const path = require('path');
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const {
  DEFAULT_WIDTH,
  DEFAULT_HEIGHT,
  clampToVisibleDisplay,
  loadPetPosition,
  savePetPosition,
} = require('./windowState');
const { createTrayManager } = require('./trayManager');

const CONTROLS_WIDTH = 290;
const CONTROLS_HEIGHT = 176;
const CONTROLS_GAP = 8;

let petWindow = null;
let controlsWindow = null;
let trayManager = null;
let dragOffset = null;
let appMode = 'visible'; // 'visible' | 'hidden' | 'sleeping'
let isQuitting = false;

function loadRendererView(win, viewName) {
  const isDev = process.argv.includes('--dev') || Boolean(process.env.VITE_DEV_SERVER_URL);
  if (isDev) {
    const baseUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    win.loadURL(`${baseUrl}?view=${viewName}`);
  } else {
    const distPath = path.join(__dirname, '..', 'dist', 'index.html');
    win.loadFile(distPath, { query: { view: viewName } });
  }
}

function getControlsPositionForPet(petBounds) {
  const centerX = Math.round(petBounds.x + petBounds.width / 2);
  const centerY = Math.round(petBounds.y + petBounds.height / 2);
  const display = screen.getDisplayNearestPoint({ x: centerX, y: centerY });
  const area = display.workArea;

  // Center horizontally above the pet, or below if not enough space above
  let x = Math.round(petBounds.x + petBounds.width / 2 - CONTROLS_WIDTH / 2);
  let y = petBounds.y - CONTROLS_HEIGHT - CONTROLS_GAP;

  if (y < area.y) {
    y = petBounds.y + petBounds.height + CONTROLS_GAP;
  }

  return clampToVisibleDisplay(x, y, CONTROLS_WIDTH, CONTROLS_HEIGHT);
}

function positionControlsWindow() {
  if (!petWindow || petWindow.isDestroyed() || !controlsWindow || controlsWindow.isDestroyed()) {
    return;
  }
  const petBounds = petWindow.getBounds();
  const pos = getControlsPositionForPet(petBounds);
  controlsWindow.setBounds({
    x: pos.x,
    y: pos.y,
    width: CONTROLS_WIDTH,
    height: CONTROLS_HEIGHT,
  });
}

function createPetWindow() {
  const { x, y } = loadPetPosition(DEFAULT_WIDTH, DEFAULT_HEIGHT);

  petWindow = new BrowserWindow({
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    x,
    y,
    show: false,
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  petWindow.setAlwaysOnTop(true, 'floating');

  petWindow.once('ready-to-show', () => {
    if (petWindow && !petWindow.isDestroyed() && appMode === 'visible') {
      petWindow.show();
    }
  });

  loadRendererView(petWindow, 'pet');

  petWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      setAppMode('hidden');
    }
  });

  petWindow.on('closed', () => {
    dragOffset = null;
    petWindow = null;
  });
}

function createControlsWindow() {
  const petBounds = petWindow ? petWindow.getBounds() : { x: 100, y: 100, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  const pos = getControlsPositionForPet(petBounds);

  controlsWindow = new BrowserWindow({
    width: CONTROLS_WIDTH,
    height: CONTROLS_HEIGHT,
    x: pos.x,
    y: pos.y,
    show: false,
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  controlsWindow.setAlwaysOnTop(true, 'floating');
  loadRendererView(controlsWindow, 'controls');

  controlsWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      controlsWindow.hide();
    }
  });

  controlsWindow.on('closed', () => {
    controlsWindow = null;
  });
}

function broadcastMode(mode) {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send('app:mode-changed', mode);
  }
  if (controlsWindow && !controlsWindow.isDestroyed()) {
    controlsWindow.webContents.send('app:mode-changed', mode);
  }
}

function setAppMode(nextMode) {
  if (nextMode !== 'visible' && nextMode !== 'hidden' && nextMode !== 'sleeping') return;
  appMode = nextMode;

  if (nextMode === 'visible') {
    if (petWindow && !petWindow.isDestroyed()) {
      ensurePetInsideBounds();
      petWindow.show();
    }
  } else {
    // Both 'hidden' and 'sleeping' hide pet & controls
    if (controlsWindow && !controlsWindow.isDestroyed() && controlsWindow.isVisible()) {
      controlsWindow.hide();
    }
    if (petWindow && !petWindow.isDestroyed() && petWindow.isVisible()) {
      petWindow.hide();
    }
  }

  broadcastMode(appMode);
  trayManager?.updateMenu();
}

function toggleControls() {
  if (appMode !== 'visible') return;
  if (!controlsWindow || controlsWindow.isDestroyed()) {
    createControlsWindow();
  }
  if (controlsWindow.isVisible()) {
    controlsWindow.hide();
  } else {
    positionControlsWindow();
    controlsWindow.show();
  }
}

function ensurePetInsideBounds() {
  if (!petWindow || petWindow.isDestroyed()) return;
  const bounds = petWindow.getBounds();
  const clamped = clampToVisibleDisplay(bounds.x, bounds.y, DEFAULT_WIDTH, DEFAULT_HEIGHT);
  if (
    clamped.x !== bounds.x ||
    clamped.y !== bounds.y ||
    bounds.width !== DEFAULT_WIDTH ||
    bounds.height !== DEFAULT_HEIGHT
  ) {
    petWindow.setBounds({
      x: clamped.x,
      y: clamped.y,
      width: DEFAULT_WIDTH,
      height: DEFAULT_HEIGHT,
    });
    savePetPosition(clamped.x, clamped.y);
  }
  if (controlsWindow && !controlsWindow.isDestroyed() && controlsWindow.isVisible()) {
    positionControlsWindow();
  }
}

function quitCompletely() {
  if (isQuitting) return;
  isQuitting = true;

  if (petWindow && !petWindow.isDestroyed()) {
    const bounds = petWindow.getBounds();
    savePetPosition(bounds.x, bounds.y);
  }

  if (trayManager) {
    trayManager.destroy();
    trayManager = null;
  }

  if (controlsWindow && !controlsWindow.isDestroyed()) {
    controlsWindow.destroy();
    controlsWindow = null;
  }

  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.destroy();
    petWindow = null;
  }

  app.quit();
}

function registerIpcHandlers() {
  ipcMain.on('pet:drag-start', () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const bounds = petWindow.getBounds();
    dragOffset = {
      x: cursor.x - bounds.x,
      y: cursor.y - bounds.y,
    };
  });

  ipcMain.on('pet:drag-move', () => {
    if (!petWindow || petWindow.isDestroyed() || !dragOffset) return;
    const cursor = screen.getCursorScreenPoint();
    const targetX = cursor.x - dragOffset.x;
    const targetY = cursor.y - dragOffset.y;
    const clamped = clampToVisibleDisplay(targetX, targetY, DEFAULT_WIDTH, DEFAULT_HEIGHT);
    petWindow.setBounds({
      x: clamped.x,
      y: clamped.y,
      width: DEFAULT_WIDTH,
      height: DEFAULT_HEIGHT,
    });
    if (controlsWindow && !controlsWindow.isDestroyed() && controlsWindow.isVisible()) {
      positionControlsWindow();
    }
  });

  ipcMain.on('pet:drag-end', () => {
    dragOffset = null;
    if (!petWindow || petWindow.isDestroyed()) return;
    const bounds = petWindow.getBounds();
    savePetPosition(bounds.x, bounds.y);
  });

  ipcMain.on('controls:toggle', () => {
    toggleControls();
  });

  ipcMain.on('controls:close', () => {
    if (controlsWindow && !controlsWindow.isDestroyed()) {
      controlsWindow.hide();
    }
  });

  ipcMain.handle('app:get-mode', () => appMode);

  ipcMain.on('app:set-mode', (_event, mode) => {
    setAppMode(mode);
  });

  ipcMain.on('app:quit', () => {
    quitCompletely();
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    setAppMode('visible');
  });

  app.whenReady().then(() => {
    registerIpcHandlers();
    createPetWindow();
    createControlsWindow();

    trayManager = createTrayManager({
      getMode: () => appMode,
      onShowPet: () => setAppMode('visible'),
      onHidePet: () => setAppMode('hidden'),
      onSleepMode: () => setAppMode('sleeping'),
      onWakeUp: () => setAppMode('visible'),
      onQuit: () => quitCompletely(),
    });

    screen.on('display-metrics-changed', ensurePetInsideBounds);
    screen.on('display-removed', ensurePetInsideBounds);
  });

  app.on('before-quit', () => {
    if (!isQuitting) {
      quitCompletely();
    }
  });

  app.on('window-all-closed', () => {
    if (isQuitting) {
      app.quit();
    }
  });
}
