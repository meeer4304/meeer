
// Netlify Function: Letterboxd watched list and poster proxy.

const ALLOWED_USERS = ["meeer_x"];
const UA = { "User-Agent": "meeer.lol-stats/1.0 (personal stats page)" };

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "https://www.meeer.lol",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin",
};

const decode = s => (s || "")
  .replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">");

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

    const ym = title.match(/^(.*)\s\((\d{4})\)$/);
    if (ym) {
      title = ym[1];
      year = year || ym[2];
    }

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

    found.forEach(f => {
      seen.add(f.slug);
      films.push(f);
    });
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
    ...CORS_HEADERS,
    "Content-Type": "application/json",
    "Cache-Control": `public, max-age=${ttl}`,
    "Netlify-CDN-Cache-Control": `public, max-age=${ttl}, stale-while-revalidate=86400`,
  },
});

export default async (req) => {
  // Handle browser CORS preflight.
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: CORS_HEADERS,
    });
  }

  try {
    const url = new URL(req.url);

    const slug = url.searchParams.get("slug");

    if (slug) {
      if (!/^[a-z0-9-]+$/.test(slug)) {
        return json({ error: "bad slug" }, 400);
      }

      return json({ poster: await fetchPoster(slug) }, 200, 86400);
    }

    const user = url.searchParams.get("user");
    const list = url.searchParams.get("list") || "watched";

    if (!user || !ALLOWED_USERS.includes(user) || !/^[a-z0-9-]+$/.test(list)) {
      return json({ error: "forbidden" }, 403);
    }

    const films = await fetchList(user, list);

    return json({ total: films.length, films });

  } catch (error) {
    console.error("Letterboxd function error:", error);

    return json({
      error: "Letterboxd temporarily unavailable",
      details: String(error?.message || error),
    }, 502);
  }
};
