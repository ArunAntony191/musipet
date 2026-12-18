const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

function getConfigPath() {
  return path.join(app.getPath('userData'), 'yt-config.json');
}

function getApiKey() {
  if (process.env.YOUTUBE_API_KEY && process.env.YOUTUBE_API_KEY.trim()) {
    return process.env.YOUTUBE_API_KEY.trim();
  }
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf-8');
    const parsed = JSON.parse(raw);
    if (typeof parsed.apiKey === 'string' && parsed.apiKey.trim()) {
      return parsed.apiKey.trim();
    }
  } catch {
    // No saved key yet
  }
  return null;
}

function hasApiKey() {
  return Boolean(getApiKey());
}

function saveApiKey(apiKey) {
  const clean = String(apiKey || '').trim();
  const filePath = getConfigPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify({ apiKey: clean }, null, 2), 'utf-8');
  return Boolean(clean);
}

function decodeHtmlEntities(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

function parseIsoDuration(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!match) return 0;
  const hours = parseInt(match[1] || '0', 10);
  const mins = parseInt(match[2] || '0', 10);
  const secs = parseInt(match[3] || '0', 10);
  return hours * 3600 + mins * 60 + secs;
}

async function searchTracks(query, limit = 10) {
  const trimmed = String(query || '').trim();
  if (!trimmed) return [];

  const apiKey = getApiKey();
  if (!apiKey) {
    const err = new Error('MISSING_API_KEY');
    err.code = 'MISSING_API_KEY';
    throw err;
  }

  const searchParams = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: String(Math.min(Math.max(1, limit), 15)),
    q: trimmed,
    key: apiKey,
  });

  const searchRes = await fetch(`${YT_API_BASE}/search?${searchParams.toString()}`);
  const searchJson = await searchRes.json().catch(() => ({}));

  if (!searchRes.ok) {
    const apiMsg = searchJson?.error?.message || `YouTube search failed (${searchRes.status})`;
    throw new Error(apiMsg);
  }

  const items = Array.isArray(searchJson.items) ? searchJson.items : [];
  const videoIds = items.map((item) => item?.id?.videoId).filter(Boolean);
  if (videoIds.length === 0) return [];

  const videosParams = new URLSearchParams({
    part: 'snippet,contentDetails,status',
    id: videoIds.join(','),
    key: apiKey,
  });

  const videosRes = await fetch(`${YT_API_BASE}/videos?${videosParams.toString()}`);
  const videosJson = await videosRes.json().catch(() => ({}));
  const detailsMap = new Map();

  if (videosRes.ok && Array.isArray(videosJson.items)) {
    for (const v of videosJson.items) {
      if (v?.id) detailsMap.set(v.id, v);
    }
  }

  return items
    .map((item) => {
      const videoId = item?.id?.videoId;
      if (!videoId) return null;

      const detail = detailsMap.get(videoId);
      if (detail?.status?.embeddable === false) return null;

      const snippet = detail?.snippet || item.snippet || {};
      const thumbs = snippet.thumbnails || {};
      const artwork =
        thumbs.medium?.url ||
        thumbs.high?.url ||
        thumbs.default?.url ||
        null;

      return {
        id: `youtube:${videoId}`,
        videoId,
        source: 'youtube',
        provider: 'YouTube',
        title: decodeHtmlEntities(snippet.title || 'Untitled Video'),
        artist: decodeHtmlEntities(snippet.channelTitle || 'YouTube'),
        artwork,
        duration: parseIsoDuration(detail?.contentDetails?.duration),
        streamUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
        attribution: 'YouTube',
      };
    })
    .filter(Boolean);
}

module.exports = {
  id: 'youtube',
  name: 'YouTube',
  hasApiKey,
  saveApiKey,
  searchTracks,
};
