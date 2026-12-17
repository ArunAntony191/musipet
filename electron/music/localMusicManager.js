const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { dialog } = require('electron');

const SUPPORTED_EXTENSIONS = ['mp3', 'wav', 'flac', 'ogg', 'm4a'];
const allowedFiles = new Map(); // id -> absolute file path

function makeTrackId(filePath) {
  return crypto.createHash('sha1').update(filePath).digest('hex').slice(0, 16);
}

function parseId3v1(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < 128) return null;
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(128);
    fs.readSync(fd, buf, 0, 128, stat.size - 128);
    fs.closeSync(fd);

    if (buf.toString('ascii', 0, 3) !== 'TAG') return null;
    const clean = (start, len) =>
      buf.toString('latin1', start, start + len).replace(/\0/g, '').trim();

    const title = clean(3, 30);
    const artist = clean(33, 30);
    return {
      title: title || null,
      artist: artist || null,
    };
  } catch {
    return null;
  }
}

function parseFilenameMeta(filePath) {
  const base = path.basename(filePath, path.extname(filePath));
  const parts = base.split(' - ');
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Local File',
      title: parts.slice(1).join(' - ').trim() || base,
    };
  }
  return {
    artist: 'Local File',
    title: base,
  };
}

function registerLocalFile(filePath) {
  if (!filePath || typeof filePath !== 'string') return null;
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) return null;

  const ext = path.extname(resolved).slice(1).toLowerCase();
  if (!SUPPORTED_EXTENSIONS.includes(ext)) return null;

  const hash = makeTrackId(resolved);
  allowedFiles.set(hash, resolved);

  const id3 = ext === 'mp3' ? parseId3v1(resolved) : null;
  const fallback = parseFilenameMeta(resolved);

  return {
    id: `local:${hash}`,
    source: 'local',
    provider: 'Local',
    filePath: resolved,
    title: id3?.title || fallback.title,
    artist: id3?.artist || fallback.artist,
    artwork: null,
    duration: 0,
    streamUrl: `musipet-local://track/${hash}`,
    attribution: `Local (${ext.toUpperCase()})`,
  };
}

async function pickLocalFiles(parentWindow) {
  const result = await dialog.showOpenDialog(parentWindow || undefined, {
    title: 'Select Local Music Files',
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'Audio Files',
        extensions: SUPPORTED_EXTENSIONS,
      },
    ],
  });

  if (result.canceled || !Array.isArray(result.filePaths)) {
    return [];
  }

  return result.filePaths.map(registerLocalFile).filter(Boolean);
}

function getAllowedFilePath(hash) {
  return allowedFiles.get(hash) || null;
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.flac') return 'audio/flac';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.m4a') return 'audio/mp4';
  return 'application/octet-stream';
}

module.exports = {
  pickLocalFiles,
  registerLocalFile,
  getAllowedFilePath,
  getMimeType,
};
