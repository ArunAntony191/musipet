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
  onShowPet,
  onHidePet,
  onSleepMode,
  onWakeUp,
  onQuit,
}) {
  const icon = nativeImage.createFromPath(getTrayIconPath());
  const tray = new Tray(icon);
  tray.setToolTip('MusiPet');

  function updateMenu() {
    const mode = getMode();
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
