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

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function IslandWaveform({ active, loading }: { active: boolean; loading: boolean }) {
  const heights = [0.42, 0.78, 1.0, 0.62, 0.92, 0.54, 0.36];
  return (
    <div
      className="flex items-center justify-center gap-[2.5px] h-4 w-8 flex-shrink-0"
      aria-hidden="true"
    >
      {heights.map((base, idx) => (
        <span
          key={idx}
          className={`w-[2.5px] rounded-full transition-all duration-300 ${
            loading
              ? "bg-white/60 animate-pulse"
              : active
              ? "bg-gradient-to-t from-[#f59e0b] to-[#fde68a] brnsic-island-bar"
              : "bg-white/30"
          }`}
          style={{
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
  const [viewportWidth, setViewportWidth] = useState<number>(0);
  const [viewportHeight, setViewportHeight] = useState<number>(0);
  const [isTouchPhone, setIsTouchPhone] = useState<boolean>(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastTrackKeyRef = useRef<string>("");

  // Track viewport size cleanly so the island ONLY appears on Desktop/Laptop screens (>= 1024px)
  // and adapts to every laptop/desktop resolution (1024px, 1280px, 1366px, 1440px, 1920px, ultrawide)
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
      // Treat touch-only phones (including landscape phones < 1024px or short screens) as non-desktop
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

  // Collapse automatically if window shrinks below desktop width
  useEffect(() => {
    if (!isDesktopViewport && expanded) {
      setExpanded(false);
    }
  }, [isDesktopViewport, expanded]);

  // Briefly morph pill wider when track changes (Apple Music Dynamic Island effect)
  useEffect(() => {
    const key = `${track.id}::${track.title}`;
    if (!lastTrackKeyRef.current) {
      lastTrackKeyRef.current = key;
      return;
    }
    if (lastTrackKeyRef.current !== key) {
      lastTrackKeyRef.current = key;
      if (!expanded && isDesktopViewport) {
        setTrackAnnouncement(true);
        const timer = window.setTimeout(() => setTrackAnnouncement(false), 2600);
        return () => window.clearTimeout(timer);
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

  // Smart notch docking for Desktop & Laptop screens:
  // - Wide laptops (>= 1220px) & center position: sits cleanly in the top-center notch slot of the header (top: 8px)
  // - Compact/split laptop windows (1024px..1219px) or left/right positions: docks cleanly below header (top: 62px)
  const topOffset = position === "center" && !isCompactLaptop ? 8 : 62;

  const anchorStyle: React.CSSProperties =
    position === "center"
      ? { top: `${topOffset}px`, left: "50%", transform: "translateX(-50%)" }
      : position === "left"
      ? { top: `${topOffset}px`, left: "16px" }
      : { top: `${topOffset}px`, right: "16px" };

  const collapsedWidth = trackAnnouncement
    ? Math.min(316, viewportWidth - 40)
    : isCompactLaptop
    ? 204
    : isStandardLaptop
    ? 226
    : 256;

  const expandedWidth = Math.min(392, Math.max(324, Math.round(viewportWidth * 0.27)));

  const showTitleInPill = trackAnnouncement || viewportWidth >= 1220;
  const safeDuration = Math.max(1, duration || track.duration || 210);
  const coverSrc = track.cover || fallbackIcon;
  const isLongTitle = (track.title || "").length > 22;

  return (
    <div
      ref={rootRef}
      style={anchorStyle}
      className="hidden lg:block fixed z-[45] pointer-events-auto select-none"
      aria-label="Brnsic Dynamic Island"
    >
      <div
        className={`relative bg-black text-white border border-white/15 overflow-hidden brnsic-island-shell ${
          expanded
            ? "shadow-[0_24px_64px_rgba(0,0,0,0.92),0_0_0_1px_rgba(255,255,255,0.08)_inset]"
            : "shadow-[0_10px_32px_rgba(0,0,0,0.85),0_0_0_0.5px_rgba(255,255,255,0.06)_inset] hover:border-white/25"
        }`}
        style={{
          width: `${expanded ? expandedWidth : collapsedWidth}px`,
          borderRadius: expanded ? (isShortScreen ? "28px" : "32px") : "9999px"
        }}
      >
        {/* Subtle top hairline specular sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
        />

        {!expanded ? (
          /* ================= COLLAPSED CAPSULE PILL ================= */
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
            className="group flex items-center justify-between gap-2.5 cursor-pointer transition-colors h-[38px] px-2.5"
          >
            {/* Cover Art with Subtle Live Ring */}
            <div className="relative flex-shrink-0">
              <img
                src={coverSrc}
                alt={track.title}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = fallbackIcon;
                }}
                className={`w-6 h-6 rounded-lg object-cover ring-1 ${
                  isPlaying ? "ring-white/30" : "ring-white/10"
                }`}
              />
              {isLoading && (
                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              )}
            </div>

            {/* Adaptive Track Info Peek (Shown on laptops & track-change morph) */}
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

            {/* Quick Play/Pause Mini Button on Desktop Hover */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePlay();
              }}
              aria-label={isPlaying ? "Jeda lagu" : "Putar lagu"}
              title={isPlaying ? "Jeda" : "Putar"}
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-6 h-6 rounded-full bg-white/12 hover:bg-white/22 text-white flex items-center justify-center transition-all flex-shrink-0"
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

            {/* Live Equalizer Waveform */}
            <IslandWaveform active={isPlaying} loading={isLoading} />
          </div>
        ) : (
          /* ================= EXPANDED LUXURY AMOLED CARD ================= */
          <div className={isShortScreen ? "p-3.5" : "p-4"}>
            {/* Top Row: Album Art + Track Meta + Waveform + Close */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onOpenFullscreen();
                }}
                className="relative flex-shrink-0 group/art rounded-2xl overflow-hidden focus:outline-none focus:ring-2 focus:ring-white/40"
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
                      <span className="text-[14.5px] font-extrabold text-white tracking-tight" aria-hidden="true">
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
                <IslandWaveform active={isPlaying} loading={isLoading} />
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Kecilkan Dynamic Island"
                  title="Kecilkan (Esc)"
                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white/75 hover:text-white flex items-center justify-center transition cursor-pointer"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Live Zero-Lag Inline iOS-Style Timeline powered by playbackClock */}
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

            {/* Controls Row: Like | Prev | Play/Pause | Next | Fullscreen */}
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

            {/* Laptop Quick Position Bar + Collapse Handle */}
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

              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Lipat Dynamic Island"
                className="w-12 h-1.5 rounded-full bg-white/30 hover:bg-white/60 transition cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
