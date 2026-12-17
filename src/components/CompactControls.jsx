import React from 'react';

export default function CompactControls({ appMode }) {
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
        <button
          type="button"
          className="controls-close-btn"
          onClick={() => window.musipetAPI?.closeControls?.()}
          title="Close controls"
          aria-label="Close controls"
        >
          ×
        </button>
      </header>

      <div className="controls-body">
        <p className="controls-info">
          Click the moose to toggle this panel, double-click for an excited
          jump, or drag anywhere.
        </p>
        <p className="controls-subinfo">
          Music playback, search, and queue arrive in Phase 3.
        </p>
      </div>

      <footer className="controls-actions">
        <button
          type="button"
          className="controls-btn"
          onClick={() => window.musipetAPI?.setMode?.('hidden')}
          title="Hide pet (keeps app running in tray)"
        >
          Hide Pet
        </button>
        <button
          type="button"
          className="controls-btn"
          onClick={() => window.musipetAPI?.setMode?.('sleeping')}
          title="Sleep mode (suspends animations)"
        >
          Sleep
        </button>
        <button
          type="button"
          className="controls-btn controls-btn-danger"
          onClick={() => window.musipetAPI?.quitApp?.()}
          title="Quit MusiPet completely"
        >
          Quit
        </button>
      </footer>
    </section>
  );
}
