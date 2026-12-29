import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const JUNK_SUGGEST_REGEX =
  /\b(review|unboxing|tutorial|gameplay|walkthrough|reaction|meme|prank|shorts|episode|ep\s*\d+|trailer|movie|film|news|berita|harga|beli|shopee|tokopedia|karaoke|ringtone|10 hours|1 hour)\b/i;

const VARIANT_SUGGEST_REGEX =
  /\b(pop punk|rock cover|metal cover|koplo|dangdut remix|jedag jedug|slowed|reverb|sped up|nightcore|8d|karaoke|instrumental)\b/i;

interface SuggestArtist {
  id?: number | string;
  name?: string;
  picture?: string;
  picture_medium?: string;
  picture_big?: string;
  nb_fan?: number;
}

interface SuggestTrack {
  id?: number | string;
  title?: string;
  title_short?: string;
  duration?: number;
  preview?: string;
  rank?: number;
  artist?: { name?: string };
  album?: { id?: number | string; title?: string; cover?: string; cover_medium?: string; cover_big?: string };
}

function normalizeStr(s: string): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesQueryTokens(target: string, queryNorm: string, tokens: string[]): boolean {
  const norm = normalizeStr(target);
  if (!norm || !queryNorm) return false;
  if (norm === queryNorm || norm.startsWith(queryNorm) || norm.includes(queryNorm)) return true;
  if (tokens.length === 0) return false;
  return tokens.every((tok) =>
    norm.split(" ").some((w) => w === tok || w.startsWith(tok) || (tok.length >= 3 && w.includes(tok)))
  );
}

async function fetchJsonTimeout<T = Record<string, unknown>>(
  url: string,
  options: RequestInit = {},
  timeoutMs = 1700
): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as T;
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
  const data = await fetchJsonTimeout<{
    contents?: Array<{
      searchSuggestionsSectionRenderer?: {
        contents?: Array<{
          searchSuggestionRenderer?: { suggestion?: { runs?: Array<{ text?: string }> } };
        }>;
      };
    }>;
  }>(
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

  const cleanQueries: string[] = [];
  const variantQueries: string[] = [];
  const seen = new Set<string>();
  const allowJunk = JUNK_SUGGEST_REGEX.test(input);
  const allowVariant = VARIANT_SUGGEST_REGEX.test(input);

  for (const section of data.contents || []) {
    const items = section?.searchSuggestionsSectionRenderer?.contents || [];
    for (const item of items) {
      const text = (item?.searchSuggestionRenderer?.suggestion?.runs || [])
        .map((r) => r.text || "")
        .join("")
        .trim();
      if (!text) continue;
      if (!allowJunk && JUNK_SUGGEST_REGEX.test(text)) continue;
      const key = text.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        if (!allowVariant && VARIANT_SUGGEST_REGEX.test(text)) {
          variantQueries.push(text);
        } else {
          cleanQueries.push(text);
        }
      }
    }
  }
  return [...cleanQueries, ...variantQueries];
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
    const data = JSON.parse(match[1]) as [string, Array<[string, ...unknown[]]>];
    if (!Array.isArray(data[1])) return [];
    const allowJunk = JUNK_SUGGEST_REGEX.test(input);
    return data[1]
      .map((item) => (typeof item?.[0] === "string" ? item[0].trim() : ""))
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

  const qNorm = normalizeStr(q);
  const qTokens = qNorm.split(" ").filter((t) => t.length >= 2);

  const [ytmQueries, dzTracksRes, dzArtistsRes] = await Promise.all([
    fetchYtmSuggestions(q),
    q.length >= 2
      ? fetchJsonTimeout<{ data?: SuggestTrack[] }>(
          `https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=8`,
          {},
          1500
        )
      : Promise.resolve(null),
    q.length >= 2
      ? fetchJsonTimeout<{ data?: SuggestArtist[] }>(
          `https://api.deezer.com/search/artist?q=${encodeURIComponent(q)}&limit=5`,
          {},
          1500
        )
      : Promise.resolve(null)
  ]);

  const queries = [...ytmQueries];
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

  const entities: Array<Record<string, unknown>> = [];
  const seenEntity = new Set<string>();

  // Strict artist relevance filter: prevents unrelated / tiny-fan noise artists (e.g. "Sato Black" for "satu bul")
  const matchedArtists = (dzArtistsRes?.data || [])
    .filter((artist) => {
      if (!artist?.name) return false;
      const aNorm = normalizeStr(artist.name);
      const exactOrPrefix = aNorm === qNorm || aNorm.startsWith(qNorm) || (qNorm.length >= 3 && aNorm.includes(qNorm));
      const tokenMatched = matchesQueryTokens(artist.name, qNorm, qTokens);
      if (!exactOrPrefix && !tokenMatched) return false;
      const fans = artist.nb_fan || 0;
      return aNorm === qNorm || fans >= 500;
    })
    .sort((a, b) => {
      const aExact = normalizeStr(a.name || "") === qNorm ? 1 : 0;
      const bExact = normalizeStr(b.name || "") === qNorm ? 1 : 0;
      if (bExact !== aExact) return bExact - aExact;
      return (b.nb_fan || 0) - (a.nb_fan || 0);
    })
    .slice(0, 2);

  for (const artist of matchedArtists) {
    if (!artist.name) continue;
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

  // Strict track relevance filter + popularity sort so unrelated fuzzy hits never pollute autocomplete
  const matchedTracks = (dzTracksRes?.data || [])
    .filter((track) => {
      const title = track?.title_short || track?.title || "";
      const artist = track?.artist?.name || "";
      if (!title || !artist) return false;
      if (JUNK_SUGGEST_REGEX.test(title)) return false;
      return (
        matchesQueryTokens(title, qNorm, qTokens) ||
        matchesQueryTokens(artist, qNorm, qTokens) ||
        matchesQueryTokens(`${artist} ${title}`, qNorm, qTokens)
      );
    })
    .sort((a, b) => {
      const aTitle = normalizeStr(a.title_short || a.title || "");
      const bTitle = normalizeStr(b.title_short || b.title || "");
      const aScore =
        (aTitle === qNorm ? 4000 : aTitle.startsWith(qNorm) ? 2500 : 0) +
        Math.min(1500, Math.round((a.rank || 0) / 500));
      const bScore =
        (bTitle === qNorm ? 4000 : bTitle.startsWith(qNorm) ? 2500 : 0) +
        Math.min(1500, Math.round((b.rank || 0) / 500));
      return bScore - aScore;
    })
    .slice(0, 4);

  for (const track of matchedTracks) {
    const title = track.title_short || track.title || "";
    const artist = track.artist?.name || "";
    const key = `song::${artist.toLowerCase().trim()}::${title.toLowerCase().trim()}`;
    if (seenEntity.has(key)) continue;
    seenEntity.add(key);
    entities.push({
      type: "song",
      trackId: `deezer-${track.id}`,
      trackName: title,
      artistName: artist,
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
