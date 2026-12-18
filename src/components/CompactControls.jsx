import React, { useState, useEffect, useRef } from 'react';
import { PETS, getSelectableAnimations } from '../pet/petRegistry';

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function CompactControls({ appMode, petSettings, musicState }) {
  // 'player' | 'search' | 'queue' | 'menu'
  const [panelMode, setPanelMode] = useState('player');
  const [menuTab, setMenuTab] = useState('animations');
  const [queueTab, setQueueTab] = useState('queue');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchProvider, setSearchProvider] = useState('youtube'); // 'youtube' | 'audius'
  const [hasYtKey, setHasYtKey] = useState(true);
  const [ytKeyInput, setYtKeyInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [onlineResults, setOnlineResults] = useState([]);

  const searchInputRef = useRef(null);

  const selectableAnimations = getSelectableAnimations(petSettings.selectedPet);
  const petsList = Object.values(PETS);

  const currentTrack = musicState.currentTrack;
  const isFavourite =
    Boolean(currentTrack) &&
    musicState.favourites?.some((t) => t.id === currentTrack.id);

  useEffect(() => {
    window.musipetAPI?.hasYouTubeKey?.().then((hasKey) => {
      setHasYtKey(Boolean(hasKey));
    });
  }, []);

  useEffect(() => {
    window.musipetAPI?.setControlsExpanded?.(panelMode !== 'player');
  }, [panelMode]);

  useEffect(() => {
    const unsub = window.musipetAPI?.onOpenSearchRequested?.(() => {
      setPanelMode('search');
      setTimeout(() => searchInputRef.current?.focus(), 50);
    });
    return () => unsub?.();
  }, []);

  const handleClose = () => {
    setPanelMode('player');
    window.musipetAPI?.closeControls?.();
  };

  const handleSearch = async (e) => {
    e?.preventDefault?.();
    const q = searchQuery.trim();
    if (!q) return;

    setPanelMode('search');
    setSearching(true);
    setSearchError(null);

    try {
      const res = await window.musipetAPI?.searchOnlineMusic?.(q, searchProvider);
      if (res?.ok) {
        setOnlineResults(res.tracks || []);
      } else {
        setOnlineResults([]);
        if (res?.code === 'MISSING_API_KEY') {
          setHasYtKey(false);
          setSearchError('Enter your YouTube Data API v3 key below to search YouTube.');
        } else {
          setSearchError(res?.error || 'Search failed');
        }
      }
    } catch {
      setOnlineResults([]);
      setSearchError('Could not reach music provider');
    } finally {
      setSearching(false);
    }
  };

  const handleSaveYtKey = async (e) => {
    e?.preventDefault?.();
    const trimmed = ytKeyInput.trim();
    if (!trimmed) return;
    const saved = await window.musipetAPI?.saveYouTubeKey?.(trimmed);
    if (saved) {
      setHasYtKey(true);
      setYtKeyInput('');
      setSearchError(null);
      if (searchQuery.trim()) {
        handleSearch();
      }
    }
  };

  const handlePickLocal = async () => {
    await window.musipetAPI?.pickLocalMusic?.();
  };

  const matchingLocalTracks = (musicState.localTracks || []).filter((t) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      t.title?.toLowerCase().includes(q) ||
      t.artist?.toLowerCase().includes(q)
    );
  });

  const combinedSearchResults = [...matchingLocalTracks, ...onlineResults];

  const effectiveDuration =
    musicState.duration > 0
      ? musicState.duration
      : currentTrack?.duration || 0;

  return (
    <section className="controls-card" aria-label="MusiPet Compact Controls">
      <header className="controls-header">
        <div className="controls-brand">
          <img
            src="./sprites/tray-icon.png"
            alt=""
            className="controls-brand-icon"
          />
          <span className="controls-title">MusiPet</span>
          <span className="controls-badge">
            {appMode === 'visible' ? 'Awake' : appMode}
          </span>
        </div>
        <div className="controls-header-actions">
          <button
            type="button"
            className={`controls-icon-btn ${panelMode === 'queue' ? 'active' : ''}`}
            onClick={() =>
              setPanelMode((m) => (m === 'queue' ? 'player' : 'queue'))
            }
            title="Queue & Favourites"
            aria-label="Queue and Favourites"
          >
            ☰
          </button>
          <button
            type="button"
            className={`controls-icon-btn ${panelMode === 'menu' ? 'active' : ''}`}
            onClick={() =>
              setPanelMode((m) => (m === 'menu' ? 'player' : 'menu'))
            }
            title="Pet, Animations & Power"
            aria-label="More options"
          >
            ⋮
          </button>
          <button
            type="button"
            className="controls-icon-btn controls-close-btn"
            onClick={handleClose}
            title="Close controls (music keeps playing)"
            aria-label="Close controls"
          >
            ×
          </button>
        </div>
      </header>

      <form className="search-row" onSubmit={handleSearch}>
        <button
          type="button"
          className={`mini-btn provider-btn ${searchProvider === 'youtube' ? 'yt' : 'audius'}`}
          onClick={() =>
            setSearchProvider((p) => (p === 'youtube' ? 'audius' : 'youtube'))
          }
          title={`Searching ${searchProvider === 'youtube' ? 'YouTube' : 'Audius'} (click to switch)`}
        >
          {searchProvider === 'youtube' ? 'YT' : 'AU'}
        </button>
        <input
          ref={searchInputRef}
          type="text"
          className="search-input"
          placeholder={
            searchProvider === 'youtube'
              ? 'Search YouTube or filter local...'
              : 'Search Audius or filter local...'
          }
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <button type="submit" className="mini-btn" title="Search online">
          Go
        </button>
        <button
          type="button"
          className="mini-btn"
          onClick={handlePickLocal}
          title="Add local MP3, WAV, or FLAC files"
        >
          +File
        </button>
      </form>

      {/* Now Playing */}
      <div className="now-playing">
        {currentTrack?.artwork ? (
          <img
            src={currentTrack.artwork}
            alt=""
            className="track-art"
          />
        ) : (
          <div className="track-art-fallback" aria-hidden="true">
            ♪
          </div>
        )}
        <div className="track-meta">
          <div className="track-title">
            {currentTrack ? currentTrack.title : 'No track playing'}
          </div>
          <div className="track-artist">
            {musicState.error
              ? musicState.error
              : musicState.loading
                ? 'Loading stream...'
                : currentTrack
                  ? `${currentTrack.artist} • ${currentTrack.provider}`
                  : 'Search online or pick a local file'}
          </div>
        </div>
        {currentTrack && (
          <button
            type="button"
            className={`fav-btn ${isFavourite ? 'active' : ''}`}
            onClick={() =>
              window.musipetAPI?.toggleFavourite?.(currentTrack)
            }
            title={isFavourite ? 'Remove from favourites' : 'Save to favourites'}
            aria-label="Toggle favourite"
          >
            {isFavourite ? '♥' : '♡'}
          </button>
        )}
      </div>

      {/* Progress */}
      <div className="progress-row">
        <span className="time-label">{formatTime(musicState.currentTime)}</span>
        <input
          type="range"
          className="range-slider"
          min={0}
          max={effectiveDuration || 1}
          step={0.5}
          value={Math.min(musicState.currentTime || 0, effectiveDuration || 1)}
          disabled={!currentTrack || effectiveDuration <= 0}
          onChange={(e) =>
            window.musipetAPI?.seekMusic?.(Number(e.target.value))
          }
          aria-label="Playback progress"
        />
        <span className="time-label">{formatTime(effectiveDuration)}</span>
      </div>

      {/* Transport + Volume */}
      <div className="transport-row">
        <div className="transport-btns">
          <button
            type="button"
            className="transport-btn"
            disabled={(musicState.queue?.length || 0) === 0}
            onClick={() => window.musipetAPI?.prevTrack?.()}
            title="Previous"
            aria-label="Previous track"
          >
            ⏮
          </button>
          <button
            type="button"
            className="transport-btn transport-play"
            disabled={!currentTrack}
            onClick={() => window.musipetAPI?.togglePlayPause?.()}
            title={musicState.isPlaying ? 'Pause' : 'Play'}
            aria-label={musicState.isPlaying ? 'Pause' : 'Play'}
          >
            {musicState.isPlaying ? '⏸' : '▶'}
          </button>
          <button
            type="button"
            className="transport-btn"
            disabled={(musicState.queue?.length || 0) === 0}
            onClick={() => window.musipetAPI?.nextTrack?.()}
            title="Next"
            aria-label="Next track"
          >
            ⏭
          </button>
        </div>

        <div className="volume-wrap">
          <span className="volume-icon" aria-hidden="true">
            🔊
          </span>
          <input
            type="range"
            className="range-slider volume-slider"
            min={0}
            max={1}
            step={0.02}
            value={musicState.volume ?? 0.8}
            onChange={(e) =>
              window.musipetAPI?.setVolume?.(Number(e.target.value))
            }
            aria-label="Volume"
          />
        </div>
      </div>

      {/* Expandable Panels (Search Results, Queue/Favourites, or 3-Dots Menu) */}
      {panelMode === 'search' && (
        <div className="subpanel">
          <div className="subpanel-header">
            <span>Results ({combinedSearchResults.length})</span>
            <button
              type="button"
              className="link-btn"
              onClick={() => setPanelMode('player')}
            >
              Done
            </button>
          </div>
          <div className="track-list">
            {searchProvider === 'youtube' && !hasYtKey && (
              <form className="yt-key-form" onSubmit={handleSaveYtKey}>
                <input
                  type="password"
                  className="search-input"
                  placeholder="Paste YouTube Data API v3 key..."
                  value={ytKeyInput}
                  onChange={(e) => setYtKeyInput(e.target.value)}
                />
                <button type="submit" className="mini-btn">
                  Save
                </button>
              </form>
            )}
            {searching && (
              <div className="list-empty">
                Searching {searchProvider === 'youtube' ? 'YouTube' : 'Audius'}...
              </div>
            )}
            {searchError && <div className="list-error">{searchError}</div>}
            {!searching && !searchError && combinedSearchResults.length === 0 && (
              <div className="list-empty">
                No tracks found. Try another search or +File.
              </div>
            )}
            {combinedSearchResults.map((track) => (
              <div key={track.id} className="track-item">
                <button
                  type="button"
                  className="track-item-main"
                  onClick={() => window.musipetAPI?.playTrack?.(track)}
                  title="Play now"
                >
                  <span className="track-item-title">{track.title}</span>
                  <span className="track-item-sub">
                    {track.artist} • {track.provider}
                    {track.duration > 0 ? ` • ${formatTime(track.duration)}` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => window.musipetAPI?.enqueueTrack?.(track)}
                  title="Add to queue"
                >
                  +Q
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {panelMode === 'queue' && (
        <div className="subpanel">
          <nav className="controls-tabs">
            <button
              type="button"
              className={`controls-tab ${queueTab === 'queue' ? 'active' : ''}`}
              onClick={() => setQueueTab('queue')}
            >
              Queue ({musicState.queue?.length || 0})
            </button>
            <button
              type="button"
              className={`controls-tab ${queueTab === 'favourites' ? 'active' : ''}`}
              onClick={() => setQueueTab('favourites')}
            >
              Favourites ({musicState.favourites?.length || 0})
            </button>
          </nav>

          <div className="track-list">
            {queueTab === 'queue' ? (
              (musicState.queue?.length || 0) === 0 ? (
                <div className="list-empty">Queue is empty.</div>
              ) : (
                musicState.queue.map((track, idx) => (
                  <div
                    key={`${track.id}-${idx}`}
                    className={`track-item ${idx === musicState.currentIndex ? 'active' : ''}`}
                  >
                    <button
                      type="button"
                      className="track-item-main"
                      onClick={() => window.musipetAPI?.selectQueueIndex?.(idx)}
                    >
                      <span className="track-item-title">{track.title}</span>
                      <span className="track-item-sub">{track.artist}</span>
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => window.musipetAPI?.removeFromQueue?.(idx)}
                      title="Remove from queue"
                    >
                      ×
                    </button>
                  </div>
                ))
              )
            ) : (musicState.favourites?.length || 0) === 0 ? (
              <div className="list-empty">No favourites yet.</div>
            ) : (
              musicState.favourites.map((track) => (
                <div key={track.id} className="track-item">
                  <button
                    type="button"
                    className="track-item-main"
                    onClick={() => window.musipetAPI?.playTrack?.(track)}
                  >
                    <span className="track-item-title">{track.title}</span>
                    <span className="track-item-sub">{track.artist}</span>
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => window.musipetAPI?.enqueueTrack?.(track)}
                    title="Add to queue"
                  >
                    +Q
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {panelMode === 'menu' && (
        <div className="subpanel">
          <nav className="controls-tabs" aria-label="Options">
            <button
              type="button"
              className={`controls-tab ${menuTab === 'animations' ? 'active' : ''}`}
              onClick={() => setMenuTab('animations')}
            >
              Animations
            </button>
            <button
              type="button"
              className={`controls-tab ${menuTab === 'pets' ? 'active' : ''}`}
              onClick={() => setMenuTab('pets')}
            >
              Pets
            </button>
          </nav>

          {menuTab === 'animations' ? (
            <div className="controls-section">
              <div className="anim-grid">
                <button
                  type="button"
                  className={`anim-pill ${petSettings.selectedAnimation === 'auto' ? 'active' : ''}`}
                  onClick={() =>
                    window.musipetAPI?.updatePetSettings?.({
                      selectedAnimation: 'auto',
                    })
                  }
                >
                  Auto
                </button>
                {selectableAnimations.map((anim) => (
                  <button
                    key={anim.id}
                    type="button"
                    className={`anim-pill ${petSettings.selectedAnimation === anim.id ? 'active' : ''}`}
                    onClick={() =>
                      window.musipetAPI?.updatePetSettings?.({
                        selectedAnimation: anim.id,
                      })
                    }
                  >
                    {anim.label}
                  </button>
                ))}
              </div>
              <div className="toggle-row">
                <button
                  type="button"
                  className={`toggle-btn ${petSettings.loopAnimation ? 'active' : ''}`}
                  onClick={() =>
                    window.musipetAPI?.updatePetSettings?.({
                      loopAnimation: !petSettings.loopAnimation,
                    })
                  }
                >
                  <span className="toggle-dot" />
                  Loop: {petSettings.loopAnimation ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  className={`toggle-btn ${petSettings.roamEnabled ? 'active' : ''}`}
                  onClick={() =>
                    window.musipetAPI?.updatePetSettings?.({
                      roamEnabled: !petSettings.roamEnabled,
                    })
                  }
                >
                  <span className="toggle-dot" />
                  Roam: {petSettings.roamEnabled ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          ) : (
            <div className="pets-list">
              {petsList.map((pet) => {
                const isSelected = petSettings.selectedPet === pet.id;
                return (
                  <button
                    key={pet.id}
                    type="button"
                    className={`pet-option ${isSelected ? 'active' : ''}`}
                    onClick={() =>
                      window.musipetAPI?.updatePetSettings?.({
                        selectedPet: pet.id,
                      })
                    }
                  >
                    <img src={pet.icon} alt="" className="pet-option-icon" />
                    <div className="pet-option-meta">
                      <span className="pet-option-name">{pet.name}</span>
                      <span className="pet-option-sub">{pet.subtitle}</span>
                    </div>
                    {isSelected && <span className="pet-option-tag">Active</span>}
                  </button>
                );
              })}
            </div>
          )}

          <footer className="controls-actions">
            <button
              type="button"
              className="controls-btn"
              onClick={() => window.musipetAPI?.setMode?.('hidden')}
            >
              Hide Pet
            </button>
            <button
              type="button"
              className="controls-btn"
              onClick={() => window.musipetAPI?.setMode?.('sleeping')}
            >
              Sleep
            </button>
            <button
              type="button"
              className="controls-btn controls-btn-danger"
              onClick={() => window.musipetAPI?.quitApp?.()}
            >
              Quit
            </button>
          </footer>
        </div>
      )}
    </section>
  );
}
