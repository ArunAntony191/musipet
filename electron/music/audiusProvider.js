const APP_NAME = 'MusiPet';
const DISCOVERY_INDEX_URL = 'https://api.audius.co';

let cachedHost = null;
let cachedHostAt = 0;
const HOST_TTL_MS = 10 * 60 * 1000;

async function getDiscoveryHost() {
  const now = Date.now();
  if (cachedHost && now - cachedHostAt < HOST_TTL_MS) {
    return cachedHost;
  }

  const res = await fetch(DISCOVERY_INDEX_URL);
  if (!res.ok) {
    throw new Error(`Audius discovery failed (${res.status})`);
  }
  const json = await res.json();
  const hosts = Array.isArray(json?.data) ? json.data : [];
  if (hosts.length === 0) {
    throw new Error('No Audius discovery nodes available');
  }

  cachedHost = hosts[Math.floor(Math.random() * Math.min(hosts.length, 5))];
  cachedHostAt = now;
  return cachedHost;
}

function mapAudiusTrack(raw, host) {
  if (!raw || !raw.id) return null;
  const artwork =
    raw.artwork?.['150x150'] ||
    raw.artwork?.['480x480'] ||
    raw.user?.profile_picture?.['150x150'] ||
    null;

  return {
    id: `audius:${raw.id}`,
    source: 'audius',
    provider: 'Audius',
    title: raw.title || 'Untitled Track',
    artist: raw.user?.name || raw.user?.handle || 'Unknown Artist',
    artwork,
    duration: typeof raw.duration === 'number' ? raw.duration : 0,
    streamUrl: `${host}/v1/tracks/${encodeURIComponent(raw.id)}/stream?app_name=${APP_NAME}`,
    attribution: raw.user?.handle ? `Audius • @${raw.user.handle}` : 'Audius',
  };
}

async function searchTracks(query, limit = 12) {
  const trimmed = String(query || '').trim();
  if (!trimmed) return [];

  const host = await getDiscoveryHost();
  const url = `${host}/v1/tracks/search?query=${encodeURIComponent(trimmed)}&limit=${limit}&app_name=${APP_NAME}`;
  const res = await fetch(url);
  if (!res.ok) {
    // Invalidate host cache on error so next call retries another node
    cachedHost = null;
    throw new Error(`Audius search failed (${res.status})`);
  }

  const json = await res.json();
  const list = Array.isArray(json?.data) ? json.data : [];
  return list
    .filter((t) => t && t.is_streamable !== false)
    .map((t) => mapAudiusTrack(t, host))
    .filter(Boolean);
}

module.exports = {
  id: 'audius',
  name: 'Audius',
  searchTracks,
};
