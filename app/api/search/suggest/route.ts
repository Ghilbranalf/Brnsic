import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const JUNK_SUGGEST_REGEX =
  /\b(review|unboxing|tutorial|gameplay|walkthrough|reaction|meme|prank|shorts|episode|ep\s*\d+|trailer|movie|film|news|berita|harga|beli|shopee|tokopedia|karaoke|ringtone|10 hours|1 hour)\b/i;

async function fetchJsonTimeout(url: string, options: RequestInit = {}, timeoutMs = 1700): Promise<any | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchTextTimeout(url: string, options: RequestInit = {}, timeoutMs = 1500): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function fetchYtmSuggestions(input: string): Promise<string[]> {
  const data = await fetchJsonTimeout(
    "https://music.youtube.com/youtubei/v1/music/get_search_suggestions?prettyPrint=false",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: "WEB_REMIX",
            clientVersion: "1.20240410.01.00",
            hl: "id",
            gl: "ID"
          }
        },
        input
      })
    },
    1700
  );
  if (!data) return [];

  const queries: string[] = [];
  const seen = new Set<string>();
  const allowJunk = JUNK_SUGGEST_REGEX.test(input);

  for (const section of data.contents || []) {
    const items = section?.searchSuggestionsSectionRenderer?.contents || [];
    for (const item of items) {
      const text = (item?.searchSuggestionRenderer?.suggestion?.runs || [])
        .map((r: any) => r.text || "")
        .join("")
        .trim();
      if (!text) continue;
      if (!allowJunk && JUNK_SUGGEST_REGEX.test(text)) continue;
      const key = text.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        queries.push(text);
      }
    }
  }
  return queries;
}

async function fetchFallbackYouTubeSuggestions(input: string): Promise<string[]> {
  const text = await fetchTextTimeout(
    `https://suggestqueries-clients6.youtube.com/complete/search?client=youtube&ds=yt&hl=id&gl=ID&q=${encodeURIComponent(input)}`,
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
      }
    },
    1400
  );
  if (!text) return [];
  try {
    const match = text.match(/window\.google\.ac\.h\((.*)\)/);
    if (!match) return [];
    const data = JSON.parse(match[1]);
    if (!Array.isArray(data[1])) return [];
    const allowJunk = JUNK_SUGGEST_REGEX.test(input);
    return data[1]
      .map((item: any) => (typeof item?.[0] === "string" ? item[0].trim() : ""))
      .filter((s: string) => s.length > 0 && (allowJunk || !JUNK_SUGGEST_REGEX.test(s)));
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();

  if (q.length < 1) {
    return NextResponse.json({ query: "", queries: [], entities: [] });
  }

  const [ytmQueries, dzTracksRes, dzArtistsRes] = await Promise.all([
    fetchYtmSuggestions(q),
    q.length >= 2
      ? fetchJsonTimeout(`https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=4`, {}, 1500)
      : Promise.resolve(null),
    q.length >= 2
      ? fetchJsonTimeout(`https://api.deezer.com/search/artist?q=${encodeURIComponent(q)}&limit=2`, {}, 1500)
      : Promise.resolve(null)
  ]);

  let queries = ytmQueries;
  if (queries.length < 3) {
    const fallback = await fetchFallbackYouTubeSuggestions(q);
    const seen = new Set(queries.map((x) => x.toLowerCase()));
    for (const s of fallback) {
      if (!seen.has(s.toLowerCase())) {
        seen.add(s.toLowerCase());
        queries.push(s);
      }
      if (queries.length >= 7) break;
    }
  }

  const entities: Array<Record<string, any>> = [];
  const seenEntity = new Set<string>();

  for (const artist of (dzArtistsRes?.data || []).slice(0, 2)) {
    if (!artist?.name) continue;
    const key = `artist::${artist.name.toLowerCase().trim()}`;
    if (seenEntity.has(key)) continue;
    seenEntity.add(key);
    entities.push({
      type: "artist",
      id: `artist-dz-${artist.id}`,
      name: artist.name,
      avatar: artist.picture_medium || artist.picture_big || artist.picture || "",
      nbFan: artist.nb_fan || 0
    });
  }

  for (const track of (dzTracksRes?.data || []).slice(0, 4)) {
    if (!track?.title || !track?.artist?.name) continue;
    const key = `song::${track.artist.name.toLowerCase().trim()}::${track.title.toLowerCase().trim()}`;
    if (seenEntity.has(key)) continue;
    seenEntity.add(key);
    entities.push({
      type: "song",
      trackId: `deezer-${track.id}`,
      trackName: track.title_short || track.title,
      artistName: track.artist.name,
      album: track.album?.title || "Single",
      collectionId: track.album?.id ? `dz-${track.album.id}` : undefined,
      artworkUrl100: track.album?.cover_medium || track.album?.cover_big || track.album?.cover || "",
      duration: track.duration || 210,
      previewUrl: track.preview,
      deezerRank: track.rank || 0
    });
  }

  return NextResponse.json(
    {
      query: q,
      queries: queries.slice(0, 7),
      entities: entities.slice(0, 5)
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600"
      }
    }
  );
}
