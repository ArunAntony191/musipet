const path = require('path');
const { app, Menu, Tray, nativeImage } = require('electron');

function getTrayIconPath() {
  if (app.isPackaged) {
    return path.join(__dirname, '..', 'dist', 'sprites', 'tray-icon.png');
  }
  return path.join(__dirname, '..', 'public', 'sprites', 'tray-icon.png');
}

function createTrayManager({
  getMode,
  getMusicStatus,
  onShowPet,
  onHidePet,
  onSleepMode,
  onWakeUp,
  onTogglePlayPause,
  onOpenSearch,
  onQuit,
}) {
  const icon = nativeImage.createFromPath(getTrayIconPath());
  const tray = new Tray(icon);
  tray.setToolTip('MusiPet');

  function updateMenu() {
    const mode = getMode();
    const music = getMusicStatus?.() || {};
    const hasTrack = Boolean(music.hasTrack);
    const isPlaying = Boolean(music.isPlaying);

    const menu = Menu.buildFromTemplate([
      {
        label: 'Show Pet',
        enabled: mode !== 'visible',
        click: () => onShowPet(),
      },
      {
        label: 'Hide Pet',
        enabled: mode === 'visible',
        click: () => onHidePet(),
      },
      { type: 'separator' },
      {
        label: 'Sleep Mode',
        enabled: mode !== 'sleeping',
        click: () => onSleepMode(),
      },
      {
        label: 'Resume / Wake Up',
        enabled: mode !== 'visible',
        click: () => onWakeUp(),
      },
      { type: 'separator' },
      {
        label: isPlaying ? 'Pause Music' : 'Play Music',
        enabled: hasTrack,
        click: () => onTogglePlayPause?.(),
      },
      {
        label: 'Open Music Search',
        click: () => onOpenSearch?.(),
      },
      { type: 'separator' },
      {
        label: 'Quit MusiPet',
        click: () => onQuit(),
      },
    ]);
    tray.setContextMenu(menu);
  }

  tray.on('click', () => {
    const mode = getMode();
    if (mode !== 'visible') {
      onWakeUp();
    } else {
      onShowPet();
    }
  });

  tray.on('double-click', () => {
    onWakeUp();
  });

  updateMenu();

  return {
    updateMenu,
    destroy: () => {
      if (!tray.isDestroyed()) {
        tray.destroy();
      }
    },
  };
}

module.exports = { createTrayManager };
