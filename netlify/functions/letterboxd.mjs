// Netlify Function: reads your public Letterboxd "watched" list (Letterboxd has no public API
// and blocks browsers via CORS, so the page asks this function instead — same origin, no CORS).
//
//   /.netlify/functions/letterboxd?user=meeer_x&list=watched  -> { total, films: [{ slug, title, year }] }
//   /.netlify/functions/letterboxd?slug=ride-along           -> { poster: "https://a.ltrbxd.com/..." }

const ALLOWED_USERS = ["meeer_x"];
const UA = { "User-Agent": "meeer.lol-stats/1.0 (personal stats page)" };

const decode = s => (s || "")
  .replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">");

// Pull every tag that carries a film slug, tolerant of old/new Letterboxd attribute names.
function parseFilms(html) {
  const out = [];
  const tagRe = /<[^>]*\bdata-(?:item|film)-slug="([^"]+)"[^>]*>/g;
  let m;
  while ((m = tagRe.exec(html))) {
    const tag = m[0], slug = m[1];
    const name = (tag.match(/data-(?:item|film)-name="([^"]*)"/) || [])[1];
    const yearAttr = (tag.match(/data-film-release-year="(\d{4})"/) || [])[1];
    let title = decode(name || slug.replace(/-/g, " "));
    let year = yearAttr || "";
    const ym = title.match(/^(.*)\s\((\d{4})\)$/);   // "Ride Along (2014)"
    if (ym) { title = ym[1]; year = year || ym[2]; }
    out.push({ slug, title, year });
  }
  return out;
}

async function fetchList(user, list) {
  const films = [], seen = new Set();
  for (let page = 1; page <= 10; page++) {
    const url = `https://letterboxd.com/${encodeURIComponent(user)}/list/${encodeURIComponent(list)}/${page > 1 ? `page/${page}/` : ""}`;
    const res = await fetch(url, { headers: UA });
    if (!res.ok) break;
    const found = parseFilms(await res.text()).filter(f => !seen.has(f.slug));
    if (!found.length) break;
    found.forEach(f => { seen.add(f.slug); films.push(f); });
  }
  return films;
}

async function fetchPoster(slug) {
  const res = await fetch(`https://letterboxd.com/film/${encodeURIComponent(slug)}/`, { headers: UA });
  if (!res.ok) return null;
  const html = await res.text();
  const og = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/) ||
             html.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/);
  return og ? decode(og[1]) : null;
}

const json = (obj, status = 200, ttl = 900) => new Response(JSON.stringify(obj), {
  status,
  headers: {
    "Content-Type": "application/json",
    "Cache-Control": `public, max-age=${ttl}`,
    "Netlify-CDN-Cache-Control": `public, max-age=${ttl}, stale-while-revalidate=86400`,
  },
});

export default async (req) => {
  const url = new URL(req.url);

  const slug = url.searchParams.get("slug");
  if (slug) {
    if (!/^[a-z0-9-]+$/.test(slug)) return json({ error: "bad slug" }, 400);
    return json({ poster: await fetchPoster(slug) }, 200, 86400);   // posters rarely change
  }

  const user = url.searchParams.get("user");
  const list = url.searchParams.get("list") || "watched";
  if (!user || !ALLOWED_USERS.includes(user) || !/^[a-z0-9-]+$/.test(list)) return json({ error: "forbidden" }, 403);
  const films = await fetchList(user, list);
  return json({ total: films.length, films });
};
