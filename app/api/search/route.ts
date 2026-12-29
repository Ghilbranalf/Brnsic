import { NextResponse } from "next/server";
import { searchPackagedAudio } from "@/lib/hls/library";

export const dynamic = "force-dynamic";

// Damerau-Levenshtein Distance with transpose support for typo tolerance
function levenshteinDistance(s1: string, s2: string): number {
  const m = s1.length;
  const n = s2.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
        dp[i - 1][j - 1] + cost // substitution
      );

      // Transposition (e.g. "teh" -> "the", "blach" -> "bleach")
      if (i > 1 && j > 1 && s1[i - 1] === s2[j - 2] && s1[i - 2] === s2[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + cost);
      }
    }
  }
  return dp[m][n];
}

// Global & Indonesian Music Lexicon for instant typo auto-correction & prefix search
const KNOWN_ARTISTS: string[] = [
  "justin bieber", "bernadya", "sal priadi", "hindia", "juicy luicy", "mahalini", "tulus",
  "sheila on 7", "dewa 19", "nadin amizah", "denny caknan", "guyon waton",
  "happy asmara", "ndx a.k.a.", "for revenge", ".feast", "pamungkas", "fourtwnty",
  "rio clappy", "nadhif basalamah", "raisa", "kunto aji", "yura yunita",
  "adrian khalif", "fabio asher", "ziva magnolya", "rizky febian", "keisya levronka",
  "anggi marito", "idgitaf", "barasuara", "padi", "noah", "peterpan", "ari lasso",
  "anji", "the lantis", "d'masiv", "letto", "ungu", "kerispatih", "naif",
  "gilga sahid", "ndarboy genk", "woro widowati", "maliq & d'essentials",
  "tiara andini", "lyodra", "raim laode", "slank", "gigi", "ada band",
  "my chemical romance", "mcr", "coldplay", "taylor swift", "billie eilish",
  "bruno mars", "lady gaga", "queen", "oasis", "the weeknd", "ed sheeran",
  "ariana grande", "olivia rodrigo", "sabrina carpenter", "post malone", "maroon 5",
  "bts", "blackpink", "newjeans", "dua lipa", "harry styles", "eminem", "drake",
  "kendrick lamar", "rex orange county", "wave to earth", "sza", "avicii", "alan walker",
  "green day", "linkin park", "nirvana", "twenty one pilots", "radiohead", "the 1975",
  "xxxtentacion", "martin garrix", "6sentani", "luis fonsi", "daddy yankee", "juice wrld", "travis scott"
];

// Verified High-Res Artist Avatars (600x600 HD)
const VERIFIED_ARTIST_AVATARS: Record<string, string> = {
  "sal priadi": "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/fa/a8/4c/faa84c4f-0f09-3730-6460-8c53e9dc159d/cover.jpg/600x600bb.jpg",
  "bernadya": "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/d8/bb/8c/d8bb8c81-ddb9-e427-a18b-c385afae12c2/23UMGIM65225.rgb.jpg/600x600bb.jpg",
  "hindia": "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/57/f8/d2/57f8d295-5ea9-f7b2-70ff-9494ce50fc5c/cover.jpg/600x600bb.jpg",
  "justin bieber": "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/73/08/1a/73081a96-0f7c-b5f8-2757-5c17fb714323/12UMGIM31899.rgb.jpg/600x600bb.jpg",
  "bruno mars": "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/ed/46/bf/ed46bf4e-7cb9-965a-54f3-03059977fe6c/075679589293.jpg/600x600bb.jpg",
  "taylor swift": "https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/49/3d/ab/493dab54-f920-9043-6181-80993b8116c9/19UMGIM53909.rgb.jpg/600x600bb.jpg",
  "billie eilish": "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/92/9f/69/929f69f1-9977-3a44-d674-11f70c852d1b/24UMGIM36186.rgb.jpg/600x600bb.jpg",
  "the weeknd": "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/db/28/e7/db28e7c3-f53a-76c8-eaa4-d92a22e4f160/23UMGIM72115.rgb.jpg/600x600bb.jpg",
  "coldplay": "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/0c/82/48/0c8248a8-4a5b-d30d-8056-f32d650d2fc9/190295978068.jpg/600x600bb.jpg",
  "ed sheeran": "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/f0/bc/a9/f0bca9a9-47bc-ec59-0f28-361b7ef5bfde/12UMDIM01011.rgb.jpg/600x600bb.jpg",
  "ariana grande": "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/d6/21/2d/d6212d80-242c-3ddb-8b66-a722b3937b79/26UM1IM38195.rgb.jpg/600x600bb.jpg",
  "olivia rodrigo": "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/1d/1b/f9/1d1bf9b1-44c6-9a6c-6ffb-c158488c06ce/26UMGIM39303.rgb.jpg/600x600bb.jpg",
  "sabrina carpenter": "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/ae/c6/58/aec6589c-f5cf-0d81-2727-bc8775e34049/25UMGIM76990.rgb.jpg/600x600bb.jpg",
  "dua lipa": "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/82/89/15/828915ea-d716-61c4-3de7-ef00c1f800fb/5054197853630.jpg/600x600bb.jpg",
  "niki": "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/6e/ff/43/6eff434b-8a53-3704-41d9-9cf34cb57f41/190296083709.jpg/600x600bb.jpg",
  "bts": "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/ce/fb/eb/cefbebd4-d53b-8d6c-33cf-2ee55408bd79/8804775077494_Cover.jpg/600x600bb.jpg",
  "blackpink": "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/ee/5e/74/ee5e747e-52e5-458c-e850-0ed3d703b184/8809519880736.jpg/600x600bb.jpg",
  "newjeans": "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/ab/ce/d6/abced6f6-2b90-c230-eb4b-e146734a3a22/196922907821_Cover.jpg/600x600bb.jpg",
  "post malone": "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/cd/78/35/cd783589-6ab9-8d51-d99e-308bee672e6f/26UM1IM40196.rgb.jpg/600x600bb.jpg",
  "maroon 5": "https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/d3/b1/f9/d3b1f91c-f2c0-7cc8-97fb-035db64b0ab2/12UMGIM26179.rgb.jpg/600x600bb.jpg",
  "my chemical romance": "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/42/58/f7/4258f7bb-eb5b-62b8-573d-6200df0fe3e1/093624917731.jpg/600x600bb.jpg",
  "mcr": "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/42/58/f7/4258f7bb-eb5b-62b8-573d-6200df0fe3e1/093624917731.jpg/600x600bb.jpg",
  "queen": "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/b0/ca/05/b0ca05aa-29c9-4e01-5a16-f6fa06bce05c/602527594347.jpg/600x600bb.jpg",
  "oasis": "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/91/9d/c6/919dc6db-73f5-48ab-5e68-1d746c3d3042/4550795884898_cover.png/600x600bb.jpg",
  "sheila on 7": "https://is1-ssl.mzstatic.com/image/thumb/Music/ce/e0/61/mzi.jgqtztab.jpg/600x600bb.jpg",
  "dewa 19": "https://is1-ssl.mzstatic.com/image/thumb/Features/v4/64/35/40/643540a2-a05e-3e86-d9ee-da970c76cf8e/V4HttpAssetRepositoryClient-ticket.fxqmvnbz.jpg-3996104797570655989.jpg/600x600bb.jpg",
  "tulus": "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/bb/12/3e/bb123e64-7747-78f3-ce81-8b04bfe30e73/cover.jpg/600x600bb.jpg",
  "juicy luicy": "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/26/0c/be/260cbe21-9d2d-a2ab-3391-f8fde6ad6840/198704005169_Cover.jpg/600x600bb.jpg",
  "mahalini": "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/bb/dd/66/bbdd66d0-f0f4-bad8-b15b-ef0b8754da5b/cover.jpg/600x600bb.jpg",
  "nadin amizah": "https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/1d/10/9b/1d109b17-1bbf-1894-e774-4d9ad6baa7b3/cover.jpg/600x600bb.jpg",
  "xxxtentacion": "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/bf/16/be/bf16be88-3486-3536-bb15-beaa293ea2eb/00842812106654.rgb.jpg/600x600bb.jpg",
  "martin garrix": "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/6e/1e/f0/6e1ef055-195a-bb73-d5a8-5926058366a5/8712944577525.png/600x600bb.jpg",
  "luis fonsi": "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/bf/20/00/bf2000c0-6d45-6677-ee87-aa97a5a3a7c6/00602557434720.rgb.jpg/600x600bb.jpg",
  "daddy yankee": "https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/4a/6c/fb/4a6cfb1c-79cf-939e-2ce0-0b6ec86beee2/22UMGIM25828.rgb.jpg/600x600bb.jpg",
  "6sentani": "https://i.ytimg.com/vi/iQ7gbcjob3w/hq720.jpg"
};

const KNOWN_TOP_SONGS: Array<{ title: string; artist: string; popularity: number }> = [
  { title: "Despacito", artist: "Luis Fonsi & Daddy Yankee", popularity: 100 },
  { title: "Only Siji", artist: "6sentani", popularity: 100 },
  { title: "SAD!", artist: "XXXTENTACION", popularity: 100 },
  { title: "Moonlight", artist: "XXXTENTACION", popularity: 100 },
  { title: "Jocelyn Flores", artist: "XXXTENTACION", popularity: 100 },
  { title: "changes", artist: "XXXTENTACION", popularity: 100 },
  { title: "Animals", artist: "Martin Garrix", popularity: 100 },
  { title: "Faded", artist: "Alan Walker", popularity: 100 },
  { title: "Helena", artist: "My Chemical Romance", popularity: 100 },
  { title: "Welcome to the Black Parade", artist: "My Chemical Romance", popularity: 100 },
  { title: "Baby", artist: "Justin Bieber", popularity: 100 },
  { title: "STAY", artist: "The Kid LAROI & Justin Bieber", popularity: 100 },
  { title: "Ghost", artist: "Justin Bieber", popularity: 98 },
  { title: "Peaches", artist: "Justin Bieber", popularity: 97 },
  { title: "Gala Bunga Matahari", artist: "Sal Priadi", popularity: 100 },
  { title: "Dari Planet Lain", artist: "Sal Priadi", popularity: 95 },
  { title: "Mesra-mesraannya kecil-kecilan dulu", artist: "Sal Priadi", popularity: 90 },
  { title: "Satu Bulan", artist: "Bernadya", popularity: 100 },
  { title: "Untungnya, Hidup Harus Tetap Berjalan", artist: "Bernadya", popularity: 98 },
  { title: "Kata Mereka Ini Berlebihan", artist: "Bernadya", popularity: 92 },
  { title: "Kini Mereka Tahu", artist: "Bernadya", popularity: 90 },
  { title: "Apa Mungkin", artist: "Bernadya", popularity: 92 },
  { title: "Evaluasi", artist: "Hindia", popularity: 98 },
  { title: "Cincin", artist: "Hindia", popularity: 94 },
  { title: "Secukupnya", artist: "Hindia", popularity: 92 },
  { title: "Rumah Ke Rumah", artist: "Hindia", popularity: 92 },
  { title: "Berdansalah, Karir Ini Tak Ada Artinya", artist: "Hindia", popularity: 95 },
  { title: "Tampar", artist: "Juicy Luicy", popularity: 98 },
  { title: "Lantas", artist: "Juicy Luicy", popularity: 96 },
  { title: "Sialan", artist: "Adrian Khalif, Juicy Luicy", popularity: 98 },
  { title: "Mati-Matian", artist: "Mahalini", popularity: 97 },
  { title: "Sial", artist: "Mahalini", popularity: 96 },
  { title: "Hati-Hati di Jalan", artist: "Tulus", popularity: 99 },
  { title: "Monokrom", artist: "Tulus", popularity: 95 },
  { title: "Rayuan Perempuan Gila", artist: "Nadin Amizah", popularity: 96 },
  { title: "Dan...", artist: "Sheila On 7", popularity: 99 },
  { title: "Sephia", artist: "Sheila On 7", popularity: 96 },
  { title: "Kangen", artist: "Dewa 19", popularity: 99 },
  { title: "Pupus", artist: "Dewa 19", popularity: 98 },
  { title: "Risalah Hati", artist: "Dewa 19", popularity: 97 },
  { title: "Separuh Nafas", artist: "Dewa 19", popularity: 97 },
  { title: "Die With A Smile", artist: "Lady Gaga, Bruno Mars", popularity: 100 },
  { title: "Birds of a Feather", artist: "Billie Eilish", popularity: 100 },
  { title: "Espresso", artist: "Sabrina Carpenter", popularity: 100 },
  { title: "Taste", artist: "Sabrina Carpenter", popularity: 98 },
  { title: "Yellow", artist: "Coldplay", popularity: 99 },
  { title: "Fix You", artist: "Coldplay", popularity: 98 },
  { title: "Viva La Vida", artist: "Coldplay", popularity: 99 },
  { title: "Bohemian Rhapsody", artist: "Queen", popularity: 100 },
  { title: "Wonderwall", artist: "Oasis", popularity: 100 },
  { title: "Seasons", artist: "wave to earth", popularity: 98 },
  { title: "bad", artist: "wave to earth", popularity: 96 }
];

const JUNK_SEARCH_REGEX = /\b(karaoke|instrumental|tribute|parody|parodi|reaction|workout|gym mix|fitness|running mix|sped up|slowed|reverb|8d audio|nightcore|1 hour|10 hours|ringtone|lullaby)\b/i;
const VARIANT_REGEX = /\b(live|acoustic|akustik|remix|remixed|cover|demo|radio edit|extended|sped up|slowed|reverb|instrumental|karaoke|unplugged|stripped|orchestral|piano version|guitar version|lo-fi|lofi)\b/i;

function normalizeText(s: string): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripTitleExtras(title: string): string {
  return (title || "")
    .replace(/\s*[\(\[](feat\.?|ft\.?|official|audio|music video|video|lyric|lyrics|mv|visualizer|lirik|remaster(?:ed)?(?:\s*\d{4})?|single version|album version|explicit|clean)[^\)\]]*[\)\]]/gi, "")
    .replace(/\s+-\s+(single|remaster(?:ed)?(?:\s*\d{4})?|ep)$/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWholeWord(text: string, word: string): boolean {
  if (!text || !word) return false;
  return new RegExp(`(?:^|\\s)${escapeRegExp(word)}(?:$|\\s)`).test(text);
}

function hasWordPrefix(text: string, prefix: string): boolean {
  if (!text || !prefix) return false;
  return new RegExp(`(?:^|\\s)${escapeRegExp(prefix)}`).test(text);
}

function normalizePhonetic(s: string): string {
  return normalizeText(s)
    .replace(/\bgweh\b/g, "gueh")
    .replace(/\bguwe\b/g, "gue")
    .replace(/\bgw\b/g, "gue")
    .replace(/(?<=\S)\s+(?:dan|and)\s+(?=\S)/g, " ")
    .replace(/\b(?:ft|feat)\b/g, " ")
    .replace(/dj/g, "j")
    .replace(/tj/g, "c")
    .replace(/\s+/g, " ")
    .trim();
}

function parsePlayCount(raw?: string): number {
  if (!raw || typeof raw !== "string") return 0;
  const text = raw.replace(/\u00a0/g, " ").trim();
  if (!text) return 0;

  // Compact formats: "110M plays", "2.1B", "528K", "110 jt", "683 rb", "2,1 M"
  const compact = text.match(/(\d+(?:[.,]\d+)?)\s*(b|m|k|jt|rb)\b/i);
  if (compact) {
    const num = parseFloat(compact[1].replace(",", "."));
    if (!Number.isFinite(num)) return 0;
    const unit = compact[2].toLowerCase();
    // Note: in Indonesian ("ditonton"/"pemutaran"), "M" = Miliar (1e9); in English, "M" = Million (1e6)
    const isIndoUnit = /pemutaran|ditonton/i.test(text);
    if (unit === "b") return Math.round(num * 1_000_000_000);
    if (unit === "m") return Math.round(num * (isIndoUnit ? 1_000_000_000 : 1_000_000));
    if (unit === "jt") return Math.round(num * 1_000_000);
    if (unit === "k" || unit === "rb") return Math.round(num * 1_000);
  }

  // Exact formatted numbers: "62.704.393 x ditonton" or "1,246,172 views"
  const digits = text.replace(/[^\d]/g, "");
  if (digits.length > 0) {
    const val = parseInt(digits, 10);
    return Number.isFinite(val) ? val : 0;
  }
  return 0;
}

function parseDurationSec(durStr?: string): number {
  if (!durStr) return 210;
  const clean = durStr.trim().replace(/\./g, ":");
  const dp = clean.split(":").map((x) => parseInt(x, 10));
  if (dp.some((n) => Number.isNaN(n))) return 210;
  if (dp.length === 2) return dp[0] * 60 + dp[1];
  if (dp.length === 3) return dp[0] * 3600 + dp[1] * 60 + dp[2];
  return 210;
}

function upscaleYtmThumb(url?: string): string {
  if (!url) return "";
  if (url.includes("googleusercontent.com")) {
    return url.replace(/=w\d+-h\d+[^&]*/i, "=w544-h544-l90-rj");
  }
  return url;
}

function extractParentheticalParts(title: string): { outside: string; inside: string[] } {
  const inside: string[] = [];
  const outside = (title || "")
    .replace(/[\(\[]([^\)\]]+)[\)\]]/g, (_, inner) => {
      const rawInner = String(inner || "").trim();
      // Ignore featured artist credits & metadata tags — only keep real alternate subtitles like "(My Mine Gueh)" or "(Sakit Dadaku)"
      if (!/^(?:feat\.?|ft\.?|with|official|audio|video|lyric|lyrics|mv|lirik|remaster|live|acoustic|remix|version|edit|explicit|clean|deluxe|bonus|from\s)/i.test(rawInner)) {
        const cleaned = normalizeText(rawInner);
        if (cleaned && cleaned.length >= 2) inside.push(cleaned);
      }
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim();
  return { outside: normalizeText(outside), inside };
}

async function fetchJsonTimeout(url: string, options: RequestInit = {}, timeoutMs = 2800): Promise<any | null> {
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

// Official YouTube Music (WEB_REMIX) Song Search: understands acronyms, slang, typos & real play counts!
async function searchYouTubeMusicSongs(query: string): Promise<any[]> {
  try {
    const url = "https://music.youtube.com/youtubei/v1/search?prettyPrint=false";
    const body = {
      context: {
        client: { clientName: "WEB_REMIX", clientVersion: "1.20240410.01.00", hl: "en", gl: "ID" }
      },
      query,
      params: "EgWKAQIIAWoMEAMQBBAJEAoQBRAV"
    };
    const data = await fetchJsonTimeout(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        },
        body: JSON.stringify(body),
        next: { revalidate: 3600 }
      },
      2800
    );
    if (!data) return [];

    const items: any[] = [];
    const seenIds = new Set<string>();
    const queryIsJunk = JUNK_SEARCH_REGEX.test(query);

    const walk = (o: any) => {
      if (!o || typeof o !== "object" || items.length >= 15) return;
      if (o.musicResponsiveListItemRenderer) {
        const r = o.musicResponsiveListItemRenderer;
        const vid =
          r.playlistItemData?.videoId ||
          r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;
        if (vid && !seenIds.has(vid)) {
          const cols: string[] = (r.flexColumns || []).map((c: any) =>
            (c.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [])
              .map((x: any) => x.text || "")
              .join("")
              .trim()
          );
          const title = (cols[0] || "").trim();
          const metaLine = (cols[1] || "").trim();
          const playsLine = (cols[2] || "").trim();

          if (title && (queryIsJunk || !JUNK_SEARCH_REGEX.test(title))) {
            const parts = metaLine
              .split("•")
              .map((p) => p.trim())
              .filter(Boolean)
              .filter((p) => !/^(song|video|single|ep)$/i.test(p));

            let artist = parts[0] || "";
            let album = "Single";
            let durStr = "";

            for (let i = 1; i < parts.length; i++) {
              const part = parts[i];
              if (/^\d{1,2}[:.]\d{2}(?:[:.]\d{2})?$/.test(part)) {
                durStr = part;
              } else if (!/plays|views|pemutaran|ditonton/i.test(part) && album === "Single") {
                album = part;
              }
            }

            const durSec = parseDurationSec(durStr);
            if (artist && durSec >= 40 && durSec <= 900) {
              const thumbs = r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
              const rawThumb = thumbs[thumbs.length - 1]?.url || "";
              const playCount = parsePlayCount(playsLine || metaLine);
              seenIds.add(vid);
              items.push({
                trackId: `ytm-${vid}`,
                trackName: title,
                artistName: artist.replace(/\s*-\s*topic/i, "").trim(),
                album,
                collectionId: undefined,
                artworkUrl100: upscaleYtmThumb(rawThumb) || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                duration: durSec,
                youtubeId: vid,
                playCount,
                ytmRank: items.length,
                source: "ytm-official"
              });
            }
          }
        }
      }
      for (const k of Object.keys(o)) walk(o[k]);
    };
    walk(data);
    return items;
  } catch {
    return [];
  }
}

// Unfiltered YouTube Music search: extracts Google/YTM neural spell-check ("showingResultsFor" / "didYouMean")
// AND YTM's official Top Result card (musicCardShelfRenderer) for global & Indonesian typo resilience.
async function searchYouTubeMusicOverview(query: string): Promise<{
  correctedQuery: string | null;
  topCardSong: any | null;
}> {
  try {
    const url = "https://music.youtube.com/youtubei/v1/search?prettyPrint=false";
    const body = {
      context: {
        client: { clientName: "WEB_REMIX", clientVersion: "1.20240410.01.00", hl: "id", gl: "ID" }
      },
      query
    };
    const data = await fetchJsonTimeout(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        },
        body: JSON.stringify(body),
        next: { revalidate: 3600 }
      },
      2600
    );
    if (!data) return { correctedQuery: null, topCardSong: null };

    let correctedQuery: string | null = null;
    let topCardSong: any | null = null;
    const queryIsJunk = JUNK_SEARCH_REGEX.test(query);

    const walk = (o: any) => {
      if (!o || typeof o !== "object") return;
      if (!correctedQuery && o.showingResultsForRenderer) {
        const r = o.showingResultsForRenderer;
        const epQuery = r.correctedQueryEndpoint?.searchEndpoint?.query;
        const runText = (r.correctedQuery?.runs || []).map((x: any) => x.text || "").join("").trim();
        const candidate = (epQuery || runText || "").trim();
        if (candidate) correctedQuery = candidate;
      }
      if (!correctedQuery && o.didYouMeanRenderer) {
        const r = o.didYouMeanRenderer;
        const epQuery = r.didYouMeanEndpoint?.searchEndpoint?.query;
        const runText = (r.didYouMean?.runs || []).map((x: any) => x.text || "").join("").trim();
        const candidate = (epQuery || runText || "").trim();
        if (candidate) correctedQuery = candidate;
      }
      if (!topCardSong && o.musicCardShelfRenderer) {
        const c = o.musicCardShelfRenderer;
        const title = (c.title?.runs || []).map((x: any) => x.text || "").join("").trim();
        const subtitle = (c.subtitle?.runs || []).map((x: any) => x.text || "").join("").trim();
        const vid =
          c.title?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId ||
          c.onTap?.watchEndpoint?.videoId ||
          c.buttons?.[0]?.buttonRenderer?.command?.watchEndpoint?.videoId;
        if (vid && title && (queryIsJunk || !JUNK_SEARCH_REGEX.test(title))) {
          const parts = subtitle
            .split("•")
            .map((p: string) => p.trim())
            .filter(Boolean)
            .filter((p: string) => !/^(song|lagu|video|single|ep)$/i.test(p));
          const artist = (parts[0] || "").replace(/\s*-\s*topic/i, "").trim();
          let durStr = "";
          let playCount = 0;
          for (const part of parts.slice(1)) {
            if (/^\d{1,2}[:.]\d{2}(?:[:.]\d{2})?$/.test(part)) {
              durStr = part;
            } else if (/plays|views|pemutaran|ditonton|jt|rb|\d/i.test(part)) {
              const pc = parsePlayCount(part);
              if (pc > playCount) playCount = pc;
            }
          }
          const durSec = parseDurationSec(durStr);
          if (artist && durSec >= 40 && durSec <= 900) {
            const thumbs = c.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
            const rawThumb = thumbs[thumbs.length - 1]?.url || "";
            topCardSong = {
              trackId: `ytm-${vid}`,
              trackName: title,
              artistName: artist,
              album: "Single",
              collectionId: undefined,
              artworkUrl100: upscaleYtmThumb(rawThumb) || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
              duration: durSec,
              youtubeId: vid,
              playCount,
              ytmRank: 0,
              source: "ytm-official"
            };
          }
        }
      }
      for (const k of Object.keys(o)) walk(o[k]);
    };
    walk(data);
    return { correctedQuery, topCardSong };
  } catch {
    return { correctedQuery: null, topCardSong: null };
  }
}

// Extract a clean 1-line lyric snippet matching the user's query (Spotify / YouTube Music style)
function extractMatchedLyricSnippet(rawLyrics: string | undefined, queryClean: string): string | undefined {
  if (!rawLyrics || !queryClean || queryClean.length < 4) return undefined;
  const qTokens = queryClean.split(" ").filter((t) => t.length >= 2);
  if (qTokens.length === 0) return undefined;

  const lines = rawLyrics
    .split(/\r?\n/)
    .map((line) => line.replace(/^\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*/g, "").trim())
    .filter((line) => line.length >= 6);

  let bestLine = "";
  let bestHits = 0;
  for (const line of lines) {
    const normLine = normalizeText(line);
    if (!normLine) continue;
    if (normLine.includes(queryClean)) {
      return line.length > 84 ? `${line.slice(0, 81).trim()}...` : line;
    }
    let hits = 0;
    for (const tok of qTokens) {
      if (hasWholeWord(normLine, tok)) hits++;
    }
    if (hits > bestHits && hits >= Math.min(2, qTokens.length)) {
      bestHits = hits;
      bestLine = line;
    }
  }
  if (bestLine && bestHits >= Math.ceil(qTokens.length * 0.6)) {
    return bestLine.length > 84 ? `${bestLine.slice(0, 81).trim()}...` : bestLine;
  }
  return undefined;
}

// High-speed InnerTube YouTube Web lookup for guaranteed coverage of underground, regional, and viral songs
async function searchInnerTubeMusic(query: string): Promise<any[]> {
  try {
    const url = "https://www.youtube.com/youtubei/v1/search?prettyPrint=false";
    const body = {
      context: {
        client: { clientName: "WEB", clientVersion: "2.20240410.01.00", hl: "id", gl: "ID" }
      },
      query
    };
    const data = await fetchJsonTimeout(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        next: { revalidate: 3600 }
      },
      2800
    );
    if (!data) return [];
    const items: any[] = [];
    const queryIsJunk = JUNK_SEARCH_REGEX.test(query);
    const walk = (o: any) => {
      if (!o || typeof o !== "object" || items.length >= 12) return;
      if (o.videoRenderer) {
        const vr = o.videoRenderer;
        const id = vr.videoId;
        let title = vr.title?.runs?.[0]?.text || vr.title?.simpleText || "";
        let artist = vr.ownerText?.runs?.[0]?.text || "";
        const durStr = vr.lengthText?.simpleText || "";
        const viewsStr = vr.viewCountText?.simpleText || vr.shortViewCountText?.simpleText || "";
        const thumb = vr.thumbnail?.thumbnails?.slice(-1)[0]?.url;

        if (id && title) {
          if (!queryIsJunk && JUNK_SEARCH_REGEX.test(title)) return;
          const rawYtTitle = title;
          const isReuploadVideo = /\b(lirik\s+lagu|lyric\s+video|lyrics|karaoke|cover|orchestra|symphony|nyala|digiland|live\s+at)\b|\s\|\s/i.test(
            rawYtTitle
          );

          // Strip trailing pipe metadata (e.g. "Satu Bulan - Bernadya | Lirik Lagu") BEFORE splitting on '-'
          let cleanedTitle = rawYtTitle
            .replace(/\s*\|\s*(?:lirik(?:\s+lagu)?|lyrics?|official(?:\s+(?:music|lyric)?\s*video|\s+audio)?|mv|visualizer|full\s+album|nyala|hd|4k).*$/i, "")
            .replace(/\s*[\(\[](official|audio|music video|video|lyric|lyrics|mv|visualizer|lirik|official audio|official video|official lyric video)[^\)\]]*[\)\]]/gi, "")
            .replace(/#\S+/g, "")
            .trim();

          const cleanOwner = artist.replace(/\s*-\s*topic/i, "").trim().toLowerCase();
          const dashSplit = cleanedTitle.match(/^(.+?)\s+[-–—]\s+(.+)$/);
          if (dashSplit) {
            const left = dashSplit[1].trim();
            const right = dashSplit[2].trim();
            const rightIsKnownArtist = KNOWN_ARTISTS.includes(normalizeText(right));
            const leftIsKnownArtist = KNOWN_ARTISTS.includes(normalizeText(left));
            // If right side matches channel owner or known artist (e.g. "Satu Bulan - Bernadya"), keep right as artist
            if (
              (rightIsKnownArtist && !leftIsKnownArtist) ||
              (cleanOwner && right.toLowerCase().includes(cleanOwner) && !left.toLowerCase().includes(cleanOwner))
            ) {
              artist = right;
              cleanedTitle = left;
            } else {
              artist = left;
              cleanedTitle = right;
            }
          }

          title = cleanedTitle.replace(/\s*\|\s*.*$/, "").trim() || cleanedTitle;
          artist = artist.replace(/\s*-\s*topic/i, "").replace(/\s*\|\s*.*$/, "").trim();

          // Duration parse (skip livestreams or >15m mixes)
          const durSec = parseDurationSec(durStr);
          if (durSec < 45 || durSec > 900) return;

          items.push({
            trackId: `yt-${id}`,
            trackName: title,
            artistName: artist || "YouTube Music",
            album: "Single",
            collectionId: undefined,
            artworkUrl100: thumb || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
            duration: durSec,
            youtubeId: id,
            playCount: parsePlayCount(viewsStr),
            isReuploadVideo,
            source: "youtube-innertube"
          });
        }
      }
      for (const k of Object.keys(o)) walk(o[k]);
    };
    walk(data);
    return items.slice(0, 10);
  } catch {
    return [];
  }
}

const NON_MUSIC_SUGGESTION_REGEX = /\b(review|unboxing|pillow|bulgy|tag|tutorial|gameplay|walkthrough|reaction|meme|prank|shorts|episode|ep\s*\d+|trailer|movie|film|news|berita|harga|beli|shopee|tokopedia)\b/i;

// As-you-type music-filtered suggestions from YouTube Complete API
async function fetchTrendingSearchSuggestions(query: string): Promise<string[]> {
  try {
    const url = `https://suggestqueries-clients6.youtube.com/complete/search?client=youtube&ds=yt&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
      },
      next: { revalidate: 3600 }
    });
    if (!res.ok) return [];
    const text = await res.text();
    const match = text.match(/window\.google\.ac\.h\((.*)\)/);
    if (match) {
      const data = JSON.parse(match[1]);
      if (Array.isArray(data[1])) {
        return data[1]
          .map((item: any) => item[0])
          .filter(
            (s: any) =>
              typeof s === "string" &&
              s.trim().length > 0 &&
              !NON_MUSIC_SUGGESTION_REGEX.test(s) &&
              !JUNK_SEARCH_REGEX.test(s)
          );
      }
    }
  } catch (e) {}
  return [];
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") || "";
  const exactOnly = searchParams.get("exact") === "1";

  if (!q.trim()) {
    return NextResponse.json({
      results: [],
      songs: [],
      artists: [],
      albums: [],
      topResult: null,
      suggestions: [],
      correctedQuery: null
    });
  }

  const queryRaw = q.trim();
  const packaged = searchPackagedAudio(queryRaw);
  if (packaged.length > 0) {
    return NextResponse.json({
      songs: packaged,
      results: packaged,
      topResult: packaged[0],
      artists: [],
      albums: [],
      suggestions: [],
      correctedQuery: null,
    });
  }

  const queryClean = normalizeText(queryRaw);

  // 1. Safe Typo / Alias Resolution (NEVER hijack valid short words or different song titles)
  let correctedQuery: string | null = null;
  let detectedArtistName: string | null = null;

  // Check exact artist match first
  for (const artist of KNOWN_ARTISTS) {
    const aClean = normalizeText(artist);
    if (aClean === queryClean) {
      detectedArtistName = artist;
      break;
    }
  }

  // Only apply fuzzy typo correction for queries >= 4 chars with tight edit distance
  if (!exactOnly && !detectedArtistName && queryClean.length >= 4) {
    for (const artist of KNOWN_ARTISTS) {
      const aClean = normalizeText(artist);
      if (aClean.length < 4) continue;
      if (aClean.startsWith(queryClean) && queryClean.length >= Math.min(5, aClean.length - 1)) {
        correctedQuery = artist;
        detectedArtistName = artist;
        break;
      }
      const maxDist = Math.min(2, Math.floor(Math.min(queryClean.length, aClean.length) * 0.28));
      if (maxDist >= 1) {
        const dist = levenshteinDistance(queryClean, aClean);
        if (dist > 0 && dist <= maxDist) {
          correctedQuery = artist;
          detectedArtistName = artist;
          break;
        }
      }
    }
  }

  // Known Song Title typo correction ONLY for genuine typos (length >= 5, tight ratio)
  if (!exactOnly && !detectedArtistName && !correctedQuery && queryClean.length >= 5) {
    for (const song of KNOWN_TOP_SONGS) {
      const tClean = normalizeText(song.title);
      if (tClean === queryClean) break;
      if (tClean.length < 5) continue;
      const maxDist = Math.min(2, Math.floor(Math.min(queryClean.length, tClean.length) * 0.25));
      if (maxDist >= 1) {
        const dist = levenshteinDistance(queryClean, tClean);
        if (dist > 0 && dist <= maxDist) {
          correctedQuery = song.title;
          break;
        }
      }
    }
  }

  // 2. Fetch live real-time popular suggestions from Google/YouTube (for suggestions chips ONLY — NEVER overwrite primaryQuery!)
  const liveSuggestionsPromise = fetchTrendingSearchSuggestions(queryRaw);

  try {
    const liveSuggestions = await liveSuggestionsPromise;

    const primaryQuery = queryRaw;
    const secondaryQuery =
      !exactOnly && correctedQuery && normalizeText(correctedQuery) !== queryClean
        ? correctedQuery
        : (() => {
            const p = normalizePhonetic(queryClean);
            return p && p !== queryClean ? p : primaryQuery;
          })();

    // 3. Multi-Entity Parallel Search: ALWAYS query user's actual primaryQuery across YTM + iTunes + Deezer + InnerTube + LRCLIB!
    const [
      ytmSongs,
      ytmOverview,
      songRes,
      artistRes,
      albumRes,
      indoSongRes,
      innerTubeSongs,
      deezerTrackRes,
      deezerArtistRes,
      deezerAlbumRes,
      lrclibRes
    ] = await Promise.all([
      // Official YouTube Music Song Search (accurate viral/regional/acronym ranking + real play counts!)
      searchYouTubeMusicSongs(primaryQuery),
      // Unfiltered YTM Overview (Google neural spell-check + official Top Result card)
      searchYouTubeMusicOverview(primaryQuery),
      // Songs (Worldwide iTunes with exact user query)
      fetchJsonTimeout(`https://itunes.apple.com/search?term=${encodeURIComponent(primaryQuery)}&entity=song&limit=25`, { next: { revalidate: 3600 } }, 2800)
        .then((d) => d || { results: [] }),
      // Artists (iTunes)
      fetchJsonTimeout(`https://itunes.apple.com/search?term=${encodeURIComponent(primaryQuery)}&entity=musicArtist&limit=6&country=id`, { next: { revalidate: 86400 } }, 2800)
        .then((d) => d || { results: [] }),
      // Albums (iTunes)
      fetchJsonTimeout(`https://itunes.apple.com/search?term=${encodeURIComponent(primaryQuery)}&entity=album&limit=8&country=id`, { next: { revalidate: 86400 } }, 2800)
        .then((d) => d || { results: [] }),
      // Secondary local Indonesian search (iTunes ID, using secondary/typo/phonetic query if different)
      fetchJsonTimeout(`https://itunes.apple.com/search?term=${encodeURIComponent(secondaryQuery)}&country=id&entity=song&limit=25`, { next: { revalidate: 3600 } }, 2800)
        .then((d) => d || { results: [] }),
      // Real-time InnerTube search (guarantees underground, regional & TikTok hits)
      searchInnerTubeMusic(primaryQuery),
      // Deezer Tracks (real popularity rank + HD album covers)
      fetchJsonTimeout(`https://api.deezer.com/search/track?q=${encodeURIComponent(primaryQuery)}&limit=25`, { next: { revalidate: 3600 } }, 2800)
        .then((d) => d || { data: [] }),
      // Deezer Artists (real HD artist photos + fan counts)
      fetchJsonTimeout(`https://api.deezer.com/search/artist?q=${encodeURIComponent(primaryQuery)}&limit=6`, { next: { revalidate: 86400 } }, 2800)
        .then((d) => d || { data: [] }),
      // Deezer Albums (rich album discovery)
      fetchJsonTimeout(`https://api.deezer.com/search/album?q=${encodeURIComponent(primaryQuery)}&limit=8`, { next: { revalidate: 86400 } }, 2800)
        .then((d) => d || { data: [] }),
      // LRCLIB Lyrics & Partial Title Search (supports searching by lyrics snippet, partial title, or artist!)
      fetchJsonTimeout(
        `https://lrclib.net/api/search?q=${encodeURIComponent(primaryQuery)}`,
        {
          headers: { "User-Agent": "BrnsicMusicApp/2.0 (https://brnsic.vercel.app)" },
          next: { revalidate: 3600 }
        },
        2400
      ).then((d) => (Array.isArray(d) ? d : []))
    ]);

    // Adopt Google/YouTube Music neural spell-check if our local lexicon didn't catch the typo
    if (
      !exactOnly &&
      ytmOverview?.correctedQuery &&
      normalizeText(ytmOverview.correctedQuery) !== queryClean
    ) {
      correctedQuery = ytmOverview.correctedQuery;
    }

    // If typo correction differs from primaryQuery AND primary results are thin, pull Deezer tracks + artists for correctedQuery
    let secondaryDeezerTracks: any[] = [];
    if (
      !exactOnly &&
      correctedQuery &&
      normalizeText(correctedQuery) !== queryClean &&
      ((deezerTrackRes.data || []).length < 5 || (deezerArtistRes.data || []).length === 0)
    ) {
      const [extraDz, extraDzArtists] = await Promise.all([
        fetchJsonTimeout(
          `https://api.deezer.com/search/track?q=${encodeURIComponent(correctedQuery)}&limit=15`,
          { next: { revalidate: 3600 } },
          1800
        ),
        (deezerArtistRes.data || []).length === 0
          ? fetchJsonTimeout(
              `https://api.deezer.com/search/artist?q=${encodeURIComponent(correctedQuery)}&limit=4`,
              { next: { revalidate: 86400 } },
              1800
            )
          : Promise.resolve(null)
      ]);
      secondaryDeezerTracks = extraDz?.data || [];
      if (extraDzArtists?.data?.length && Array.isArray(deezerArtistRes.data)) {
        deezerArtistRes.data.push(...extraDzArtists.data);
      }
    }

    // Build Deezer artist HD photo lookup
    const deezerArtistPhotoMap = new Map<string, { picture: string; nbFan: number; id: number; name: string }>();
    for (const da of (deezerArtistRes.data || [])) {
      if (!da?.name) continue;
      const key = normalizeText(da.name);
      const pic = da.picture_big || da.picture_medium || da.picture || "";
      deezerArtistPhotoMap.set(key, {
        picture: pic,
        nbFan: da.nb_fan || 0,
        id: da.id,
        name: da.name
      });
    }

    // 4. Parse & Deduplicate Artists (Prefer real HD photos from Deezer / Verified map over initials)
    const rawArtists = (artistRes.results || []).filter((a: any) => a.artistName);
    const artists: Array<{ id: string; name: string; genre: string; avatar: string; nbFan?: number }> = [];
    const seenArtists = new Set<string>();

    // Add Deezer artists first if they have real photos & high fan count
    for (const da of (deezerArtistRes.data || [])) {
      if (!da?.name) continue;
      const norm = normalizeText(da.name);
      if (!seenArtists.has(norm)) {
        seenArtists.add(norm);
        const avatar =
          VERIFIED_ARTIST_AVATARS[norm] ||
          da.picture_big ||
          da.picture_medium ||
          `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(da.name)}&backgroundColor=1f1f1f&textColor=ffffff`;
        artists.push({
          id: `artist-dz-${da.id || norm}`,
          name: da.name,
          genre: "Artis",
          avatar,
          nbFan: da.nb_fan || 0
        });
      }
    }

    for (const a of rawArtists) {
      const norm = normalizeText(a.artistName);
      if (!seenArtists.has(norm)) {
        seenArtists.add(norm);
        const dzMatch = deezerArtistPhotoMap.get(norm);
        const avatar =
          VERIFIED_ARTIST_AVATARS[norm] ||
          dzMatch?.picture ||
          `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(a.artistName)}&backgroundColor=1f1f1f&textColor=ffffff`;
        artists.push({
          id: `artist-${a.artistId || norm}`,
          name: a.artistName,
          genre: a.primaryGenreName || "Artis Populer",
          avatar
        });
      } else {
        const existing = artists.find((x) => normalizeText(x.name) === norm);
        if (existing && existing.genre === "Artis" && a.primaryGenreName) {
          existing.genre = a.primaryGenreName;
        }
      }
    }

    // 5. Parse & Deduplicate Albums (preserve Deezer album ID so opening works reliably!)
    const rawAlbums = (albumRes.results || []).filter((al: any) => al.collectionName);
    const albums: Array<{
      id: string;
      collectionId: number | string;
      deezerAlbumId?: number;
      name: string;
      artist: string;
      cover: string;
      year: string;
      trackCount: number;
    }> = [];
    const seenAlbums = new Set<string>();

    for (const al of rawAlbums) {
      const norm = `${al.artistName} ${al.collectionName}`.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!seenAlbums.has(norm)) {
        seenAlbums.add(norm);
        albums.push({
          id: `album-${al.collectionId}`,
          collectionId: al.collectionId,
          name: al.collectionName,
          artist: al.artistName,
          cover: (al.artworkUrl100 || "").replace("100x100bb", "600x600bb"),
          year: (al.releaseDate || "").slice(0, 4),
          trackCount: al.trackCount || 10
        });
      }
    }

    // Merge Deezer albums so album search is comprehensive and directly openable via dz-<id>
    for (const dal of (deezerAlbumRes.data || [])) {
      if (!dal?.title || !dal?.artist?.name) continue;
      const norm = `${dal.artist.name} ${dal.title}`.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!seenAlbums.has(norm)) {
        seenAlbums.add(norm);
        albums.push({
          id: `album-dz-${dal.id}`,
          collectionId: `dz-${dal.id}`,
          deezerAlbumId: dal.id,
          name: dal.title,
          artist: dal.artist.name,
          cover: dal.cover_big || dal.cover_medium || dal.cover || "",
          year: "",
          trackCount: dal.nb_tracks || 10
        });
      }
    }

    // 6. Check if Top Artist is legitimately matched (strict raw match so CJK/homonym artists don't hijack song queries!)
    let artistTopTracks: any[] = [];
    const queryRawLower = queryRaw.toLowerCase().trim();
    const matchedArtistObj = rawArtists.find((a: any) => {
      const aRawLower = (a.artistName || "").toLowerCase().trim();
      const aNorm = normalizeText(a.artistName);
      if (aRawLower === queryRawLower) return true;
      if (detectedArtistName && aNorm === normalizeText(detectedArtistName)) return true;
      return false;
    });

    if (matchedArtistObj && matchedArtistObj.artistId) {
      try {
        const lookupRes = await fetchJsonTimeout(
          `https://itunes.apple.com/lookup?id=${matchedArtistObj.artistId}&country=id&entity=song&limit=12`,
          { next: { revalidate: 86400 } },
          2200
        );
        if (lookupRes) {
          artistTopTracks = (lookupRes.results || [])
            .filter((r: any) => r.wrapperType === "track")
            .map((t: any) => ({
              trackId: `itunes-${t.trackId}`,
              trackName: t.trackName,
              artistName: t.artistName,
              album: t.collectionName || "Single",
              collectionId: t.collectionId,
              artworkUrl100: (t.artworkUrl100 || "").replace("100x100bb", "600x600bb"),
              duration: Math.round((t.trackTimeMillis || 210000) / 1000),
              previewUrl: t.previewUrl,
              source: "itunes-top"
            }));
        }
      } catch (e) {}
    }

    // 7. Parse & Normalize Song Candidates (Merge Deezer official ranked tracks + iTunes + LRCLIB + InnerTube)
    const deezerSongs = [...(deezerTrackRes.data || []), ...secondaryDeezerTracks].map((t: any) => ({
      trackId: `deezer-${t.id}`,
      trackName: t.title || t.title_short,
      artistName: t.artist?.name || "",
      album: t.album?.title || "Single",
      collectionId: t.album?.id ? `dz-${t.album.id}` : undefined,
      artworkUrl100: t.album?.cover_big || t.album?.cover_medium || t.album?.cover || "",
      duration: t.duration || 210,
      previewUrl: t.preview,
      deezerRank: t.rank || 0,
      source: "deezer"
    }));

    // Map LRCLIB matches (supports searching by lyrics snippet, partial title, artist, or album)
    const lrclibSongs = (lrclibRes || [])
      .filter((r: any) => r?.trackName && r?.artistName && (r.syncedLyrics || r.plainLyrics))
      .slice(0, 12)
      .map((r: any) => ({
        trackId: `lrc-${r.id}`,
        trackName: r.trackName,
        artistName: r.artistName,
        album: r.albumName || "Single",
        artworkUrl100:
          VERIFIED_ARTIST_AVATARS[normalizeText(r.artistName || "")] ||
          deezerArtistPhotoMap.get(normalizeText(r.artistName || ""))?.picture ||
          "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?q=80&w=600&auto=format&fit=crop",
        duration: Math.round(r.duration || 210),
        hasVerifiedLyrics: true,
        matchedLyric: extractMatchedLyricSnippet(r.plainLyrics || r.syncedLyrics, queryClean),
        source: "lrclib-lyrics"
      }));

    const rawSongs = [
      ...(ytmOverview?.topCardSong ? [ytmOverview.topCardSong] : []),
      ...(ytmSongs || []),
      ...deezerSongs,
      ...(indoSongRes.results || []),
      ...(songRes.results || []),
      ...(artistTopTracks || []),
      ...lrclibSongs,
      ...(innerTubeSongs || [])
    ];
    const uniqueSongs: any[] = [];
    const seenMap = new Map<string, any>();
    const queryIsJunk = JUNK_SEARCH_REGEX.test(primaryQuery);
    const queryWantsVariant = VARIANT_REGEX.test(primaryQuery);

    for (const t of rawSongs) {
      let title = (t.trackName || "").trim();
      const artist = (t.artistName || "").trim();
      if (!title || !artist) continue;

      if (!queryIsJunk && JUNK_SEARCH_REGEX.test(title)) {
        continue;
      }

      // Clean redundant "Artist - Song Title" prefix when title repeats its own artist name
      const primaryArtistRaw = artist.split(/,|&|feat\.|ft\./i)[0]?.trim() || artist;
      const artistPrefixRe = new RegExp(`^${escapeRegExp(primaryArtistRaw)}\\s*[-–—:|]\\s*`, "i");
      if (artistPrefixRe.test(title)) {
        const stripped = title.replace(artistPrefixRe, "").trim();
        if (stripped.length >= 2) {
          title = stripped;
        }
      }

      const normArtist = normalizeText(primaryArtistRaw).replace(/\s+/g, "");
      const normTitle = normalizeText(stripTitleExtras(title)).replace(/\s+/g, "");
      if (!normTitle) continue;
      const dedupeKey = `${normArtist}::${normTitle}`;
      const swappedKey = `${normTitle}::${normArtist}`;
      const existing = seenMap.get(dedupeKey) || seenMap.get(swappedKey);

      const durationSec =
        typeof t.trackTimeMillis === "number" && t.trackTimeMillis > 0
          ? Math.round(t.trackTimeMillis / 1000)
          : typeof t.duration === "number" && t.duration > 0
          ? t.duration
          : 210;

      const artUrl = (t.artworkUrl100 || "").replace("100x100bb", "600x600bb");

      if (!existing) {
        const entry = {
          trackId: t.trackId ? `${t.trackId}` : `track-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          trackName: title,
          artistName: artist,
          album: t.collectionName || t.album || "Single",
          collectionId: t.collectionId,
          artworkUrl100: artUrl,
          duration: durationSec,
          previewUrl: t.previewUrl,
          youtubeId: t.youtubeId,
          deezerRank: t.deezerRank || 0,
          playCount: t.playCount || 0,
          ytmRank: typeof t.ytmRank === "number" ? t.ytmRank : -1,
          hasVerifiedLyrics: Boolean(t.hasVerifiedLyrics),
          matchedLyric: t.matchedLyric || undefined,
          isReuploadVideo: Boolean(t.isReuploadVideo),
          source: t.source || "itunes"
        };
        seenMap.set(dedupeKey, entry);
        seenMap.set(swappedKey, entry);
        uniqueSongs.push(entry);
      } else {
        // Merge best metadata across sources so popularity rank, play count, cover, album ID & YouTube ID are NEVER lost!
        if ((t.deezerRank || 0) > (existing.deezerRank || 0)) {
          existing.deezerRank = t.deezerRank;
        }
        if ((t.playCount || 0) > (existing.playCount || 0)) {
          existing.playCount = t.playCount;
        }
        if (typeof t.ytmRank === "number" && (existing.ytmRank < 0 || t.ytmRank < existing.ytmRank)) {
          existing.ytmRank = t.ytmRank;
        }
        if (t.hasVerifiedLyrics) {
          existing.hasVerifiedLyrics = true;
        }
        if (!existing.matchedLyric && t.matchedLyric) {
          existing.matchedLyric = t.matchedLyric;
        }
        if (!existing.collectionId && t.collectionId) {
          existing.collectionId = t.collectionId;
        }
        if ((!existing.album || existing.album === "Single") && (t.collectionName || t.album)) {
          existing.album = t.collectionName || t.album;
        }
        if (
          artUrl &&
          (!existing.artworkUrl100 || existing.artworkUrl100.includes("unsplash.com"))
        ) {
          existing.artworkUrl100 = artUrl;
        }
        if (!existing.youtubeId && t.youtubeId) {
          existing.youtubeId = t.youtubeId;
        }
        if (!existing.previewUrl && t.previewUrl) {
          existing.previewUrl = t.previewUrl;
        }
        // Prefer clean studio/YTM official source label over raw youtube/lrclib when an official catalog entry also matched
        if (
          (existing.source === "lrclib-lyrics" || existing.source === "youtube-innertube") &&
          (t.source === "ytm-official" || t.source === "deezer" || t.source === "itunes" || t.source === "itunes-top" || !t.source)
        ) {
          existing.source = t.source || "itunes";
          if (!VARIANT_REGEX.test(title) && VARIANT_REGEX.test(existing.trackName)) {
            existing.trackName = title;
          }
        }
      }
    }

    // 8. Tiered Spotify/YTM-Grade Relevance Scoring (Official mega-hits & exact subtitle matches ALWAYS beat zero-fame reuploads!)
    // Use spell-corrected tokens alongside raw tokens so typos like "berndya satu blan" still score at full relevance!
    const effectiveNorm =
      !exactOnly && correctedQuery && normalizeText(correctedQuery) !== queryClean
        ? normalizeText(correctedQuery)
        : queryClean;
    const qNorm = effectiveNorm;
    const qPhon = normalizePhonetic(effectiveNorm);
    const qTokens = qNorm.split(" ").filter(Boolean);
    const qPhonTokens = (qPhon || qNorm).split(" ").filter(Boolean);

    // Detect if the query already has an official multi-million-play hit (e.g. Naykilla "MMG (My Mine Gueh)" 110M plays)
    // so zero-listener Deezer/iTunes bootlegs with cloned titles can NEVER hijack #1!
    const hasOfficialPopularHit = uniqueSongs.some((item) => {
      if ((item.playCount || 0) < 500_000 && !(item.deezerRank > 250_000)) return false;
      const tBase = normalizeText(stripTitleExtras(item.trackName || ""));
      const tPhon = normalizePhonetic(tBase);
      const { outside, inside } = extractParentheticalParts(item.trackName || "");
      return (
        item.ytmRank === 0 ||
        tBase === qNorm ||
        tPhon === qPhon ||
        outside === qNorm ||
        normalizePhonetic(outside) === qPhon ||
        inside.some((p) => p === qNorm || normalizePhonetic(p) === qPhon) ||
        tBase.includes(qNorm) ||
        (qPhon.length >= 4 && tPhon.includes(qPhon))
      );
    });

    const fuzzyWordInText = (text: string, tok: string): boolean => {
      if (!text || tok.length < 4) return false;
      const maxDist = tok.length >= 7 ? 2 : 1;
      const words = text.split(" ");
      for (const w of words) {
        if (Math.abs(w.length - tok.length) > maxDist) continue;
        if (w.length < 4) continue;
        if (levenshteinDistance(w, tok) <= maxDist) return true;
      }
      return false;
    };

    const computeRelevance = (item: any): number => {
      const rawTitle = (item.trackName || "").trim();
      const rawArtist = (item.artistName || "").trim();
      const tClean = normalizeText(rawTitle);
      const tBase = normalizeText(stripTitleExtras(rawTitle)) || tClean;
      const aClean = normalizeText(rawArtist);
      const aPrimary = normalizeText(rawArtist.split(/,|&|feat\.|ft\./i)[0] || rawArtist);
      const tPhon = normalizePhonetic(tBase);
      const aPhon = normalizePhonetic(aClean);
      const combined = `${tBase} ${aClean}`.trim();
      const combinedPhon = `${tPhon} ${aPhon}`.trim();
      const { outside: tOutside, inside: tInside } = extractParentheticalParts(rawTitle);
      const tOutsidePhon = normalizePhonetic(tOutside);

      let score = 0;

      // 1. Heavy penalty for karaoke/workout/tribute junk
      if (!queryIsJunk && (JUNK_SEARCH_REGEX.test(rawTitle) || /(workout|tribute|karaoke|fitness)/i.test(rawArtist))) {
        score -= 25000;
      }

      // 2. Penalize unsolicited Live / Acoustic / Remix / Cover variants so the studio original stays #1
      const isVariant = VARIANT_REGEX.test(rawTitle) || /\b(jedag jedug|breakbeat|mengkane|thailand edit|rmx|dj remix)\b/i.test(rawTitle);
      if (!queryWantsVariant && isVariant) {
        score -= 4200;
      }

      // Word-boundary + per-token typo-tolerant matching (prevents "dan" matching "berdansalah", allows "stau" -> "satu")
      const tokenMatchesTitle = (tok: string, pTok: string) =>
        hasWholeWord(tBase, tok) ||
        hasWholeWord(tClean, tok) ||
        hasWholeWord(tPhon, pTok) ||
        (tok.length >= 3 && (hasWordPrefix(tBase, tok) || hasWordPrefix(tPhon, pTok))) ||
        fuzzyWordInText(tBase, tok);

      const tokenMatchesArtist = (tok: string, pTok: string) =>
        hasWholeWord(aClean, tok) ||
        hasWholeWord(aPhon, pTok) ||
        (tok.length >= 3 && (hasWordPrefix(aClean, tok) || hasWordPrefix(aPhon, pTok))) ||
        fuzzyWordInText(aClean, tok);

      let titleHits = 0;
      let artistHits = 0;
      let combinedHits = 0;
      for (let i = 0; i < qTokens.length; i++) {
        const tok = qTokens[i];
        const pTok = qPhonTokens[i] || tok;
        const inT = tokenMatchesTitle(tok, pTok);
        const inA = tokenMatchesArtist(tok, pTok);
        if (inT) titleHits++;
        if (inA) artistHits++;
        if (inT || inA) combinedHits++;
      }

      const allTokensMatched = qTokens.length > 0 && combinedHits === qTokens.length;
      const exactTitle =
        tClean === qNorm ||
        tBase === qNorm ||
        (qPhon.length > 0 && tPhon === qPhon) ||
        (tOutside.length >= 2 && (tOutside === qNorm || (qPhon.length > 0 && tOutsidePhon === qPhon)));
      const exactSubtitle = tInside.some(
        (sub) => sub === qNorm || (qPhon.length > 0 && normalizePhonetic(sub) === qPhon)
      );
      const exactArtistTitle =
        `${aPrimary} ${tBase}` === qNorm ||
        `${tBase} ${aPrimary}` === qNorm ||
        `${aClean} ${tBase}` === qNorm ||
        `${tBase} ${aClean}` === qNorm ||
        `${aPrimary} ${tOutside}` === qNorm ||
        `${tOutside} ${aPrimary}` === qNorm ||
        (qPhon.length > 0 && (`${aPhon} ${tPhon}` === qPhon || `${tPhon} ${aPhon}` === qPhon));

      // 3. Relevance Tiers
      if (exactArtistTitle && qTokens.length >= 2) {
        score += 34000;
      } else if (exactTitle || exactSubtitle) {
        score += 32000;
        if (tClean === qNorm || exactSubtitle) score += 2000;
      } else if (qTokens.length >= 2 && allTokensMatched && titleHits > 0 && artistHits > 0) {
        score += 24000 + titleHits * 700 + artistHits * 500;
        const nonArtistTokens = qTokens.filter((tok, idx) => !tokenMatchesArtist(tok, qPhonTokens[idx] || tok));
        if (nonArtistTokens.length > 0 && (nonArtistTokens.join(" ") === tBase || nonArtistTokens.join(" ") === tOutside)) {
          score += 5500;
        }
      } else if (tBase.startsWith(qNorm) || (qPhon && tPhon.startsWith(qPhon))) {
        score += 18000;
        score -= Math.min(2000, Math.max(0, tBase.length - qNorm.length) * 45);
      } else if (qTokens.length >= 2 && allTokensMatched && titleHits === qTokens.length) {
        score += 17000;
        score -= Math.min(1800, Math.max(0, tBase.length - qNorm.length) * 35);
      } else if (hasWholeWord(tBase, qNorm) || (qPhon && hasWholeWord(tPhon, qPhon))) {
        score += 13000;
      } else if (aClean === qNorm || aPrimary === qNorm || (qPhon && aPhon === qPhon)) {
        score += 11000;
      } else if (tBase.includes(qNorm) || (qPhon && tPhon.includes(qPhon))) {
        score += 9500;
      } else if (aClean.startsWith(qNorm) || (qPhon && aPhon.startsWith(qPhon))) {
        score += 7500;
      } else if (item.matchedLyric && qTokens.length >= 2) {
        // Spotify / YouTube Music style lyric-snippet match boost when searching by song lyrics!
        score += 12500 + titleHits * 600 + artistHits * 500;
      } else {
        score += titleHits * 1400 + artistHits * 900;
        if (allTokensMatched) score += 4500;
        if (combined.includes(qNorm) || (qPhon && combinedPhon.includes(qPhon))) {
          score += 2500;
        }
      }

      const minRequiredTokens = qTokens.length >= 2 ? Math.ceil(qTokens.length * 0.6) : 1;
      const hasStrongMatch =
        exactTitle ||
        exactSubtitle ||
        exactArtistTitle ||
        Boolean(item.matchedLyric) ||
        combinedHits >= minRequiredTokens ||
        tBase.includes(qNorm) ||
        aClean.includes(qNorm) ||
        (qPhon.length >= 3 && (tPhon.includes(qPhon) || aPhon.includes(qPhon)));

      if (qTokens.length >= 2 && !hasStrongMatch && item.ytmRank !== 0) {
        score -= 5000;
      }

      // 4. Real Popularity & Official Catalog Authority
      // IMPORTANT: Deezer assigns a flat floor rank of 100000 to unranked bootlegs/reuploads — ignore that fake default!
      const realDeezerRank = item.deezerRank && item.deezerRank !== 100000 ? item.deezerRank : 0;
      const playCount = item.playCount || 0;
      const artistFans = deezerArtistPhotoMap.get(aPrimary)?.nbFan || 0;
      const isKnownArtistEntry = KNOWN_ARTISTS.includes(aPrimary) || artistFans >= 10_000;

      if (hasStrongMatch || item.ytmRank === 0) {
        // Real logarithmic play-count authority (100M plays -> ~+8400, 1M -> ~+5600, 10K -> ~+2800)
        if (playCount > 0) {
          const logPlays = Math.log10(Math.max(10, playCount));
          score += Math.round(Math.max(0, logPlays - 2) * 1400);
        }

        // YouTube Music neural search top-result trust (handles lyrics, acronyms, slang, typos & viral originals!)
        // When a user searches by a lyric line (e.g. "ku menangis membayangkan"), YTM's neural #1 official mega-hit
        // (e.g. Rossa 89M plays) MUST beat random cover reuploads that stuffed the lyric into their YouTube video title!
        if (item.ytmRank === 0 && (hasStrongMatch || playCount >= 50_000)) {
          if (!hasStrongMatch && qTokens.length >= 2 && playCount >= 500_000 && item.source === "ytm-official") {
            score += 19500;
          } else {
            score += 7500;
          }
        } else if (item.ytmRank === 1 && (hasStrongMatch || playCount >= 50_000)) {
          score += 3200;
        } else if (item.ytmRank === 2 && (hasStrongMatch || playCount >= 50_000)) {
          score += 1800;
        } else if (item.ytmRank >= 3 && item.ytmRank < 8 && hasStrongMatch) {
          score += 900;
        }

        if (realDeezerRank > 0) {
          score += Math.min(2600, Math.round(realDeezerRank / 350));
        }
        if (item.source === "ytm-official") {
          score += 1200;
        } else if (item.source === "deezer" || item.source === "itunes" || item.source === "itunes-top") {
          score += 650;
        } else if (item.source === "youtube-innertube") {
          // Demote unofficial YouTube lyric/cover/concert reuploads when clean studio catalog entries exist
          if (!queryWantsVariant && item.isReuploadVideo) {
            score -= 8500;
          } else if (hasOfficialPopularHit && playCount < 2_000_000) {
            score -= 5500;
          }
        }
        if (item.hasVerifiedLyrics) {
          score += 250;
        }
        for (const hit of KNOWN_TOP_SONGS) {
          const hTitle = normalizeText(hit.title);
          const hArtist = normalizeText(hit.artist);
          if (tBase === hTitle && (aClean.includes(hArtist) || hArtist.includes(aPrimary))) {
            score += Math.round(hit.popularity * 12);
            break;
          }
        }
        if (isKnownArtistEntry) {
          score += 650;
        }

        // Bootleg / zero-fame reupload guard:
        // If an official mega-hit already exists for this query, penalize obscure tiny-play clones (< 5,000 plays)
        if (
          hasOfficialPopularHit &&
          playCount < 5_000 &&
          realDeezerRank < 150_000 &&
          !isKnownArtistEntry &&
          item.ytmRank !== 0
        ) {
          score -= 6500;
        }
      }

      return score;
    };

    const scoredSongs = uniqueSongs.map((item) => ({ item, score: computeRelevance(item) }));
    scoredSongs.sort((x, y) => y.score - x.score);

    // 9. Spotify-Grade Top Result (Hasil Teratas) Determination — 100% consistent with #1 song!
    let topResult: any = null;

    const isKnownArtist =
      KNOWN_ARTISTS.includes(queryClean) ||
      Boolean(VERIFIED_ARTIST_AVATARS[queryClean]);

    const topDeezerArtist = (deezerArtistRes.data || [])[0];
    const effectiveArtistName =
      matchedArtistObj?.artistName ||
      (topDeezerArtist && (topDeezerArtist.name || "").toLowerCase().trim() === queryRawLower ? topDeezerArtist.name : null);

    // Only boost artist catalog when the user actually searched for a real/popular artist (NOT an obscure homonym of a hit song!)
    const effectiveArtistFansPre = effectiveArtistName
      ? (deezerArtistPhotoMap.get(normalizeText(effectiveArtistName))?.nbFan || 0)
      : 0;
    const topSongCandidate = scoredSongs[0]?.item;
    const topSongParts = topSongCandidate ? extractParentheticalParts(topSongCandidate.trackName) : { outside: "", inside: [] };
    const topSongIsExactTitle = Boolean(
      topSongCandidate &&
      (normalizeText(stripTitleExtras(topSongCandidate.trackName)) === queryClean ||
        topSongParts.outside === queryClean ||
        topSongParts.inside.some((sub) => sub === queryClean || normalizePhonetic(sub) === qPhon))
    );
    const topSongIsByEffectiveArtist = Boolean(
      topSongCandidate &&
      effectiveArtistName &&
      normalizeText(topSongCandidate.artistName).includes(normalizeText(effectiveArtistName))
    );
    const topSongIsMajorHit = Boolean(
      topSongIsExactTitle &&
      !topSongIsByEffectiveArtist &&
      ((topSongCandidate?.playCount || 0) >= 500_000 ||
        (topSongCandidate?.deezerRank || 0) >= 150000 ||
        KNOWN_TOP_SONGS.some((h) => normalizeText(h.title) === queryClean))
    );

    const isPureArtistQuery = Boolean(
      effectiveArtistName &&
      !topSongIsMajorHit &&
      (isKnownArtist ||
        effectiveArtistFansPre >= 25000 ||
        !topSongIsExactTitle ||
        topSongIsByEffectiveArtist) &&
      ((effectiveArtistName || "").toLowerCase().trim() === queryRawLower ||
        (detectedArtistName && normalizeText(detectedArtistName) === normalizeText(effectiveArtistName)))
    );

    if (isPureArtistQuery && effectiveArtistName) {
      const effNorm = normalizeText(effectiveArtistName);
      scoredSongs.sort((x, y) => {
        const xMatch = normalizeText(x.item.artistName).includes(effNorm) ? 14000 : 0;
        const yMatch = normalizeText(y.item.artistName).includes(effNorm) ? 14000 : 0;
        return (y.score + yMatch) - (x.score + xMatch);
      });
    }

    const finalSongs = scoredSongs.map((x) => x.item);

    const exactSongMatch = finalSongs.find((s) => {
      const st = normalizeText(stripTitleExtras(s.trackName)).replace(/\s+/g, "");
      const qc = queryClean.replace(/\s+/g, "");
      return st === qc;
    });

    const effectiveArtistTracks = effectiveArtistName
      ? finalSongs.filter((s) => normalizeText(s.artistName).includes(normalizeText(effectiveArtistName)))
      : [];
    const effectiveArtistAlbums = effectiveArtistName
      ? albums.filter((al) => normalizeText(al.artist).includes(normalizeText(effectiveArtistName)))
      : [];
    const effectiveArtistFans = effectiveArtistName
      ? (deezerArtistPhotoMap.get(normalizeText(effectiveArtistName))?.nbFan || 0)
      : 0;

    if (
      isPureArtistQuery &&
      effectiveArtistName &&
      (isKnownArtist ||
        effectiveArtistTracks.length >= 2 ||
        effectiveArtistAlbums.length >= 1 ||
        effectiveArtistFans >= 50 ||
        !exactSongMatch ||
        normalizeText(exactSongMatch.artistName).includes(normalizeText(effectiveArtistName)))
    ) {
      const dzInfo = deezerArtistPhotoMap.get(normalizeText(effectiveArtistName));
      const avatar =
        VERIFIED_ARTIST_AVATARS[normalizeText(effectiveArtistName)] ||
        dzInfo?.picture ||
        effectiveArtistTracks[0]?.artworkUrl100 ||
        `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(effectiveArtistName)}&backgroundColor=1f1f1f&textColor=ffffff`;

      topResult = {
        type: "artist",
        id: matchedArtistObj ? `artist-${matchedArtistObj.artistId}` : `artist-dz-${dzInfo?.id || effectiveArtistName}`,
        artistId: matchedArtistObj?.artistId,
        title: effectiveArtistName,
        artist: matchedArtistObj?.primaryGenreName || "Artis",
        avatar,
        topTracks: effectiveArtistTracks.slice(0, 5)
      };
    } else if (finalSongs.length > 0) {
      // Top result song is ALWAYS finalSongs[0], guaranteeing #1 in Hasil Teratas == #1 in song list!
      topResult = {
        type: "song",
        ...finalSongs[0]
      };
    }

    // If a typo-corrected song query produced top songs but raw artist search returned empty,
    // derive the primary artist from the top official song so the Artists shelf stays rich.
    if (artists.length === 0 && finalSongs.length > 0) {
      const topPrimaryArtist = (finalSongs[0].artistName || "").split(/,|&|feat\.|ft\./i)[0]?.trim();
      const normTopArtist = normalizeText(topPrimaryArtist || "");
      if (topPrimaryArtist && normTopArtist && !seenArtists.has(normTopArtist)) {
        seenArtists.add(normTopArtist);
        artists.push({
          id: `artist-derived-${normTopArtist.replace(/\s+/g, "-")}`,
          name: topPrimaryArtist,
          genre: "Artis Populer",
          avatar:
            VERIFIED_ARTIST_AVATARS[normTopArtist] ||
            finalSongs[0].artworkUrl100 ||
            `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(topPrimaryArtist)}&backgroundColor=1f1f1f&textColor=ffffff`
        });
      }
    }

    // Build clean music-focused suggestions
    const musicSuggestions: string[] = [];
    const seenSug = new Set<string>();
    const pushSug = (s: string) => {
      const clean = s.trim();
      const key = clean.toLowerCase();
      if (clean && !seenSug.has(key)) {
        seenSug.add(key);
        musicSuggestions.push(clean);
      }
    };
    if (effectiveArtistName) pushSug(effectiveArtistName);
    for (const s of finalSongs.slice(0, 4)) {
      pushSug(`${s.artistName} ${s.trackName}`);
    }
    for (const s of liveSuggestions) {
      if (musicSuggestions.length >= 8) break;
      pushSug(s);
    }

    return NextResponse.json({
      topResult,
      songs: finalSongs.slice(0, 30),
      artists: artists.slice(0, 6),
      albums: albums.slice(0, 8),
      suggestions: musicSuggestions.slice(0, 8),
      correctedQuery: correctedQuery && normalizeText(correctedQuery) !== queryClean ? correctedQuery : null,
      originalQuery: queryRaw,
      results: finalSongs.slice(0, 30)
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message, results: [], songs: [], artists: [], albums: [] }, { status: 500 });
  }
}
