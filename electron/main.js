const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { app, BrowserWindow, ipcMain, protocol, screen } = require('electron');
const {
  DEFAULT_WIDTH,
  DEFAULT_HEIGHT,
  clampToVisibleDisplay,
  loadPetPosition,
  savePetPosition,
} = require('./windowState');
const { createTrayManager } = require('./trayManager');
const audiusProvider = require('./music/audiusProvider');
const youtubeProvider = require('./music/youtubeProvider');
const {
  pickLocalFiles,
  getAllowedFilePath,
  getMimeType,
} = require('./music/localMusicManager');
const { createQueueManager } = require('./music/queueManager');

const CONTROLS_WIDTH = 316;
const CONTROLS_HEIGHT_COMPACT = 238;
const CONTROLS_HEIGHT_EXPANDED = 414;
const CONTROLS_GAP = 8;

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'musipet-local',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

let petWindow = null;
let controlsWindow = null;
let audioWindow = null;
let trayManager = null;
let queueManager = null;

let dragOffset = null;
let appMode = 'visible'; // 'visible' | 'hidden' | 'sleeping'
let isQuitting = false;
let controlsExpanded = false;

let petSettings = {
  selectedPet: 'moose',
  selectedAnimation: 'auto',
  loopAnimation: false,
  roamEnabled: false,
};

let playbackStatus = {
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 0.8,
  loading: false,
  error: null,
};

let roamPauseTimer = null;
let roamStepTimer = null;
let isRoamingMoving = false;
let roamDirection = 'right';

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

function registerLocalAudioProtocol() {
  protocol.handle('musipet-local', (request) => {
    try {
      const url = new URL(request.url);
      const hash = url.pathname.replace(/^\/+/, '');
      const filePath = getAllowedFilePath(hash);
      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('Not Found', { status: 404 });
      }

      const stat = fs.statSync(filePath);
      const totalSize = stat.size;
      const mime = getMimeType(filePath);
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
        if (match) {
          const start = match[1] ? parseInt(match[1], 10) : 0;
          const end = match[2] ? Math.min(parseInt(match[2], 10), totalSize - 1) : totalSize - 1;
          if (start <= end && start < totalSize) {
            const nodeStream = fs.createReadStream(filePath, { start, end });
            return new Response(Readable.toWeb(nodeStream), {
              status: 206,
              headers: {
                'Content-Type': mime,
                'Content-Length': String(end - start + 1),
                'Content-Range': `bytes ${start}-${end}/${totalSize}`,
                'Accept-Ranges': 'bytes',
              },
            });
          }
        }
      }

      const nodeStream = fs.createReadStream(filePath);
      return new Response(Readable.toWeb(nodeStream), {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(totalSize),
          'Accept-Ranges': 'bytes',
        },
      });
    } catch {
      return new Response('Error reading local audio', { status: 500 });
    }
  });
}

function getControlsHeight() {
  return controlsExpanded ? CONTROLS_HEIGHT_EXPANDED : CONTROLS_HEIGHT_COMPACT;
}

function getControlsPositionForPet(petBounds) {
  const height = getControlsHeight();
  const centerX = Math.round(petBounds.x + petBounds.width / 2);
  const centerY = Math.round(petBounds.y + petBounds.height / 2);
  const display = screen.getDisplayNearestPoint({ x: centerX, y: centerY });
  const area = display.workArea;

  let x = Math.round(petBounds.x + petBounds.width / 2 - CONTROLS_WIDTH / 2);
  let y = petBounds.y - height - CONTROLS_GAP;

  if (y < area.y) {
    y = petBounds.y + petBounds.height + CONTROLS_GAP;
  }

  return clampToVisibleDisplay(x, y, CONTROLS_WIDTH, height);
}

function positionControlsWindow() {
  if (!petWindow || petWindow.isDestroyed() || !controlsWindow || controlsWindow.isDestroyed()) {
    return;
  }
  const height = getControlsHeight();
  const petBounds = petWindow.getBounds();
  const pos = getControlsPositionForPet(petBounds);
  controlsWindow.setBounds({
    x: pos.x,
    y: pos.y,
    width: CONTROLS_WIDTH,
    height,
  });
}

function broadcastRoamingState(moving, direction = roamDirection) {
  isRoamingMoving = moving;
  roamDirection = direction;
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send('pet:roaming-state', {
      isMoving: moving,
      direction,
    });
  }
}

function stopRoaming() {
  if (roamPauseTimer) {
    clearTimeout(roamPauseTimer);
    roamPauseTimer = null;
  }
  if (roamStepTimer) {
    clearInterval(roamStepTimer);
    roamStepTimer = null;
  }
  if (isRoamingMoving) {
    broadcastRoamingState(false, roamDirection);
  }
}

function scheduleNextRoam() {
  stopRoaming();
  if (!petSettings.roamEnabled || appMode !== 'visible' || dragOffset || isQuitting) {
    return;
  }

  const waitMs = 2000 + Math.random() * 2800;
  roamPauseTimer = setTimeout(() => {
    roamPauseTimer = null;
    startRoamWalk();
  }, waitMs);
}

function startRoamWalk() {
  if (
    !petSettings.roamEnabled ||
    appMode !== 'visible' ||
    dragOffset ||
    isQuitting ||
    !petWindow ||
    petWindow.isDestroyed()
  ) {
    return;
  }

  const startBounds = petWindow.getBounds();
  const angle = Math.random() * Math.PI * 2;
  const distance = 90 + Math.random() * 180;
  const rawTargetX = startBounds.x + Math.cos(angle) * distance;
  const rawTargetY = startBounds.y + Math.sin(angle) * distance * 0.6;
  const target = clampToVisibleDisplay(
    rawTargetX,
    rawTargetY,
    DEFAULT_WIDTH,
    DEFAULT_HEIGHT
  );

  const dxTotal = target.x - startBounds.x;
  const dyTotal = target.y - startBounds.y;
  const dist = Math.hypot(dxTotal, dyTotal);

  if (dist < 16) {
    scheduleNextRoam();
    return;
  }

  const direction = dxTotal < 0 ? 'left' : 'right';
  const stepPx = 2.0;
  const totalSteps = Math.max(1, Math.round(dist / stepPx));
  let currentStep = 0;

  broadcastRoamingState(true, direction);

  roamStepTimer = setInterval(() => {
    if (
      !petSettings.roamEnabled ||
      appMode !== 'visible' ||
      dragOffset ||
      isQuitting ||
      !petWindow ||
      petWindow.isDestroyed()
    ) {
      stopRoaming();
      return;
    }

    currentStep += 1;
    const t = Math.min(1, currentStep / totalSteps);
    const nextX = Math.round(startBounds.x + dxTotal * t);
    const nextY = Math.round(startBounds.y + dyTotal * t);
    const clamped = clampToVisibleDisplay(
      nextX,
      nextY,
      DEFAULT_WIDTH,
      DEFAULT_HEIGHT
    );

    petWindow.setBounds({
      x: clamped.x,
      y: clamped.y,
      width: DEFAULT_WIDTH,
      height: DEFAULT_HEIGHT,
    });

    if (controlsWindow && !controlsWindow.isDestroyed() && controlsWindow.isVisible()) {
      positionControlsWindow();
    }

    if (t >= 1) {
      clearInterval(roamStepTimer);
      roamStepTimer = null;
      savePetPosition(clamped.x, clamped.y);
      broadcastRoamingState(false, direction);
      scheduleNextRoam();
    }
  }, 30);
}

function createAudioWindow() {
  audioWindow = new BrowserWindow({
    width: 320,
    height: 180,
    show: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  loadRendererView(audioWindow, 'audio');

  audioWindow.on('closed', () => {
    audioWindow = null;
  });
}

function sendAudioCommand(cmd) {
  if (audioWindow && !audioWindow.isDestroyed()) {
    audioWindow.webContents.send('audio:command', cmd);
  }
}

function getFullMusicState() {
  const q = queueManager ? queueManager.getState() : {
    queue: [],
    currentIndex: -1,
    currentTrack: null,
    favourites: [],
    localTracks: [],
  };
  return {
    ...q,
    ...playbackStatus,
  };
}

function broadcastMusicState() {
  const state = getFullMusicState();
  if (controlsWindow && !controlsWindow.isDestroyed()) {
    controlsWindow.webContents.send('music:state-changed', state);
  }
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send('music:state-changed', state);
  }
  trayManager?.updateMenu();
}

function playTrackObject(track) {
  if (!track || !queueManager) return;
  const active = queueManager.playNow(track);
  if (active) {
    playbackStatus = { ...playbackStatus, loading: true, error: null };
    sendAudioCommand({ type: 'load-and-play', track: active });
    broadcastMusicState();
  }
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
      if (petSettings.roamEnabled) {
        scheduleNextRoam();
      }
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
  const petBounds = petWindow
    ? petWindow.getBounds()
    : { x: 100, y: 100, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  const pos = getControlsPositionForPet(petBounds);

  controlsWindow = new BrowserWindow({
    width: CONTROLS_WIDTH,
    height: getControlsHeight(),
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

function broadcastPetSettings() {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send('pet:settings-changed', petSettings);
  }
  if (controlsWindow && !controlsWindow.isDestroyed()) {
    controlsWindow.webContents.send('pet:settings-changed', petSettings);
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
    if (petSettings.roamEnabled) {
      scheduleNextRoam();
    }
  } else {
    stopRoaming();
    if (controlsWindow && !controlsWindow.isDestroyed() && controlsWindow.isVisible()) {
      controlsWindow.hide();
    }
    if (petWindow && !petWindow.isDestroyed() && petWindow.isVisible()) {
      petWindow.hide();
    }
    // Sleep Mode stops music playback; Hide Pet keeps music playing!
    if (nextMode === 'sleeping') {
      sendAudioCommand({ type: 'stop' });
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

function openMusicSearchFromTray() {
  if (appMode !== 'visible') {
    setAppMode('visible');
  }
  if (!controlsWindow || controlsWindow.isDestroyed()) {
    createControlsWindow();
  }
  controlsExpanded = true;
  positionControlsWindow();
  controlsWindow.show();
  controlsWindow.webContents.send('controls:open-search');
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
  stopRoaming();
  sendAudioCommand({ type: 'stop' });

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

  if (audioWindow && !audioWindow.isDestroyed()) {
    audioWindow.destroy();
    audioWindow = null;
  }

  app.quit();
}

function registerIpcHandlers() {
  ipcMain.on('pet:drag-start', () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    stopRoaming();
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
    if (petSettings.roamEnabled && appMode === 'visible') {
      scheduleNextRoam();
    }
  });

  ipcMain.on('controls:toggle', () => {
    toggleControls();
  });

  ipcMain.on('controls:close', () => {
    if (controlsWindow && !controlsWindow.isDestroyed()) {
      controlsWindow.hide();
    }
  });

  ipcMain.on('controls:set-expanded', (_event, expanded) => {
    controlsExpanded = Boolean(expanded);
    if (controlsWindow && !controlsWindow.isDestroyed() && controlsWindow.isVisible()) {
      positionControlsWindow();
    }
  });

  ipcMain.handle('app:get-mode', () => appMode);

  ipcMain.on('app:set-mode', (_event, mode) => {
    setAppMode(mode);
  });

  ipcMain.on('app:quit', () => {
    quitCompletely();
  });

  ipcMain.handle('pet:get-settings', () => petSettings);

  ipcMain.on('pet:update-settings', (_event, partial) => {
    if (!partial || typeof partial !== 'object') return;
    const next = { ...petSettings };

    if (typeof partial.selectedPet === 'string' && partial.selectedPet.length > 0) {
      next.selectedPet = partial.selectedPet;
    }
    if (typeof partial.selectedAnimation === 'string' && partial.selectedAnimation.length > 0) {
      next.selectedAnimation = partial.selectedAnimation;
    }
    if (typeof partial.loopAnimation === 'boolean') {
      next.loopAnimation = partial.loopAnimation;
    }
    if (typeof partial.roamEnabled === 'boolean') {
      next.roamEnabled = partial.roamEnabled;
    }

    const roamChanged = next.roamEnabled !== petSettings.roamEnabled;
    petSettings = next;
    broadcastPetSettings();

    if (roamChanged) {
      if (petSettings.roamEnabled && appMode === 'visible') {
        scheduleNextRoam();
      } else {
        stopRoaming();
      }
    }
  });

  // Music Player IPC
  ipcMain.handle('music:search-online', async (_event, payload) => {
    const query = typeof payload === 'string' ? payload : payload?.query || '';
    const provider = typeof payload === 'object' && payload?.provider === 'youtube' ? 'youtube' : 'audius';

    try {
      const tracks =
        provider === 'youtube'
          ? await youtubeProvider.searchTracks(query, 10)
          : await audiusProvider.searchTracks(query, 12);
      return { ok: true, tracks };
    } catch (err) {
      return {
        ok: false,
        tracks: [],
        code: err?.code || null,
        error: err?.message || 'Online search failed',
      };
    }
  });

  ipcMain.handle('music:has-yt-key', () => youtubeProvider.hasApiKey());

  ipcMain.handle('music:save-yt-key', (_event, apiKey) => {
    return youtubeProvider.saveApiKey(apiKey);
  });

  ipcMain.handle('music:pick-local', async () => {
    const parent = controlsWindow && !controlsWindow.isDestroyed() ? controlsWindow : null;
    const tracks = await pickLocalFiles(parent);
    if (tracks.length > 0 && queueManager) {
      queueManager.addLocalTracks(tracks);
      if (!queueManager.getCurrentTrack()) {
        playTrackObject(tracks[0]);
      } else {
        broadcastMusicState();
      }
    }
    return tracks;
  });

  ipcMain.handle('music:get-state', () => getFullMusicState());

  ipcMain.on('music:play-track', (_event, track) => {
    playTrackObject(track);
  });

  ipcMain.on('music:enqueue-track', (_event, track) => {
    if (!queueManager || !track) return;
    const wasEmpty = !queueManager.getCurrentTrack();
    queueManager.enqueue(track);
    if (wasEmpty) {
      const current = queueManager.getCurrentTrack();
      if (current) {
        sendAudioCommand({ type: 'load-and-play', track: current });
      }
    }
    broadcastMusicState();
  });

  ipcMain.on('music:remove-queue', (_event, index) => {
    if (!queueManager || !Number.isInteger(index)) return;
    const res = queueManager.removeAt(index);
    if (res?.wasCurrent) {
      if (res.nextTrack) {
        sendAudioCommand({ type: 'load-and-play', track: res.nextTrack });
      } else {
        sendAudioCommand({ type: 'stop' });
      }
    }
    broadcastMusicState();
  });

  ipcMain.on('music:select-queue', (_event, index) => {
    if (!queueManager || !Number.isInteger(index)) return;
    const track = queueManager.selectIndex(index);
    if (track) {
      sendAudioCommand({ type: 'load-and-play', track });
      broadcastMusicState();
    }
  });

  ipcMain.on('music:toggle-play', () => {
    if (!queueManager?.getCurrentTrack()) return;
    if (playbackStatus.isPlaying) {
      sendAudioCommand({ type: 'pause' });
    } else {
      sendAudioCommand({ type: 'play' });
    }
  });

  ipcMain.on('music:next', () => {
    if (!queueManager) return;
    const track = queueManager.next();
    if (track) {
      sendAudioCommand({ type: 'load-and-play', track });
      broadcastMusicState();
    }
  });

  ipcMain.on('music:prev', () => {
    if (!queueManager) return;
    const track = queueManager.previous();
    if (track) {
      sendAudioCommand({ type: 'load-and-play', track });
      broadcastMusicState();
    }
  });

  ipcMain.on('music:seek', (_event, time) => {
    if (typeof time === 'number' && Number.isFinite(time)) {
      sendAudioCommand({ type: 'seek', time });
    }
  });

  ipcMain.on('music:set-volume', (_event, volume) => {
    if (typeof volume === 'number' && Number.isFinite(volume)) {
      const clamped = Math.min(1, Math.max(0, volume));
      playbackStatus.volume = clamped;
      sendAudioCommand({ type: 'set-volume', volume: clamped });
      broadcastMusicState();
    }
  });

  ipcMain.on('music:toggle-favourite', (_event, track) => {
    if (!queueManager) return;
    queueManager.toggleFavourite(track);
    broadcastMusicState();
  });

  // Audio Engine Window status updates
  ipcMain.on('audio:status', (_event, status) => {
    if (!status || typeof status !== 'object') return;
    const prevPlaying = playbackStatus.isPlaying;
    playbackStatus = { ...playbackStatus, ...status };
    if (controlsWindow && !controlsWindow.isDestroyed()) {
      controlsWindow.webContents.send('music:state-changed', getFullMusicState());
    }
    if (prevPlaying !== playbackStatus.isPlaying) {
      trayManager?.updateMenu();
    }
  });

  ipcMain.on('audio:ended', () => {
    if (!queueManager) return;
    const nextTrack = queueManager.next();
    if (nextTrack) {
      sendAudioCommand({ type: 'load-and-play', track: nextTrack });
    } else {
      playbackStatus.isPlaying = false;
    }
    broadcastMusicState();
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
    registerLocalAudioProtocol();
    queueManager = createQueueManager();
    registerIpcHandlers();
    createAudioWindow();
    createPetWindow();
    createControlsWindow();

    trayManager = createTrayManager({
      getMode: () => appMode,
      getMusicStatus: () => ({
        hasTrack: Boolean(queueManager?.getCurrentTrack()),
        isPlaying: playbackStatus.isPlaying,
      }),
      onShowPet: () => setAppMode('visible'),
      onHidePet: () => setAppMode('hidden'),
      onSleepMode: () => setAppMode('sleeping'),
      onWakeUp: () => setAppMode('visible'),
      onTogglePlayPause: () => {
        if (!queueManager?.getCurrentTrack()) return;
        sendAudioCommand({ type: playbackStatus.isPlaying ? 'pause' : 'play' });
      },
      onOpenSearch: () => openMusicSearchFromTray(),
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
