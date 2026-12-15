// Updates Open Graph / Twitter metadata using the latest public stats.fm stream.

const STATSDOTFM_USER_ID = "1fq150si7yv8askeso5dr1lcv";
const STATSDOTFM_API = "https://api.stats.fm/api/v1";

async function readJson(url, timeout = 1800) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`upstream ${response.status}`);
  const data = await response.json();
  if (data?.error) throw new Error(data.message || "API error");
  return data;
}

function itemsOf(data) {
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.item)) return data.item;
  if (Array.isArray(data)) return data;
  return [];
}
async function getStatsFmTrack() {
  const id = encodeURIComponent(STATSDOTFM_USER_ID);
  let item = null, live = true;
  try { item = itemsOf(await readJson(`${STATSDOTFM_API}/users/${id}/streams/current?limit=1`))[0] || null; }
  catch { live = false; }
  if (!item) {
    live = false;
    item = itemsOf(await readJson(`${STATSDOTFM_API}/users/${id}/streams/recent?limit=1`))[0] || null;
  }
  if (!item) throw new Error("No public stats.fm stream");
  const track = item.track || item;
  const album = track.albums?.[0] || track.album || item.album || {};
  const artistData = track.artists || track.artist || [];
  const artist = Array.isArray(artistData) ? artistData.map(a => a?.name).filter(Boolean).join(", ") : (artistData?.name || artistData || "");
  return {
    name: track.name || track.title || "music",
    artist,
    image: album.image || track.image || "",
    live,
    uts: item.endTime ? Math.floor(Date.parse(item.endTime) / 1000) : (Number(item.timestamp || item.playedAt) || null),
  };
}

export default async (request, context) => {
  const url = new URL(request.url);
  if (request.method !== "GET" || (url.pathname !== "/stats" && url.pathname !== "/stats/" && url.pathname !== "/stats/index.html")) return context.next();
  const response = await context.next();
  const html = await response.text();

  try {
    const track = await getStatsFmTrack();
    const provider = "stats.fm";

    const trackName = track.name || "music";
    const artist = track.artist || "";
    let description;
    if (track.live) description = `listening to ${trackName}${artist ? ` by ${artist}` : ""}`;
    else if (track.uts) {
      const raw = Number(track.uts);
      const uts = raw > 1e12 ? raw / 1000 : raw;
      const seconds = Math.max(1, Math.floor(Date.now() / 1000 - uts));
      let ago = `${seconds}s ago`;
      if (seconds >= 86400) ago = `${Math.floor(seconds / 86400)}d ago`;
      else if (seconds >= 3600) ago = `${Math.floor(seconds / 3600)}h ago`;
      else if (seconds >= 60) ago = `${Math.floor(seconds / 60)}m ago`;
      description = `last played ${trackName}${artist ? ` by ${artist}` : ""} · ${ago}`;
    } else description = `last played ${trackName}${artist ? ` by ${artist}` : ""}`;

    const escapeAttr = value => String(value || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const safeDescription = escapeAttr(description);
    let updated = html
      .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${safeDescription}">`)
      .replace(/<meta name="twitter:description" content="[^"]*">/, `<meta name="twitter:description" content="${safeDescription}">`)
      .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${safeDescription}">`);

    if (track.image?.startsWith("http")) {
      const safeImage = escapeAttr(track.image);
      updated = updated
        .replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${safeImage}">`)
        .replace(/<meta name="twitter:image" content="[^"]*">/, `<meta name="twitter:image" content="${safeImage}">`);
    }
    updated = updated.replace(/<meta name="music:source" content="[^"]*">/, `<meta name="music:source" content="${provider}">`);
    const headers = new Headers(response.headers);
    headers.set("content-type", "text/html; charset=utf-8");
    headers.set("cache-control", "public, max-age=0, must-revalidate");
    headers.set("netlify-cdn-cache-control", "public, max-age=15, stale-while-revalidate=30");
    return new Response(updated, { status: response.status, headers });
  } catch {
    return new Response(html, response);
  }
};
