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
const MAX_RANGE_CHUNK_BYTES = 2621440; // 2.5 MB per Range chunk (fewer mid-song chunk fetches, safely under Vercel 4.5MB limit)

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

async function resolveStreamInfo(videoId: string, forceRefresh = false): Promise<CachedStreamInfo | null> {
  if (!forceRefresh) {
    const cached = streamCache.get(videoId);
    if (cached && cached.expires > Date.now()) {
      return cached;
    }
  } else {
    streamCache.delete(videoId);
  }

  const existingPromise = inflightExtractions.get(videoId);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<CachedStreamInfo | null> => {
    try {
      const ytdl = getYtdl();
      const info = await ytdl.getInfo(`https://www.youtube.com/watch?v=${videoId}`);

      const audioOnly = (info.formats || []).filter(
        (f: any) => f.hasAudio && !f.hasVideo && f.url
      );

      // Prefer highest-bitrate audio/mp4 (itag 140 = 128kbps AAC-LC, 100% native on iOS Safari, Chrome & Android!)
      const mp4Formats = audioOnly
        .filter((f: any) => (f.mimeType || "").toLowerCase().includes("mp4"))
        .sort((a: any, b: any) => {
          if (a.itag === 140 && b.itag !== 140) return -1;
          if (b.itag === 140 && a.itag !== 140) return 1;
          return (b.bitrate || 0) - (a.bitrate || 0);
        });

      let chosen = mp4Formats[0];
      if (!chosen && audioOnly.length > 0) {
        chosen = [...audioOnly].sort((a: any, b: any) => (b.bitrate || 0) - (a.bitrate || 0))[0];
      }
      if (!chosen) {
        const anyAudio = (info.formats || []).filter((f: any) => f.hasAudio && f.url);
        chosen = anyAudio[0];
      }

      if (!chosen || !chosen.url) {
        return null;
      }

      let contentLength = parseInt(String(chosen.contentLength || "0"), 10) || 0;
      if (contentLength <= 0) {
        try {
          const probe = await fetch(chosen.url, {
            method: "GET",
            headers: {
              Range: "bytes=0-0",
              "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15"
            }
          });
          const cr = probe.headers.get("content-range") || "";
          const totalMatch = cr.match(/\/(\d+)$/);
          if (totalMatch) {
            contentLength = parseInt(totalMatch[1], 10) || 0;
          }
          await probe.body?.cancel?.().catch(() => {});
        } catch {}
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
      streamCache.set(videoId, entry);
      return entry;
    } catch (err) {
      console.error("Stream extraction error:", videoId, err);
      return null;
    } finally {
      inflightExtractions.delete(videoId);
    }
  })();

  inflightExtractions.set(videoId, task);
  return task;
}

export async function HEAD(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const videoId = (searchParams.get("id") || searchParams.get("videoId") || "").trim();
  if (!videoId || videoId.length < 5) {
    return new NextResponse(null, { status: 400 });
  }

  const info = await resolveStreamInfo(videoId);
  if (!info) {
    return new NextResponse(null, { status: 404 });
  }

  const headers = new Headers({
    "Content-Type": info.mimeType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=1800"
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

  if (!videoId || videoId.length < 5) {
    return NextResponse.json({ error: "Missing or invalid videoId" }, { status: 400 });
  }

  let info = await resolveStreamInfo(videoId);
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
      title: info.title
    });
  }

  const rangeHeader = req.headers.get("range");
  const totalSize = info.contentLength;

  const fetchUpstreamRange = async (streamInfo: CachedStreamInfo) => {
    const upstreamHeaders: Record<string, string> = {
      "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15"
    };

    let start = 0;
    let end = streamInfo.contentLength > 0 ? Math.min(streamInfo.contentLength - 1, MAX_RANGE_CHUNK_BYTES - 1) : MAX_RANGE_CHUNK_BYTES - 1;
    let isPartial = false;

    if (rangeHeader) {
      const m = rangeHeader.match(/bytes=(\d*)-(\d*)/i);
      if (m) {
        isPartial = true;
        start = m[1] ? parseInt(m[1], 10) : 0;
        if (streamInfo.contentLength > 0 && start >= streamInfo.contentLength) {
          start = Math.max(0, streamInfo.contentLength - 1);
        }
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
    } else if (streamInfo.contentLength > MAX_RANGE_CHUNK_BYTES) {
      // Even without explicit Range header, stream initial chunk cleanly as 206 so Safari/Chrome can seek and stay under serverless limits
      isPartial = true;
      upstreamHeaders["Range"] = `bytes=0-${MAX_RANGE_CHUNK_BYTES - 1}`;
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
    let { upstreamRes, start, end, isPartial } = await fetchUpstreamRange(info);

    // If cached googlevideo URL expired (403/410), range drifted across serverless instances (416), or transient 5xx, refresh once and retry seamlessly
    if (
      upstreamRes.status === 403 ||
      upstreamRes.status === 410 ||
      upstreamRes.status === 416 ||
      upstreamRes.status >= 500
    ) {
      await upstreamRes.body?.cancel?.().catch(() => {});
      const refreshed = await resolveStreamInfo(videoId, true);
      if (!refreshed) {
        return NextResponse.json({ error: "Failed to refresh audio stream" }, { status: 502 });
      }
      info = refreshed;
      ({ upstreamRes, start, end, isPartial } = await fetchUpstreamRange(info));
    }

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return NextResponse.json(
        { error: `Upstream audio error (${upstreamRes.status})` },
        { status: 502 }
      );
    }

    const resHeaders = new Headers();
    resHeaders.set("Content-Type", info.mimeType);
    resHeaders.set("Accept-Ranges", "bytes");
    resHeaders.set("Cache-Control", "private, max-age=1800");
    resHeaders.set("X-Content-Type-Options", "nosniff");

    const upstreamContentRange = upstreamRes.headers.get("content-range");
    const upstreamContentLength = upstreamRes.headers.get("content-length");

    if (upstreamRes.status === 206 || isPartial) {
      if (upstreamContentRange) {
        resHeaders.set("Content-Range", upstreamContentRange);
      } else if (totalSize > 0) {
        resHeaders.set("Content-Range", `bytes ${start}-${end}/${totalSize}`);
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
