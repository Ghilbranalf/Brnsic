"use client";

import React, { useEffect, useRef, useState } from "react";
import { PlaybackTime, createPlaybackClock } from "@/lib/playback-clock";

type PlaybackClock = ReturnType<typeof createPlaybackClock>;

export interface WebDynamicIslandTrack {
  id: string;
  title: string;
  artist: string;
  cover?: string;
  duration?: number;
}

interface WebDynamicIslandProps {
  track: WebDynamicIslandTrack;
  isPlaying: boolean;
  isLoading: boolean;
  isLiked: boolean;
  position: "left" | "center" | "right";
  playbackClock: PlaybackClock;
  duration: number;
  fallbackIcon: string;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleLike: () => void;
  onSeek: (seconds: number) => void;
  onOpenFullscreen: () => void;
  onChangePosition: (pos: "left" | "center" | "right") => void;
}

const DEFAULT_WAVE_COLOR = "#E5E7EB";
const MONOCHROME_WAVE_COLOR = "#E5E7EB";
const coverColorCache = new Map<string, string>();

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (h < 60) [rn, gn, bn] = [c, x, 0];
  else if (h < 120) [rn, gn, bn] = [x, c, 0];
  else if (h < 180) [rn, gn, bn] = [0, c, x];
  else if (h < 240) [rn, gn, bn] = [0, x, c];
  else if (h < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round((n + m) * 255)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(rn)}${toHex(gn)}${toHex(bn)}`;
}

function extractAdaptiveCoverColor(src: string): Promise<string> {
  if (!src) return Promise.resolve(DEFAULT_WAVE_COLOR);
  const cached = coverColorCache.get(src);
  if (cached) return Promise.resolve(cached);

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    let settled = false;
    const finish = (color: string) => {
      if (settled) return;
      settled = true;
      coverColorCache.set(src, color);
      resolve(color);
    };

    const timeout = window.setTimeout(() => finish(DEFAULT_WAVE_COLOR), 2500);

    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return finish(DEFAULT_WAVE_COLOR);
        ctx.drawImage(img, 0, 0, 16, 16);
        const { data } = ctx.getImageData(0, 0, 16, 16);

        const bucketWeight = new Float32Array(12);
        const bucketBestScore = new Float32Array(12);
        const bucketBestHsv: Array<[number, number, number] | null> = new Array(12).fill(null);

        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;
          const [h, s, v] = rgbToHsv(data[i], data[i + 1], data[i + 2]);
          if (s >= 0.18 && v >= 0.22) {
            const score = s * (0.45 + 0.55 * v);
            const bin = Math.floor(h / 30) % 12;
            bucketWeight[bin] += score;
            if (score > bucketBestScore[bin]) {
              bucketBestScore[bin] = score;
              bucketBestHsv[bin] = [h, s, v];
            }
          }
        }

        let bestBin = -1;
        let maxWeight = 0;
        for (let i = 0; i < 12; i++) {
          if (bucketWeight[i] > maxWeight) {
            maxWeight = bucketWeight[i];
            bestBin = i;
          }
        }

        if (bestBin < 0 || !bucketBestHsv[bestBin]) {
          return finish(MONOCHROME_WAVE_COLOR);
        }

        const [h, s, v] = bucketBestHsv[bestBin]!;
        const boostedS = Math.max(0.55, Math.min(0.92, s * 1.15));
        const boostedV = Math.max(0.92, v);
        finish(hsvToHex(h, boostedS, boostedV));
      } catch {
        finish(DEFAULT_WAVE_COLOR);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timeout);
      finish(DEFAULT_WAVE_COLOR);
    };

    img.src = src;
  });
}

function IslandWaveform({
  active,
  loading,
  color
}: {
  active: boolean;
  loading: boolean;
  color: string;
}) {
  const heights = [0.42, 0.78, 1.0, 0.62, 0.88];
  return (
    <div
      className="flex items-center justify-center gap-[2.5px] h-4 w-6 flex-shrink-0"
      aria-hidden="true"
    >
      {heights.map((base, idx) => (
        <span
          key={idx}
          className={`w-[2.5px] rounded-full transition-all duration-300 ${
            loading ? "animate-pulse" : active ? "brnsic-island-bar" : ""
          }`}
          style={{
            backgroundColor: loading
              ? "rgba(255,255,255,0.65)"
              : active
              ? color
              : "rgba(255,255,255,0.32)",
            height: active ? undefined : `${Math.max(3, Math.round(base * 7))}px`,
            animationDelay: active ? `${idx * 95}ms` : undefined,
            animationDuration: active ? `${580 + (idx % 3) * 140}ms` : undefined
          }}
        />
      ))}
    </div>
  );
}

export default function WebDynamicIsland({
  track,
  isPlaying,
  isLoading,
  isLiked,
  position,
  playbackClock,
  duration,
  fallbackIcon,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleLike,
  onSeek,
  onOpenFullscreen,
  onChangePosition
}: WebDynamicIslandProps) {
  const [expanded, setExpanded] = useState(false);
  const [trackAnnouncement, setTrackAnnouncement] = useState(false);
  const [morphPulse, setMorphPulse] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(0);
  const [viewportHeight, setViewportHeight] = useState<number>(0);
  const [isTouchPhone, setIsTouchPhone] = useState<boolean>(false);
  const [waveColor, setWaveColor] = useState<string>(DEFAULT_WAVE_COLOR);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastTrackKeyRef = useRef<string>("");

  const coverSrc = track.cover || fallbackIcon;

  // Ensure any stale Chrome Document PiP window from an older session is immediately closed
  useEffect(() => {
    try {
      const dpip = (window as Window & { documentPictureInPicture?: { window?: Window | null } })
        .documentPictureInPicture;
      if (dpip?.window && !dpip.window.closed) {
        dpip.window.close();
      }
      if ("mediaSession" in navigator) {
        (
          navigator.mediaSession as MediaSession & {
            setActionHandler?: (action: string, handler: (() => void) | null) => void;
          }
        ).setActionHandler?.("enterpictureinpicture", null);
      }
    } catch {}
  }, []);

  // Track viewport size cleanly so the island ONLY appears on Desktop/Laptop screens (>= 1024px)
  useEffect(() => {
    const syncViewport = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setViewportWidth(w);
      setViewportHeight(h);
      const coarse =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches &&
        !window.matchMedia("(any-pointer: fine)").matches;
      setIsTouchPhone(coarse && (w < 1180 || h < 600));
    };
    syncViewport();
    window.addEventListener("resize", syncViewport, { passive: true });
    window.addEventListener("orientationchange", syncViewport, { passive: true });
    return () => {
      window.removeEventListener("resize", syncViewport);
      window.removeEventListener("orientationchange", syncViewport);
    };
  }, []);

  const isDesktopViewport = viewportWidth >= 1024 && viewportHeight >= 520 && !isTouchPhone;

  // Adaptive album-cover waveform color matching Android v4.1.3 & iPhone Dynamic Island
  useEffect(() => {
    let cancelled = false;
    extractAdaptiveCoverColor(coverSrc).then((color) => {
      if (!cancelled) setWaveColor(color);
    });
    return () => {
      cancelled = true;
    };
  }, [coverSrc]);

  // Collapse automatically if window shrinks below desktop width
  useEffect(() => {
    if (!isDesktopViewport && expanded) {
      setExpanded(false);
    }
  }, [isDesktopViewport, expanded]);

  // Authentic iPhone track-change breath & title peek morph
  useEffect(() => {
    const key = `${track.id}::${track.title}`;
    if (!lastTrackKeyRef.current) {
      lastTrackKeyRef.current = key;
      return;
    }
    if (lastTrackKeyRef.current !== key) {
      lastTrackKeyRef.current = key;
      if (!expanded && isDesktopViewport) {
        setMorphPulse(true);
        setTrackAnnouncement(true);
        const pulseTimer = window.setTimeout(() => setMorphPulse(false), 380);
        const announceTimer = window.setTimeout(() => setTrackAnnouncement(false), 2600);
        return () => {
          window.clearTimeout(pulseTimer);
          window.clearTimeout(announceTimer);
        };
      }
    }
  }, [track.id, track.title, expanded, isDesktopViewport]);

  // Close expanded card on outside click or Escape
  useEffect(() => {
    if (!expanded) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (rootRef.current && target && !rootRef.current.contains(target)) {
        setExpanded(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown, { passive: true });
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [expanded]);

  if (!isDesktopViewport) {
    return null;
  }

  const isCompactLaptop = viewportWidth < 1220;
  const isStandardLaptop = viewportWidth >= 1220 && viewportWidth < 1520;
  const isShortScreen = viewportHeight < 740;

  // Smart notch docking for Desktop & Laptop screens (exact top-center like iPhone & HP)
  const topOffset = position === "center" && !isCompactLaptop ? 8 : 62;

  const anchorStyle: React.CSSProperties =
    position === "center"
      ? { top: `${topOffset}px`, left: "50%", transform: "translateX(-50%)" }
      : position === "left"
      ? { top: `${topOffset}px`, left: "16px" }
      : { top: `${topOffset}px`, right: "16px" };

  const collapsedWidth = trackAnnouncement
    ? Math.min(312, viewportWidth - 40)
    : isCompactLaptop
    ? 198
    : isStandardLaptop
    ? 222
    : 248;

  const expandedWidth = Math.min(392, Math.max(328, Math.round(viewportWidth * 0.27)));
  const showTitleInPill = trackAnnouncement || viewportWidth >= 1220;
  const safeDuration = Math.max(1, duration || track.duration || 210);
  const isLongTitle = (track.title || "").length > 22;

  return (
    <div
      ref={rootRef}
      style={anchorStyle}
      className="hidden lg:block fixed z-[45] pointer-events-auto select-none"
      aria-label="Brnsic Dynamic Island"
    >
      <div
        className={`relative bg-black text-white border overflow-hidden brnsic-island-shell ${
          expanded
            ? "border-white/[0.12] shadow-[0_24px_64px_rgba(0,0,0,0.92),0_0_0_1px_rgba(255,255,255,0.06)_inset]"
            : "border-white/[0.09] shadow-[0_10px_32px_rgba(0,0,0,0.85),0_0_0_0.5px_rgba(255,255,255,0.04)_inset] hover:border-white/[0.18]"
        }`}
        style={{
          width: `${expanded ? expandedWidth : collapsedWidth}px`,
          borderRadius: expanded ? (isShortScreen ? "28px" : "34px") : "9999px",
          transform: !expanded && morphPulse ? "scale(1.06, 1.03)" : "scale(1, 1)",
          transformOrigin: "top center"
        }}
      >
        {/* Subtle top hairline specular sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent"
        />

        {!expanded ? (
          /* ================= COLLAPSED IPHONE CAPSULE PILL (1:1 SYMMETRICAL) ================= */
          <div
            role="button"
            tabIndex={0}
            aria-expanded={false}
            aria-label={`Buka Dynamic Island: ${track.title} oleh ${track.artist}`}
            onClick={() => {
              setTrackAnnouncement(false);
              setExpanded(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setTrackAnnouncement(false);
                setExpanded(true);
              }
            }}
            className="group flex items-center justify-between gap-2.5 cursor-pointer transition-colors h-[38px] px-[7px]"
          >
            {/* Left Slot: 24×24 Concentric Squircle Album Cover */}
            <div className="relative w-6 h-6 flex items-center justify-center flex-shrink-0">
              <img
                src={coverSrc}
                alt={track.title}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = fallbackIcon;
                }}
                className={`w-6 h-6 rounded-[8px] object-cover ring-1 transition-opacity duration-200 ${
                  morphPulse ? "opacity-40" : "opacity-100"
                } ${isPlaying ? "ring-white/20" : "ring-white/10"}`}
              />
              {isLoading && (
                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              )}
            </div>

            {/* Center Track Peek */}
            {showTitleInPill ? (
              <div className="min-w-0 flex-1 flex flex-col justify-center leading-tight overflow-hidden">
                <span className="text-[11.5px] font-bold text-white truncate">
                  {track.title}
                </span>
                {trackAnnouncement && (
                  <span className="text-[10px] text-white/55 truncate">
                    {track.artist}
                  </span>
                )}
              </div>
            ) : (
              <div className="flex-1" />
            )}

            {/* Quick Play/Pause Mini Button on Hover */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlay();
              }}
              aria-label={isPlaying ? "Jeda lagu" : "Putar lagu"}
              title={isPlaying ? "Jeda" : "Putar"}
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-6 h-6 rounded-full bg-white/12 hover:bg-white/22 text-white flex items-center justify-center transition-all flex-shrink-0 cursor-pointer"
            >
              {isLoading ? (
                <span className="w-3 h-3 rounded-full border-2 border-white/30 border-t-white animate-spin" />
              ) : isPlaying ? (
                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                </svg>
              ) : (
                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </button>

            {/* Right Slot: Exact 24px Adaptive 5-Bar Waveform (1:1 symmetrical with left cover) */}
            <div className="w-6 h-6 flex items-center justify-center flex-shrink-0">
              <IslandWaveform active={isPlaying} loading={isLoading} color={waveColor} />
            </div>
          </div>
        ) : (
          /* ================= EXPANDED LUXURY AMOLED CARD ================= */
          <div className={isShortScreen ? "p-3.5" : "p-4"}>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onOpenFullscreen();
                }}
                className="relative flex-shrink-0 group/art rounded-2xl overflow-hidden focus:outline-none focus:ring-2 focus:ring-white/40 cursor-pointer"
                title="Buka tampilan lirik layar penuh"
              >
                <img
                  src={coverSrc}
                  alt={track.title}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = fallbackIcon;
                  }}
                  className={`${
                    isShortScreen ? "w-12 h-12" : "w-14 h-14"
                  } object-cover rounded-2xl ring-1 ring-white/15 group-hover/art:scale-105 transition-transform duration-300`}
                />
              </button>

              <div
                onClick={() => {
                  setExpanded(false);
                  onOpenFullscreen();
                }}
                className="min-w-0 flex-1 cursor-pointer overflow-hidden"
              >
                <div className="overflow-hidden whitespace-nowrap">
                  {isLongTitle ? (
                    <div className="animate-marquee-smooth gap-6">
                      <span className="text-[14.5px] font-extrabold text-white tracking-tight">
                        {track.title}
                      </span>
                      <span
                        className="text-[14.5px] font-extrabold text-white tracking-tight"
                        aria-hidden="true"
                      >
                        {track.title}
                      </span>
                    </div>
                  ) : (
                    <div className="text-[14.5px] font-extrabold text-white tracking-tight truncate">
                      {track.title}
                    </div>
                  )}
                </div>
                <div className="text-xs font-medium text-[#a3a3a3] truncate mt-0.5">
                  {track.artist}
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-shrink-0">
                <IslandWaveform active={isPlaying} loading={isLoading} color={waveColor} />
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Kecilkan Dynamic Island"
                  title="Kecilkan (Esc)"
                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white/75 hover:text-white flex items-center justify-center transition cursor-pointer"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="18 15 12 9 6 15" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Live Zero-Lag Inline 4px iOS Timeline */}
            <div className={isShortScreen ? "mt-3" : "mt-3.5"}>
              <PlaybackTime clock={playbackClock}>
                {(time) => {
                  const clamped = Math.max(0, Math.min(safeDuration, time));
                  const pct = (clamped / safeDuration) * 100;
                  const remaining = Math.max(0, safeDuration - clamped);
                  return (
                    <div className="flex items-center gap-2.5">
                      <span className="text-[10.5px] font-medium text-white/50 tabular-nums min-w-[28px]">
                        {formatClock(clamped)}
                      </span>
                      <div className="relative flex-1 flex items-center h-5 group/seek">
                        <div className="w-full h-[4px] rounded-full bg-white/18 overflow-hidden group-hover/seek:h-[5px] transition-all">
                          <div
                            className="h-full bg-white rounded-full transition-[width] duration-150"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span
                          aria-hidden="true"
                          style={{ left: `calc(${pct}% - 5px)` }}
                          className="pointer-events-none absolute w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.65)] opacity-85 group-hover/seek:opacity-100 group-hover/seek:scale-110 transition-transform"
                        />
                        <input
                          type="range"
                          min={0}
                          max={safeDuration}
                          step={0.5}
                          value={clamped}
                          aria-label="Posisi lagu di Dynamic Island"
                          onChange={(e) => onSeek(Number(e.currentTarget.value))}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                      </div>
                      <span className="text-[10.5px] font-medium text-white/50 tabular-nums min-w-[32px] text-right">
                        -{formatClock(remaining)}
                      </span>
                    </div>
                  );
                }}
              </PlaybackTime>
            </div>

            {/* Symmetrical 5-Button Controls */}
            <div className={`flex items-center justify-between px-1 ${isShortScreen ? "mt-2" : "mt-3"}`}>
              <button
                type="button"
                onClick={onToggleLike}
                aria-label={isLiked ? "Hapus dari disukai" : "Sukai lagu ini"}
                title={isLiked ? "Disukai" : "Sukai"}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 cursor-pointer ${
                  isLiked
                    ? "text-[#1ed760] bg-[#1ed760]/12 hover:bg-[#1ed760]/20"
                    : "text-white/70 hover:text-white hover:bg-white/10"
                }`}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill={isLiked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                </svg>
              </button>

              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Lagu sebelumnya"
                  title="Sebelumnya"
                  className="w-9 h-9 rounded-full hover:bg-white/10 text-white flex items-center justify-center transition active:scale-90 cursor-pointer"
                >
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
                  </svg>
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={isLoading ? "Memuat lagu" : isPlaying ? "Jeda" : "Putar"}
                  title={isPlaying ? "Jeda" : "Putar"}
                  className="w-11 h-11 rounded-full bg-white text-black hover:scale-105 active:scale-95 transition flex items-center justify-center shadow-[0_4px_18px_rgba(255,255,255,0.22)] cursor-pointer"
                >
                  {isLoading ? (
                    <span className="w-4 h-4 rounded-full border-2 border-black/25 border-t-black animate-spin" />
                  ) : isPlaying ? (
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                    </svg>
                  ) : (
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" className="translate-x-[1px]">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Lagu berikutnya"
                  title="Berikutnya"
                  className="w-9 h-9 rounded-full hover:bg-white/10 text-white flex items-center justify-center transition active:scale-90 cursor-pointer"
                >
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
                  </svg>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onOpenFullscreen();
                }}
                aria-label="Buka layar penuh dan lirik"
                title="Layar Penuh & Lirik"
                className="w-9 h-9 rounded-full text-white/70 hover:text-white hover:bg-white/10 flex items-center justify-center transition active:scale-90 cursor-pointer"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 3 21 3 21 9" />
                  <polyline points="9 21 3 21 3 15" />
                  <line x1="21" y1="3" x2="14" y2="10" />
                  <line x1="3" y1="21" x2="10" y2="14" />
                </svg>
              </button>
            </div>

            {/* Footer: Position + Native Windows Desktop App Download */}
            <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1" role="group" aria-label="Posisi Dynamic Island">
                {(["left", "center", "right"] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => onChangePosition(pos)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition cursor-pointer ${
                      position === pos
                        ? "bg-white text-black"
                        : "bg-white/8 text-white/60 hover:text-white hover:bg-white/15"
                    }`}
                  >
                    {pos === "left" ? "Kiri" : pos === "center" ? "Tengah" : "Kanan"}
                  </button>
                ))}
              </div>

              <a
                href="/api/download/desktop"
                title="Unduh Aplikasi Brnsic Desktop Windows (.exe) agar Dynamic Island juga melayang tanpa bingkai di luar browser"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-white/10 hover:bg-[#1ed760] text-white hover:text-black transition cursor-pointer"
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                App Windows
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
