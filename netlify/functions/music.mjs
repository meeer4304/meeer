// stats.fm-only music provider for stats.meeer.lol.
// No Last.fm integration or API key is required.

const STATSDOTFM_USER_ID = "1fq150si7yv8askeso5dr1lcv";
const STATSDOTFM_API = "https://api.stats.fm/api/v1";

// stats.fm's API accepts range=weeks (last 4 weeks), months (last 6 months) and lifetime.
// ("4weeks", "6months" and "year" are NOT valid values and make the API reject the request.)
// Each site period lists query strings to try in order; the first that works wins.
const DAY = 86400000;
const sinceDays = (n) => `after=${Date.now() - n * DAY}&before=${Date.now()}`;
const statsfmRanges = (period) => ({
  "7day": ["range=weeks"],
  "1month": ["range=weeks"],
  "3month": ["range=months"],
  // no native 1-year range: try a custom date window, fall back to 6 months
  "12month": [sinceDays(365), "range=months"],
  overall: ["range=lifetime"],
}[period] || ["range=lifetime"]);
const STATSDOTFM_RANGES = { "7day": 1, "1month": 1, "3month": 1, "12month": 1, overall: 1 };

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "public, max-age=20, stale-while-revalidate=40",
  },
});

async function getJsonOnce(url, timeout = 8000) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    headers: { accept: "application/json", "user-agent": "stats.meeer.lol/1.0 (stats.fm integration)" },
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; }
  catch { data = { raw: raw.slice(0, 500) }; }
  if (!response.ok) {
    const message = data?.message || data?.error_description || data?.error || data?.raw;
    const err = new Error(`stats.fm upstream ${response.status}${message ? `: ${String(message).slice(0, 350)}` : ""}`);
    err.status = response.status;
    throw err;
  }
  if (data?.error) throw new Error(data.message || String(data.error));
  return data;
}
// Retries rate limits (429), upstream 5xx and network errors; gives up right away on other 4xx.
async function getJson(url, timeout = 8000) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await getJsonOnce(url, timeout); }
    catch (error) {
      lastError = error;
      const status = error?.status;
      if (status && status < 500 && status !== 429) throw error;
      await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  throw lastError;
}

function itemsOf(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.item)) return data.item;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}
function imageOf(x) {
  const raw = x?.image || x?.images || x?.album?.image || x?.track?.album?.image || x?.albums?.[0]?.image;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    const last = raw.at(-1);
    return typeof last === "string" ? last : last?.url || last?.["#text"] || "";
  }
  return raw?.url || raw?.["#text"] || "";
}
function artistNames(x) {
  const raw = x?.artists || x?.artist || x?.track?.artists || x?.track?.artist || x?.album?.artists || x?.album?.artist;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) return raw.map(a => a?.name).filter(Boolean).join(", ");
  return raw?.name || "";
}
function statsFmTrack(item) {
  const track = item?.track || item;
  const album = track?.albums?.[0] || track?.album || item?.album || {};
  return {
    name: track?.name || track?.title || "Unknown track",
    artist: artistNames(track) || artistNames(item) || "Unknown artist",
    album: album?.name || "",
    image: album?.image || imageOf(track) || imageOf(item),
    url: track?.externalIds?.spotify?.[0] ? `https://open.spotify.com/track/${track.externalIds.spotify[0]}` : `https://stats.fm/user/${STATSDOTFM_USER_ID}`,
    nowPlaying: false,
    uts: item?.endTime ? Math.floor(Date.parse(item.endTime) / 1000) : (Number(item?.timestamp || item?.playedAt) || null),
  };
}
function normalizeStatsFmItems(data, type) {
  return itemsOf(data).slice(0, type === "artists" ? 10 : 9).map((entry, i) => {
    const entity = type === "artists" ? (entry?.artist || entry) : (entry?.album || entry);
    const trackArtist = type === "albums" ? artistNames(entity) || artistNames(entry) : entity?.name;
    const externalId = entity?.externalIds?.spotify?.[0];
    return {
      name: entity?.name || entity?.title || "Unknown",
      artist: type === "albums" ? (trackArtist || "") : "",
      playcount: Number(entry?.streams ?? entry?.count ?? entry?.streamCount ?? entry?.playcount ?? 0) || 0,
      playedMs: Number(entry?.playedMs ?? entry?.durationMs ?? 0) || 0,
      position: Number(entry?.position) || i + 1,
      image: imageOf(entity) || imageOf(entry),
      url: externalId ? (type === "artists" ? `https://open.spotify.com/artist/${externalId}` : `https://open.spotify.com/album/${externalId}`) : `https://stats.fm/user/${STATSDOTFM_USER_ID}`,
    };
  });
}
async function statsfm(type, period, debug = false) {
  const id = encodeURIComponent(STATSDOTFM_USER_ID);
  const base = `${STATSDOTFM_API}/users/${id}`;

  if (type === "now") {
    // /streams/current returns a single object ({ item: {...} }), not a list, and is empty/404
    // when nothing is playing. Fall back to the most recent completed stream in that case.
    let item = null;
    try {
      const cur = await getJson(`${base}/streams/current`);
      const c = cur?.item ?? cur?.items ?? cur;
      const one = Array.isArray(c) ? c[0] : c;
      if (one && (one.track || one.name) && one.isPlaying !== false) item = one;
    } catch {}
    let live = !!item;
    if (!item) {
      const recent = await getJson(`${base}/streams/recent?limit=1`);
      item = itemsOf(recent)[0] || null;
      if (!item) throw new Error("No public stats.fm recent stream");
    }
    const track = statsFmTrack(item);
    track.nowPlaying = live;
    // stats.fm only logs a stream when it finishes, and /current is often empty for
    // some accounts. A stream that ended in the last 4 minutes means you're still listening.
    if (!live && track.uts && Date.now() / 1000 - track.uts < 240) track.nowPlaying = true;
    return { provider: "stats.fm", track };
  }

  if (type === "stats") {
    const [statsRes, artistRes, trackRes, weekRes] = await Promise.allSettled([
      getJson(`${base}/streams/stats?range=lifetime`),
      getJson(`${base}/top/artists?range=lifetime&limit=1`),
      getJson(`${base}/top/tracks?range=lifetime&limit=1`),
      getJson(`${base}/streams/stats?range=weeks`),
    ]);
    if (statsRes.status === "rejected") throw statsRes.reason;
    const statsData = statsRes.value;
    const artistData = artistRes.status === "fulfilled" ? artistRes.value : null;
    const trackData = trackRes.status === "fulfilled" ? trackRes.value : null;
    const weekData = weekRes.status === "fulfilled" ? weekRes.value : null;
    const weekCount = Number(weekData?.items?.count) || 0;
    const totals = statsData?.items || {};
    const cardinality = totals?.cardinality || {};
    const playedMs = totals?.playedMs || {};
    const topArtistEntry = itemsOf(artistData)[0];
    const topTrackEntry = itemsOf(trackData)[0];
    const topTrack = topTrackEntry?.track || topTrackEntry;
    return { provider: "stats.fm", stats: {
      total: Number(totals.count) || 0,
      artists: Number(cardinality.artists) || 0,
      tracks: Number(cardinality.tracks) || 0,
      albums: Number(cardinality.albums) || 0,
      listeningMs: Number(playedMs.sum || totals.durationMs) || 0,
      registered: Math.floor(Date.UTC(2018, 0, 1) / 1000), // listening since 2018
      perDay: weekCount ? weekCount / 28 : null,             // average over the last 4 weeks
      topArtist: topArtistEntry?.artist?.name || topArtistEntry?.name || "—",
      topTrack: topTrack?.name || topTrack?.title || "—",
    } };
  }

  const limit = type === "artists" ? 10 : 9;
  let data, lastError;
  search:
  for (const query of statsfmRanges(period)) {
    for (const extra of ["&orderBy=COUNT", ""]) {
      try {
        data = await getJson(`${base}/top/${type}?${query}${extra}&limit=${limit}`);
        if (itemsOf(data).length) break search;
      } catch (error) { lastError = error; }
    }
  }
  if (!itemsOf(data).length) throw lastError || new Error(`No public stats.fm ${type}`);
  const items = normalizeStatsFmItems(data, type);
  return { provider: "stats.fm", items, ...(debug ? { debug: { firstRaw: itemsOf(data)[0] } } : {}) };
}

export default async (request) => {
  const url = new URL(request.url);
  const type = url.searchParams.get("type") || "now";
  const period = url.searchParams.get("period") || "1month";
  if (!["now", "stats", "artists", "albums"].includes(type)) return json({ error: "Unknown music data type" }, 400);
  if (type !== "now" && type !== "stats" && !Object.hasOwn(STATSDOTFM_RANGES, period)) {
    return json({ error: "Invalid period" }, 400);
  }

  try {
    const data = await statsfm(type, period, url.searchParams.has("debug"));
    return json({ ...data, provider: "stats.fm" });
  } catch (error) {
    return json({
      error: type === "albums"
        ? "stats.fm could not return top albums. Top albums require stats.fm Plus; otherwise check the upstream error below."
        : "stats.fm music data is temporarily unavailable.",
      details: { statsfm: String(error?.message || error), type, period, ranges: statsfmRanges(period) },
    }, 502);
  }
};
