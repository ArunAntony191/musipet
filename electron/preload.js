const { contextBridge, ipcRenderer } = require('electron');

const VALID_MODES = new Set(['visible', 'hidden', 'sleeping']);

contextBridge.exposeInMainWorld('musipetAPI', {
  startDrag: () => ipcRenderer.send('pet:drag-start'),
  moveDrag: () => ipcRenderer.send('pet:drag-move'),
  endDrag: () => ipcRenderer.send('pet:drag-end'),

  toggleControls: () => ipcRenderer.send('controls:toggle'),
  closeControls: () => ipcRenderer.send('controls:close'),

  getMode: () => ipcRenderer.invoke('app:get-mode'),
  setMode: (mode) => {
    if (typeof mode === 'string' && VALID_MODES.has(mode)) {
      ipcRenderer.send('app:set-mode', mode);
    }
  },
  quitApp: () => ipcRenderer.send('app:quit'),

  onModeChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, mode) => callback(mode);
    ipcRenderer.on('app:mode-changed', listener);
    return () => ipcRenderer.removeListener('app:mode-changed', listener);
  },
});
