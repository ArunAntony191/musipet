const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { registerLocalFile } = require('./localMusicManager');

function getLibraryPath() {
  return path.join(app.getPath('userData'), 'music-library.json');
}

function createQueueManager() {
  let queue = [];
  let currentIndex = -1;
  let favourites = [];
  let localTracks = [];

  function load() {
    try {
      const raw = fs.readFileSync(getLibraryPath(), 'utf-8');
      const data = JSON.parse(raw);
      if (Array.isArray(data.favourites)) {
        favourites = data.favourites.map(rehydrateTrack).filter(Boolean);
      }
      if (Array.isArray(data.localTracks)) {
        localTracks = data.localTracks.map(rehydrateTrack).filter(Boolean);
      }
    } catch {
      // Fresh library
    }
  }

  function rehydrateTrack(track) {
    if (!track || !track.id) return null;
    if (track.source === 'local' && track.filePath) {
      return registerLocalFile(track.filePath);
    }
    return track;
  }

  function save() {
    try {
      const filePath = getLibraryPath();
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(
        filePath,
        JSON.stringify({ favourites, localTracks }, null, 2),
        'utf-8'
      );
    } catch (err) {
      console.error('Failed to save music library:', err);
    }
  }

  function getCurrentTrack() {
    if (currentIndex < 0 || currentIndex >= queue.length) return null;
    return queue[currentIndex];
  }

  function playNow(track) {
    if (!track || !track.id) return null;
    const existingIdx = queue.findIndex((t) => t.id === track.id);
    if (existingIdx !== -1) {
      currentIndex = existingIdx;
    } else {
      const insertAt = currentIndex >= 0 ? currentIndex + 1 : 0;
      queue.splice(insertAt, 0, track);
      currentIndex = insertAt;
    }
    return getCurrentTrack();
  }

  function enqueue(track) {
    if (!track || !track.id) return;
    if (!queue.some((t) => t.id === track.id)) {
      queue.push(track);
    }
    if (currentIndex === -1 && queue.length > 0) {
      currentIndex = 0;
    }
  }

  function removeAt(index) {
    if (index < 0 || index >= queue.length) return null;
    const wasCurrent = index === currentIndex;
    queue.splice(index, 1);

    if (queue.length === 0) {
      currentIndex = -1;
    } else if (index < currentIndex) {
      currentIndex -= 1;
    } else if (wasCurrent) {
      currentIndex = Math.min(currentIndex, queue.length - 1);
    }
    return { wasCurrent, nextTrack: getCurrentTrack() };
  }

  function selectIndex(index) {
    if (index < 0 || index >= queue.length) return null;
    currentIndex = index;
    return getCurrentTrack();
  }

  function next() {
    if (queue.length === 0) return null;
    currentIndex = (currentIndex + 1) % queue.length;
    return getCurrentTrack();
  }

  function previous() {
    if (queue.length === 0) return null;
    currentIndex = (currentIndex - 1 + queue.length) % queue.length;
    return getCurrentTrack();
  }

  function toggleFavourite(track) {
    if (!track || !track.id) return favourites;
    const idx = favourites.findIndex((t) => t.id === track.id);
    if (idx !== -1) {
      favourites.splice(idx, 1);
    } else {
      favourites.unshift(track);
    }
    save();
    return favourites;
  }

  function addLocalTracks(tracks) {
    let added = false;
    for (const t of tracks) {
      if (t && !localTracks.some((existing) => existing.id === t.id)) {
        localTracks.unshift(t);
        added = true;
      }
    }
    if (added) save();
    return localTracks;
  }

  function getState() {
    return {
      queue,
      currentIndex,
      currentTrack: getCurrentTrack(),
      favourites,
      localTracks,
    };
  }

  load();

  return {
    getState,
    getCurrentTrack,
    playNow,
    enqueue,
    removeAt,
    selectIndex,
    next,
    previous,
    toggleFavourite,
    addLocalTracks,
  };
}

module.exports = { createQueueManager };
