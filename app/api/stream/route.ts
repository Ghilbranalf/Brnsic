import { NextRequest, NextResponse } from "next/server";
import { Ytdl, Client } from "@distube/ytdl-core";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

interface CachedStreamInfo {
  url: string;
  mimeType: string;
  contentLength: number;
  bitrate: number;
  title: string;
  expires: number;
}

const STREAM_CACHE_TTL_MS = 45 * 60 * 1000; // 45m: prevents stale/expired googlevideo URLs dropping mid-song
const MAX_RANGE_CHUNK_BYTES = 4194304; // 4.0 MB per Range chunk: fits most 3-4m 128kbps AAC songs in 1 request while staying under Vercel 4.5MB limit
const EXTRACT_TIMEOUT_MS = 12000;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
    promise.then(
      (value) => {
        if (timer) clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      }
    );
  });
}

let ytdlInstance: Ytdl | null = null;
function getYtdl(): Ytdl {
  if (!ytdlInstance) {
    ytdlInstance = new Ytdl({
      clients: [Client.VisionOS, Client.WebEmbedded, Client.Tv]
    });
  }
  return ytdlInstance;
}

const streamCache = new Map<string, CachedStreamInfo>();
const inflightExtractions = new Map<string, Promise<CachedStreamInfo | null>>();

function normalizeMimeType(rawMime: string): string {
  const lower = (rawMime || "").toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a") || lower.includes("aac")) {
    return "audio/mp4";
  }
  if (lower.includes("mpeg") || lower.includes("mp3")) {
    return "audio/mpeg";
  }
  if (lower.includes("webm")) {
    return "audio/webm";
  }
  return "audio/mp4";
}

type StreamQuality = "low" | "normal" | "high";

function parseStreamQuality(raw: string | null): StreamQuality {
  const val = (raw || "").trim().toLowerCase();
  if (val === "low" || val === "hemat" || val === "saver") return "low";
  if (val === "high" || val === "tinggi" || val === "hd" || val === "max") return "high";
  return "normal";
}

function selectAudioFormatForQuality(audioOnly: any[], quality: StreamQuality): any | undefined {
  if (!audioOnly.length) return undefined;
  const mp4Formats = audioOnly.filter((f: any) => (f.mimeType || "").toLowerCase().includes("mp4"));

  if (quality === "low") {
    // Low / Data Saver (~48-64 kbps): prefer low-bitrate AAC (itag 139) or lowest clean audio-only stream
    const lowMp4 = [...mp4Formats].sort((a: any, b: any) => {
      if (a.itag === 139 && b.itag !== 139) return -1;
      if (b.itag === 139 && a.itag !== 139) return 1;
      const bitDiff = (a.bitrate || 999999) - (b.bitrate || 999999);
      if (bitDiff !== 0) return bitDiff;
      return (a.itag || 9999) - (b.itag || 9999);
    });
    if (lowMp4[0] && (lowMp4[0].bitrate || 0) <= 96000) return lowMp4[0];
    const lowAny = [...audioOnly].sort((a: any, b: any) => {
      const bitDiff = (a.bitrate || 999999) - (b.bitrate || 999999);
      if (bitDiff !== 0) return bitDiff;
      return (a.itag || 9999) - (b.itag || 9999);
    });
    return lowAny[0] || lowMp4[0];
  }

  if (quality === "high") {
    // High / HD (~160-256 kbps): prefer highest-bitrate AAC (itag 141) or high-bitrate Opus (itag 251) / max bitrate
    const highMp4 = [...mp4Formats].sort((a: any, b: any) => {
      if (a.itag === 141 && b.itag !== 141) return -1;
      if (b.itag === 141 && a.itag !== 141) return 1;
      const bitDiff = (b.bitrate || 0) - (a.bitrate || 0);
      if (bitDiff !== 0) return bitDiff;
      return (a.itag || 9999) - (b.itag || 9999);
    });
    const highAny = [...audioOnly].sort((a: any, b: any) => {
      if (a.itag === 141 && b.itag !== 141) return -1;
      if (b.itag === 141 && a.itag !== 141) return 1;
      if (a.itag === 251 && b.itag !== 251) return -1;
      if (b.itag === 251 && a.itag !== 251) return 1;
      const bitDiff = (b.bitrate || 0) - (a.bitrate || 0);
      if (bitDiff !== 0) return bitDiff;
      return (a.itag || 9999) - (b.itag || 9999);
    });
    if (highMp4[0] && (highMp4[0].bitrate || 0) >= 160000) return highMp4[0];
    if (highAny[0] && (highAny[0].bitrate || 0) > (highMp4[0]?.bitrate || 0) + 20000) return highAny[0];
    return highMp4[0] || highAny[0];
  }

  // Normal (~128 kbps): prefer itag 140 (128kbps AAC-LC, universal iOS/Android/Chrome)
  const normalMp4 = [...mp4Formats].sort((a: any, b: any) => {
    if (a.itag === 140 && b.itag !== 140) return -1;
    if (b.itag === 140 && a.itag !== 140) return 1;
    const bitDiff = Math.abs((a.bitrate || 128000) - 128000) - Math.abs((b.bitrate || 128000) - 128000);
    if (bitDiff !== 0) return bitDiff;
    return (a.itag || 9999) - (b.itag || 9999);
  });
  if (normalMp4[0]) return normalMp4[0];

  return [...audioOnly].sort((a: any, b: any) => {
    const bitDiff = (b.bitrate || 0) - (a.bitrate || 0);
    if (bitDiff !== 0) return bitDiff;
    return (a.itag || 9999) - (b.itag || 9999);
  })[0];
}

async function resolveStreamInfo(
  videoId: string,
  forceRefresh = false,
  quality: StreamQuality = "normal"
): Promise<CachedStreamInfo | null> {
  const cacheKey = `${videoId}::${quality}`;
  if (!forceRefresh) {
    const cached = streamCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) {
      return cached;
    }
    const existingPromise = inflightExtractions.get(cacheKey);
    if (existingPromise) {
      return existingPromise;
    }
  } else {
    streamCache.delete(cacheKey);
    inflightExtractions.delete(cacheKey);
  }

  let task!: Promise<CachedStreamInfo | null>;
  task = (async (): Promise<CachedStreamInfo | null> => {
    try {
      const ytdl = getYtdl();
      const info = await withTimeout(
        ytdl.getInfo(`https://www.youtube.com/watch?v=${videoId}`),
        EXTRACT_TIMEOUT_MS,
        "ytdl.getInfo"
      );

      const audioOnly = (info.formats || []).filter(
        (f: any) => f.hasAudio && !f.hasVideo && f.url
      );

      let chosen = selectAudioFormatForQuality(audioOnly, quality);
      if (!chosen) {
        const anyAudio = (info.formats || []).filter((f: any) => f.hasAudio && f.url);
        chosen = anyAudio[0];
      }

      if (!chosen || !chosen.url) {
        return null;
      }

      let contentLength = parseInt(String(chosen.contentLength || "0"), 10) || 0;
      if (contentLength <= 0) {
        const probeController = new AbortController();
        const probeTimer = setTimeout(() => probeController.abort(), 6000);
        try {
          const probe = await fetch(chosen.url, {
            method: "GET",
            headers: {
              Range: "bytes=0-0",
              "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15"
            },
            signal: probeController.signal
          });
          const cr = probe.headers.get("content-range") || "";
          const totalMatch = cr.match(/\/(\d+)$/);
          if (totalMatch) {
            contentLength = parseInt(totalMatch[1], 10) || 0;
          }
          await probe.body?.cancel?.().catch(() => {});
        } catch {
        } finally {
          clearTimeout(probeTimer);
        }
      }

      const entry: CachedStreamInfo = {
        url: chosen.url,
        mimeType: normalizeMimeType(chosen.mimeType || "audio/mp4"),
        contentLength,
        bitrate: chosen.bitrate || 128000,
        title: info.videoDetails?.title || "",
        expires: Date.now() + STREAM_CACHE_TTL_MS
      };

      // Prevent unbounded memory growth
      if (streamCache.size > 300) {
        const oldestKey = streamCache.keys().next().value;
        if (oldestKey) streamCache.delete(oldestKey);
      }
      streamCache.set(cacheKey, entry);
      return entry;
    } catch (err) {
      console.error("Stream extraction error:", videoId, err);
      return null;
    } finally {
      if (inflightExtractions.get(cacheKey) === task) {
        inflightExtractions.delete(cacheKey);
      }
    }
  })();

  inflightExtractions.set(cacheKey, task);
  return task;
}

export async function HEAD(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const videoId = (searchParams.get("id") || searchParams.get("videoId") || "").trim();
  const quality = parseStreamQuality(searchParams.get("quality"));
  if (!videoId || videoId.length < 5) {
    return new NextResponse(null, { status: 400 });
  }

  const info = await resolveStreamInfo(videoId, false, quality);
  if (!info) {
    return new NextResponse(null, { status: 404 });
  }

  const headers = new Headers({
    "Content-Type": info.mimeType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=1800",
    Vary: "Range"
  });
  if (info.contentLength > 0) {
    headers.set("Content-Length", String(info.contentLength));
  }
  return new NextResponse(null, { status: 200, headers });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const videoId = (searchParams.get("id") || searchParams.get("videoId") || "").trim();
  const format = searchParams.get("format") || "";
  const prefetch = searchParams.get("prefetch") || "";
  const forceRefresh = searchParams.get("refresh") === "1";
  const quality = parseStreamQuality(searchParams.get("quality"));

  if (!videoId || videoId.length < 5) {
    return NextResponse.json({ error: "Missing or invalid videoId" }, { status: 400 });
  }

  let info = await resolveStreamInfo(videoId, forceRefresh, quality);
  if (!info) {
    return NextResponse.json(
      { error: "No streamable audio found for this track" },
      { status: 404 }
    );
  }

  // Prefetch mode: warm extraction cache without downloading audio bytes
  if (prefetch === "1" || format === "json") {
    return NextResponse.json({
      ok: true,
      mimeType: info.mimeType,
      contentLength: info.contentLength,
      bitrate: info.bitrate,
      quality,
      title: info.title
    });
  }

  const rangeHeader = req.headers.get("range");

  const fetchUpstreamRange = async (streamInfo: CachedStreamInfo) => {
    const upstreamHeaders: Record<string, string> = {
      "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15"
    };

    let start = 0;
    let end =
      streamInfo.contentLength > 0
        ? Math.min(streamInfo.contentLength - 1, MAX_RANGE_CHUNK_BYTES - 1)
        : MAX_RANGE_CHUNK_BYTES - 1;
    let isPartial = false;
    let outOfBounds = false;

    if (rangeHeader) {
      const m = rangeHeader.match(/bytes=(\d*)-(\d*)/i);
      if (m) {
        isPartial = true;
        start = m[1] ? parseInt(m[1], 10) : 0;
        if (streamInfo.contentLength > 0 && start >= streamInfo.contentLength) {
          outOfBounds = true;
        } else {
          const requestedEnd = m[2] ? parseInt(m[2], 10) : NaN;
          if (!isNaN(requestedEnd)) {
            end = Math.min(requestedEnd, start + MAX_RANGE_CHUNK_BYTES - 1);
          } else {
            end = start + MAX_RANGE_CHUNK_BYTES - 1;
          }
          if (streamInfo.contentLength > 0) {
            end = Math.min(end, streamInfo.contentLength - 1);
          }
          if (end < start) {
            end = start;
          }
          upstreamHeaders["Range"] = `bytes=${start}-${end}`;
        }
      }
    } else if (streamInfo.contentLength > MAX_RANGE_CHUNK_BYTES) {
      // Keep non-Range requests safely under Vercel serverless response limits
      isPartial = true;
      upstreamHeaders["Range"] = `bytes=0-${MAX_RANGE_CHUNK_BYTES - 1}`;
    }

    if (outOfBounds) {
      return {
        upstreamRes: new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${streamInfo.contentLength}` }
        }),
        start,
        end,
        isPartial: true
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    let upstreamRes: Response;
    try {
      upstreamRes = await fetch(streamInfo.url, {
        headers: upstreamHeaders,
        redirect: "follow",
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    return { upstreamRes, start, end, isPartial };
  };

  try {
    let result: { upstreamRes: Response; start: number; end: number; isPartial: boolean };
    try {
      result = await fetchUpstreamRange(info);
    } catch {
      const refreshed = await resolveStreamInfo(videoId, true, quality);
      if (!refreshed) {
        return NextResponse.json({ error: "Failed to refresh audio stream" }, { status: 502 });
      }
      info = refreshed;
      result = await fetchUpstreamRange(info);
    }

    let { upstreamRes, start, end } = result;

    // If cached googlevideo URL expired (403/410), range drifted across serverless instances (416), or transient 5xx, refresh once and retry seamlessly
    if (
      upstreamRes.status === 403 ||
      upstreamRes.status === 410 ||
      upstreamRes.status === 416 ||
      upstreamRes.status >= 500
    ) {
      await upstreamRes.body?.cancel?.().catch(() => {});
      const refreshed = await resolveStreamInfo(videoId, true, quality);
      if (!refreshed) {
        return NextResponse.json({ error: "Failed to refresh audio stream" }, { status: 502 });
      }
      info = refreshed;
      ({ upstreamRes, start, end } = await fetchUpstreamRange(info));
    }

    if (upstreamRes.status === 416) {
      await upstreamRes.body?.cancel?.().catch(() => {});
      const headers = new Headers({ "Accept-Ranges": "bytes", Vary: "Range" });
      if (info.contentLength > 0) {
        headers.set("Content-Range", `bytes */${info.contentLength}`);
      }
      return new NextResponse(null, { status: 416, headers });
    }

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      await upstreamRes.body?.cancel?.().catch(() => {});
      return NextResponse.json(
        { error: `Upstream audio error (${upstreamRes.status})` },
        { status: 502 }
      );
    }

    const resHeaders = new Headers();
    resHeaders.set("Content-Type", info.mimeType);
    resHeaders.set("Accept-Ranges", "bytes");
    resHeaders.set("Cache-Control", "private, max-age=1800");
    resHeaders.set("Vary", "Range");
    resHeaders.set("X-Content-Type-Options", "nosniff");

    const upstreamContentRange = upstreamRes.headers.get("content-range");
    const upstreamContentLength = upstreamRes.headers.get("content-length");
    const latestTotalSize = info.contentLength;

    // Only emit HTTP 206 if upstream genuinely returned 206 Partial Content; never wrap a byte-0 200 body as a mid-file 206!
    if (upstreamRes.status === 206) {
      if (upstreamContentRange) {
        resHeaders.set("Content-Range", upstreamContentRange);
      } else if (latestTotalSize > 0) {
        resHeaders.set("Content-Range", `bytes ${start}-${end}/${latestTotalSize}`);
      }
      if (upstreamContentLength) {
        resHeaders.set("Content-Length", upstreamContentLength);
      } else if (end >= start) {
        resHeaders.set("Content-Length", String(end - start + 1));
      }
      return new NextResponse(upstreamRes.body, {
        status: 206,
        headers: resHeaders
      });
    }

    if (upstreamContentLength) {
      resHeaders.set("Content-Length", upstreamContentLength);
    }
    return new NextResponse(upstreamRes.body, {
      status: 200,
      headers: resHeaders
    });
  } catch (err: any) {
    console.error("Stream proxy error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to stream audio" },
      { status: 500 }
    );
  }
}
