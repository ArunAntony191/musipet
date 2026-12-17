const fs = require('fs');
const path = require('path');
const { app, screen } = require('electron');

const DEFAULT_WIDTH = 120;
const DEFAULT_HEIGHT = 120;

function getStateFilePath() {
  return path.join(app.getPath('userData'), 'pet-state.json');
}

/**
 * Clamp window coordinates so the entire pet window stays within
 * the visible workArea of the nearest display (supports multi-monitor).
 */
function clampToVisibleDisplay(x, y, width = DEFAULT_WIDTH, height = DEFAULT_HEIGHT) {
  const centerX = Math.round(x + width / 2);
  const centerY = Math.round(y + height / 2);
  const display = screen.getDisplayNearestPoint({ x: centerX, y: centerY });
  const area = display.workArea;

  const minX = area.x;
  const minY = area.y;
  const maxX = area.x + Math.max(0, area.width - width);
  const maxY = area.y + Math.max(0, area.height - height);

  return {
    x: Math.min(Math.max(Math.round(x), minX), maxX),
    y: Math.min(Math.max(Math.round(y), minY), maxY),
  };
}

function getDefaultPosition(width = DEFAULT_WIDTH, height = DEFAULT_HEIGHT) {
  const primary = screen.getPrimaryDisplay();
  const area = primary.workArea;
  return {
    x: area.x + area.width - width - 28,
    y: area.y + area.height - height - 28,
  };
}

function loadPetPosition(width = DEFAULT_WIDTH, height = DEFAULT_HEIGHT) {
  try {
    const raw = fs.readFileSync(getStateFilePath(), 'utf-8');
    const parsed = JSON.parse(raw);
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number' && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      return clampToVisibleDisplay(parsed.x, parsed.y, width, height);
    }
  } catch {
    // No saved state yet or unreadable; fall back to default
  }
  return getDefaultPosition(width, height);
}

function savePetPosition(x, y) {
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
    return;
  }
  try {
    const filePath = getStateFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify({ x: Math.round(x), y: Math.round(y) }, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save pet position:', err);
  }
}

module.exports = {
  DEFAULT_WIDTH,
  DEFAULT_HEIGHT,
  clampToVisibleDisplay,
  loadPetPosition,
  savePetPosition,
};
