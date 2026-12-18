const { contextBridge, ipcRenderer } = require('electron');

const VALID_MODES = new Set(['visible', 'hidden', 'sleeping']);

contextBridge.exposeInMainWorld('musipetAPI', {
  startDrag: () => ipcRenderer.send('pet:drag-start'),
  moveDrag: () => ipcRenderer.send('pet:drag-move'),
  endDrag: () => ipcRenderer.send('pet:drag-end'),

  toggleControls: () => ipcRenderer.send('controls:toggle'),
  closeControls: () => ipcRenderer.send('controls:close'),
  setControlsExpanded: (expanded) => ipcRenderer.send('controls:set-expanded', Boolean(expanded)),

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

  getPetSettings: () => ipcRenderer.invoke('pet:get-settings'),
  updatePetSettings: (partial) => {
    if (partial && typeof partial === 'object') {
      ipcRenderer.send('pet:update-settings', partial);
    }
  },
  onPetSettingsChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, settings) => callback(settings);
    ipcRenderer.on('pet:settings-changed', listener);
    return () => ipcRenderer.removeListener('pet:settings-changed', listener);
  },

  onRoamingStateChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('pet:roaming-state', listener);
    return () => ipcRenderer.removeListener('pet:roaming-state', listener);
  },

  // Music Player API
  searchOnlineMusic: (query, provider = 'audius') =>
    ipcRenderer.invoke('music:search-online', {
      query: String(query || ''),
      provider: String(provider || 'audius'),
    }),
  hasYouTubeKey: () => ipcRenderer.invoke('music:has-yt-key'),
  saveYouTubeKey: (apiKey) => ipcRenderer.invoke('music:save-yt-key', String(apiKey || '')),
  pickLocalMusic: () => ipcRenderer.invoke('music:pick-local'),
  getMusicState: () => ipcRenderer.invoke('music:get-state'),
  playTrack: (track) => ipcRenderer.send('music:play-track', track),
  enqueueTrack: (track) => ipcRenderer.send('music:enqueue-track', track),
  removeFromQueue: (index) => ipcRenderer.send('music:remove-queue', Number(index)),
  selectQueueIndex: (index) => ipcRenderer.send('music:select-queue', Number(index)),
  togglePlayPause: () => ipcRenderer.send('music:toggle-play'),
  nextTrack: () => ipcRenderer.send('music:next'),
  prevTrack: () => ipcRenderer.send('music:prev'),
  seekMusic: (time) => ipcRenderer.send('music:seek', Number(time)),
  setVolume: (volume) => ipcRenderer.send('music:set-volume', Number(volume)),
  toggleFavourite: (track) => ipcRenderer.send('music:toggle-favourite', track),

  onMusicStateChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('music:state-changed', listener);
    return () => ipcRenderer.removeListener('music:state-changed', listener);
  },

  onOpenSearchRequested: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = () => callback();
    ipcRenderer.on('controls:open-search', listener);
    return () => ipcRenderer.removeListener('controls:open-search', listener);
  },

  // Internal Audio Engine Window IPC
  onAudioCommand: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, cmd) => callback(cmd);
    ipcRenderer.on('audio:command', listener);
    return () => ipcRenderer.removeListener('audio:command', listener);
  },
  sendAudioStatus: (status) => ipcRenderer.send('audio:status', status),
  sendAudioEnded: () => ipcRenderer.send('audio:ended'),
});
