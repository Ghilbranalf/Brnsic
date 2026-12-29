"use client";

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState
} from "react";
import { createPortal } from "react-dom";
import { PlaybackTime, createPlaybackClock } from "@/lib/playback-clock";

type PlaybackClock = ReturnType<typeof createPlaybackClock>;

export interface WebDynamicIslandTrack {
  id: string;
  title: string;
  artist: string;
  cover?: string;
  duration?: number;
}

export interface WebDynamicIslandHandle {
  openDesktopFloat: (opts?: { auto?: boolean; bypassUserActivation?: boolean }) => Promise<boolean>;
  closeDesktopFloat: () => void;
  isDesktopFloatOpen: () => boolean;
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
  hideInTab?: boolean;
  desktopFloatAutoEnabled: boolean;
  onToggleDesktopFloatAuto: (enabled: boolean) => void;
  onDesktopFloatStateChange?: (isOpen: boolean) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleLike: () => void;
  onSeek: (seconds: number) => void;
  onOpenFullscreen: () => void;
  onChangePosition: (pos: "left" | "center" | "right") => void;
}

interface DocumentPictureInPictureApi {
  window: Window | null;
  requestWindow: (options?: {
    width?: number;
    height?: number;
    disallowReturnToOpener?: boolean;
    preferInitialWindowPlacement?: boolean;
  }) => Promise<Window>;
}

interface WindowWithDocumentPiP extends Window {
  documentPictureInPicture?: DocumentPictureInPictureApi;
}

const DEFAULT_WAVE_COLOR = "#F59E0B";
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
          const a = data[i + 3];
          if (a < 128) continue;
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
        // Cross-origin cover without ACAO header -> crisp fallback color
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
      className="flex items-center justify-center gap-[2.5px] h-4 w-7 flex-shrink-0"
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
              : "rgba(255,255,255,0.28)",
            height: active ? undefined : `${Math.max(3, Math.round(base * 7))}px`,
            animationDelay: active ? `${idx * 95}ms` : undefined,
            animationDuration: active ? `${580 + (idx % 3) * 140}ms` : undefined
          }}
        />
      ))}
    </div>
  );
}

const PIP_STYLES = `
  *, *::before, *::after {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }
  html, body {
    width: 100%;
    height: 100%;
    background: #000000;
    color: #ffffff;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Inter, sans-serif;
    overflow: hidden;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  #brnsic-pip-root {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #000000;
  }
  .pip-shell {
    width: 100%;
    height: 100%;
    background: #000000;
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 13px 16px 12px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }
  .pip-shell.compact {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
  }
  .pip-sheen {
    position: absolute;
    left: 20px;
    right: 20px;
    top: 0;
    height: 1px;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.22), transparent);
    pointer-events: none;
  }
  .pip-row-top {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .pip-cover-btn {
    border: none;
    background: #161616;
    padding: 0;
    width: 48px;
    height: 48px;
    border-radius: 13px;
    overflow: hidden;
    flex-shrink: 0;
    cursor: pointer;
    box-shadow: 0 0 0 1px rgba(255,255,255,0.12);
    transition: transform 160ms ease;
  }
  .pip-cover-btn:hover { transform: scale(1.04); }
  .pip-cover-btn:active { transform: scale(0.95); }
  .pip-shell.compact .pip-cover-btn {
    width: 34px;
    height: 34px;
    border-radius: 10px;
  }
  .pip-cover-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .pip-meta {
    min-width: 0;
    flex: 1;
    cursor: pointer;
    overflow: hidden;
  }
  .pip-title-wrap {
    overflow: hidden;
    white-space: nowrap;
  }
  .pip-title {
    font-size: 14px;
    font-weight: 700;
    letter-spacing: -0.015em;
    color: #ffffff;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pip-shell.compact .pip-title {
    font-size: 12.5px;
  }
  .pip-marquee {
    display: inline-flex;
    gap: 24px;
    animation: pipMarquee 11s linear infinite;
  }
  @keyframes pipMarquee {
    0%, 15% { transform: translateX(0); }
    100% { transform: translateX(-50%); }
  }
  .pip-artist {
    font-size: 11.5px;
    font-weight: 500;
    color: #9e9e9e;
    margin-top: 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pip-shell.compact .pip-artist {
    font-size: 10.5px;
    margin-top: 1px;
  }
  .pip-right-head {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .pip-wave {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2.5px;
    height: 16px;
    width: 24px;
    flex-shrink: 0;
  }
  .pip-bar {
    width: 2.5px;
    border-radius: 999px;
    height: 5px;
    background: var(--wave-color, #F59E0B);
    transition: background-color 260ms ease, height 220ms ease;
  }
  .pip-bar.active {
    animation: pipWave 680ms ease-in-out infinite;
  }
  .pip-bar.idle {
    background: rgba(255, 255, 255, 0.28);
  }
  @keyframes pipWave {
    0%, 100% { height: 4px; opacity: 0.72; }
    50% { height: 15px; opacity: 1; }
  }
  .pip-timeline {
    display: flex;
    align-items: center;
    gap: 9px;
    margin-top: 8px;
  }
  .pip-time {
    font-size: 10px;
    font-weight: 600;
    color: rgba(255,255,255,0.48);
    font-variant-numeric: tabular-nums;
    min-width: 28px;
  }
  .pip-time.end { text-align: right; min-width: 32px; }
  .pip-seek-box {
    position: relative;
    flex: 1;
    height: 18px;
    display: flex;
    align-items: center;
  }
  .pip-seek-track {
    width: 100%;
    height: 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.18);
    overflow: hidden;
  }
  .pip-seek-fill {
    height: 100%;
    border-radius: 999px;
    background: #ffffff;
    transition: width 150ms linear;
  }
  .pip-seek-thumb {
    position: absolute;
    width: 9px;
    height: 9px;
    border-radius: 999px;
    background: #ffffff;
    box-shadow: 0 0 8px rgba(255,255,255,0.55);
    pointer-events: none;
  }
  .pip-seek-input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }
  .pip-controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 6px;
  }
  .pip-center-ctrls {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .pip-icon-btn {
    border: none;
    background: transparent;
    color: rgba(255,255,255,0.75);
    width: 32px;
    height: 32px;
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background-color 150ms ease, color 150ms ease, transform 120ms ease;
    flex-shrink: 0;
  }
  .pip-icon-btn:hover {
    background: rgba(255,255,255,0.12);
    color: #ffffff;
  }
  .pip-icon-btn:active { transform: scale(0.88); }
  .pip-icon-btn.liked {
    color: #1ed760;
    background: rgba(30, 215, 96, 0.14);
  }
  .pip-icon-btn.subtle {
    width: 26px;
    height: 26px;
    background: rgba(255,255,255,0.08);
    color: rgba(255,255,255,0.72);
  }
  .pip-play-btn {
    border: none;
    width: 38px;
    height: 38px;
    border-radius: 999px;
    background: #ffffff;
    color: #000000;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    box-shadow: 0 4px 16px rgba(255,255,255,0.22);
    transition: transform 130ms ease;
    flex-shrink: 0;
  }
  .pip-play-btn:hover { transform: scale(1.06); }
  .pip-play-btn:active { transform: scale(0.92); }
  .pip-shell.compact .pip-play-btn {
    width: 30px;
    height: 30px;
  }
  .pip-spinner {
    width: 14px;
    height: 14px;
    border-radius: 999px;
    border: 2px solid rgba(0,0,0,0.25);
    border-top-color: #000000;
    animation: pipSpin 700ms linear infinite;
  }
  @keyframes pipSpin {
    to { transform: rotate(360deg); }
  }
`;

function DesktopPipContent({
  track,
  coverSrc,
  fallbackIcon,
  waveColor,
  isPlaying,
  isLoading,
  isLiked,
  playbackClock,
  safeDuration,
  compact,
  onToggleCompact,
  onFocusMainTab,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleLike,
  onSeek
}: {
  track: WebDynamicIslandTrack;
  coverSrc: string;
  fallbackIcon: string;
  waveColor: string;
  isPlaying: boolean;
  isLoading: boolean;
  isLiked: boolean;
  playbackClock: PlaybackClock;
  safeDuration: number;
  compact: boolean;
  onToggleCompact: () => void;
  onFocusMainTab: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleLike: () => void;
  onSeek: (seconds: number) => void;
}) {
  const isLongTitle = (track.title || "").length > 22;
  const waveBars = [0.42, 0.78, 1.0, 0.62, 0.88];

  if (compact) {
    return (
      <div
        className="pip-shell compact"
        style={{ ["--wave-color" as string]: waveColor }}
      >
        <div className="pip-sheen" />
        <button
          type="button"
          className="pip-cover-btn"
          onClick={onFocusMainTab}
          title="Buka tab Brnsic"
        >
          <img
            src={coverSrc}
            alt={track.title}
            className="pip-cover-img"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = fallbackIcon;
            }}
          />
        </button>

        <div className="pip-meta" onClick={onToggleCompact} title="Perluas Dynamic Island">
          <div className="pip-title">{track.title}</div>
          <div className="pip-artist">{track.artist}</div>
        </div>

        <button
          type="button"
          className="pip-play-btn"
          onClick={onTogglePlay}
          title={isPlaying ? "Jeda" : "Putar"}
          aria-label={isPlaying ? "Jeda lagu" : "Putar lagu"}
        >
          {isLoading ? (
            <span className="pip-spinner" />
          ) : isPlaying ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ transform: "translateX(1px)" }}>
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>

        <div className="pip-wave" aria-hidden="true">
          {waveBars.map((base, idx) => (
            <span
              key={idx}
              className={`pip-bar ${isPlaying ? "active" : "idle"}`}
              style={{
                height: isPlaying ? undefined : `${Math.max(3, Math.round(base * 7))}px`,
                animationDelay: isPlaying ? `${idx * 95}ms` : undefined,
                animationDuration: isPlaying ? `${580 + (idx % 3) * 140}ms` : undefined
              }}
            />
          ))}
        </div>

        <button
          type="button"
          className="pip-icon-btn subtle"
          onClick={onToggleCompact}
          title="Perluas kontrol"
          aria-label="Perluas kontrol Dynamic Island"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      </div>
    );
  }

  return (
    <div
      className="pip-shell"
      style={{ ["--wave-color" as string]: waveColor }}
    >
      <div className="pip-sheen" />

      {/* Row 1: Cover + Marquee Title/Artist + Live Adaptive Waveform + Compact Toggle */}
      <div className="pip-row-top">
        <button
          type="button"
          className="pip-cover-btn"
          onClick={onFocusMainTab}
          title="Kembali ke jendela Brnsic"
        >
          <img
            src={coverSrc}
            alt={track.title}
            className="pip-cover-img"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = fallbackIcon;
            }}
          />
        </button>

        <div className="pip-meta" onClick={onFocusMainTab} title="Buka Brnsic">
          <div className="pip-title-wrap">
            {isLongTitle ? (
              <div className="pip-marquee">
                <span className="pip-title">{track.title}</span>
                <span className="pip-title" aria-hidden="true">
                  {track.title}
                </span>
              </div>
            ) : (
              <div className="pip-title">{track.title}</div>
            )}
          </div>
          <div className="pip-artist">{track.artist}</div>
        </div>

        <div className="pip-right-head">
          <div className="pip-wave" aria-hidden="true">
            {waveBars.map((base, idx) => (
              <span
                key={idx}
                className={`pip-bar ${isPlaying ? "active" : "idle"}`}
                style={{
                  height: isPlaying ? undefined : `${Math.max(3, Math.round(base * 7))}px`,
                  animationDelay: isPlaying ? `${idx * 95}ms` : undefined,
                  animationDuration: isPlaying ? `${580 + (idx % 3) * 140}ms` : undefined
                }}
              />
            ))}
          </div>
          <button
            type="button"
            className="pip-icon-btn subtle"
            onClick={onToggleCompact}
            title="Mode kapsul ringkas"
            aria-label="Mode kapsul ringkas"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="18 15 12 9 6 15" />
            </svg>
          </button>
        </div>
      </div>

      {/* Row 2: Live Inline 4px iOS Timeline */}
      <PlaybackTime clock={playbackClock}>
        {(time) => {
          const clamped = Math.max(0, Math.min(safeDuration, time));
          const pct = (clamped / safeDuration) * 100;
          const remaining = Math.max(0, safeDuration - clamped);
          return (
            <div className="pip-timeline">
              <span className="pip-time">{formatClock(clamped)}</span>
              <div className="pip-seek-box">
                <div className="pip-seek-track">
                  <div className="pip-seek-fill" style={{ width: `${pct}%` }} />
                </div>
                <span className="pip-seek-thumb" style={{ left: `calc(${pct}% - 4.5px)` }} />
                <input
                  type="range"
                  min={0}
                  max={safeDuration}
                  step={0.5}
                  value={clamped}
                  aria-label="Posisi lagu"
                  onChange={(e) => onSeek(Number(e.currentTarget.value))}
                  className="pip-seek-input"
                />
              </div>
              <span className="pip-time end">-{formatClock(remaining)}</span>
            </div>
          );
        }}
      </PlaybackTime>

      {/* Row 3: 5-Button Controls */}
      <div className="pip-controls">
        <button
          type="button"
          className={`pip-icon-btn ${isLiked ? "liked" : ""}`}
          onClick={onToggleLike}
          title={isLiked ? "Disukai" : "Sukai"}
          aria-label={isLiked ? "Hapus dari disukai" : "Sukai lagu"}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill={isLiked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </svg>
        </button>

        <div className="pip-center-ctrls">
          <button
            type="button"
            className="pip-icon-btn"
            onClick={onPrev}
            title="Sebelumnya"
            aria-label="Lagu sebelumnya"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
            </svg>
          </button>

          <button
            type="button"
            className="pip-play-btn"
            onClick={onTogglePlay}
            title={isPlaying ? "Jeda" : "Putar"}
            aria-label={isPlaying ? "Jeda lagu" : "Putar lagu"}
          >
            {isLoading ? (
              <span className="pip-spinner" />
            ) : isPlaying ? (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
              </svg>
            ) : (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" style={{ transform: "translateX(1px)" }}>
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>

          <button
            type="button"
            className="pip-icon-btn"
            onClick={onNext}
            title="Berikutnya"
            aria-label="Lagu berikutnya"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
            </svg>
          </button>
        </div>

        <button
          type="button"
          className="pip-icon-btn"
          onClick={onFocusMainTab}
          title="Kembali ke tab Brnsic"
          aria-label="Kembali ke tab Brnsic"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            <polyline points="15 3 21 3 21 9" />
            <line x1="10" y1="14" x2="21" y2="3" />
          </svg>
        </button>
      </div>
    </div>
  );
}

const WebDynamicIsland = forwardRef<WebDynamicIslandHandle, WebDynamicIslandProps>(
  function WebDynamicIsland(
    {
      track,
      isPlaying,
      isLoading,
      isLiked,
      position,
      playbackClock,
      duration,
      fallbackIcon,
      hideInTab = false,
      desktopFloatAutoEnabled,
      onToggleDesktopFloatAuto,
      onDesktopFloatStateChange,
      onTogglePlay,
      onPrev,
      onNext,
      onToggleLike,
      onSeek,
      onOpenFullscreen,
      onChangePosition
    },
    ref
  ) {
    const [expanded, setExpanded] = useState(false);
    const [trackAnnouncement, setTrackAnnouncement] = useState(false);
    const [viewportWidth, setViewportWidth] = useState<number>(0);
    const [viewportHeight, setViewportHeight] = useState<number>(0);
    const [isTouchPhone, setIsTouchPhone] = useState<boolean>(false);
    const [waveColor, setWaveColor] = useState<string>(DEFAULT_WAVE_COLOR);
    const [pipState, setPipState] = useState<{ win: Window; container: HTMLElement } | null>(null);
    const [pipCompact, setPipCompact] = useState<boolean>(false);
    const [canvasPipActive, setCanvasPipActive] = useState<boolean>(false);

    const rootRef = useRef<HTMLDivElement | null>(null);
    const lastTrackKeyRef = useRef<string>("");
    const pipWinRef = useRef<Window | null>(null);
    const isOpeningPipRef = useRef<boolean>(false);
    const isProgrammaticCloseRef = useRef<boolean>(false);
    const userDismissedFloatRef = useRef<boolean>(false);

    // Canvas fallback PiP refs (for Firefox / Safari without Document PiP)
    const fallbackVideoRef = useRef<HTMLVideoElement | null>(null);
    const fallbackTimerRef = useRef<number | null>(null);
    const fallbackCoverImgRef = useRef<HTMLImageElement | null>(null);
    const latestStateRef = useRef({
      track,
      isPlaying,
      waveColor,
      duration,
      fallbackIcon
    });
    latestStateRef.current = { track, isPlaying, waveColor, duration, fallbackIcon };

    const coverSrc = track.cover || fallbackIcon;
    const isFloatingOnDesktop = Boolean(pipState) || canvasPipActive;

    // Reset session dismissal if user explicitly re-enables auto desktop float
    useEffect(() => {
      if (desktopFloatAutoEnabled) {
        userDismissedFloatRef.current = false;
      }
    }, [desktopFloatAutoEnabled]);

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
    const isDesktopViewportRef = useRef<boolean>(false);
    isDesktopViewportRef.current = isDesktopViewport;

    // Extract adaptive album-cover waveform color (matching Android v4.1.3)
    useEffect(() => {
      let cancelled = false;
      extractAdaptiveCoverColor(coverSrc).then((color) => {
        if (!cancelled) setWaveColor(color);
      });
      return () => {
        cancelled = true;
      };
    }, [coverSrc]);

    // Sync Document PiP window title with currently playing song
    useEffect(() => {
      if (pipWinRef.current && !pipWinRef.current.closed) {
        pipWinRef.current.document.title = `${isPlaying ? "▶" : "⏸"} ${track.title} — Brnsic`;
      }
    }, [track.title, isPlaying, pipState]);

    // Notify parent when Desktop Floating state changes
    useEffect(() => {
      onDesktopFloatStateChange?.(isFloatingOnDesktop);
    }, [isFloatingOnDesktop, onDesktopFloatStateChange]);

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
        if (!expanded && isDesktopViewport && !hideInTab) {
          setTrackAnnouncement(true);
          const timer = window.setTimeout(() => setTrackAnnouncement(false), 2600);
          return () => window.clearTimeout(timer);
        }
      }
    }, [track.id, track.title, expanded, isDesktopViewport, hideInTab]);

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

    const stopCanvasFallbackPip = useCallback(() => {
      if (fallbackTimerRef.current !== null) {
        window.clearInterval(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      const video = fallbackVideoRef.current;
      if (video) {
        try {
          if (document.pictureInPictureElement === video) {
            document.exitPictureInPicture().catch(() => {});
          }
          const stream = video.srcObject as MediaStream | null;
          stream?.getTracks().forEach((t) => t.stop());
          video.srcObject = null;
        } catch {}
      }
      setCanvasPipActive(false);
    }, []);

    const closeDesktopFloat = useCallback(() => {
      if (pipWinRef.current && !pipWinRef.current.closed) {
        isProgrammaticCloseRef.current = true;
        try {
          pipWinRef.current.close();
        } catch {}
        pipWinRef.current = null;
      }
      setPipState(null);
      stopCanvasFallbackPip();
    }, [stopCanvasFallbackPip]);

    // Preload cover image for Canvas fallback PiP whenever active
    useEffect(() => {
      if (!canvasPipActive) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        fallbackCoverImgRef.current = img;
      };
      img.onerror = () => {
        fallbackCoverImgRef.current = null;
      };
      img.src = coverSrc;
    }, [canvasPipActive, coverSrc]);

    const openCanvasFallbackPip = useCallback(async (): Promise<boolean> => {
      if (
        typeof document === "undefined" ||
        !document.pictureInPictureEnabled ||
        typeof HTMLCanvasElement === "undefined"
      ) {
        return false;
      }
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 500;
        canvas.height = 180;
        const ctx = canvas.getContext("2d");
        if (!ctx) return false;

        let tick = 0;
        const drawFrame = () => {
          const st = latestStateRef.current;
          const totalDur = Math.max(1, st.duration || st.track.duration || 210);
          const nowSec = Math.max(0, Math.min(totalDur, playbackClock.read()));
          const pct = nowSec / totalDur;
          tick++;

          ctx.fillStyle = "#000000";
          ctx.fillRect(0, 0, 500, 180);

          // Subtle capsule border
          ctx.strokeStyle = "rgba(255,255,255,0.14)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(10, 10, 480, 160, 32);
          ctx.stroke();

          // Album cover
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(28, 28, 76, 76, 18);
          ctx.clip();
          if (fallbackCoverImgRef.current) {
            ctx.drawImage(fallbackCoverImgRef.current, 28, 28, 76, 76);
          } else {
            ctx.fillStyle = "#181818";
            ctx.fillRect(28, 28, 76, 76);
          }
          ctx.restore();

          // Title & artist
          ctx.fillStyle = "#FFFFFF";
          ctx.font = "700 22px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
          const titleText = (st.track.title || "Brnsic").slice(0, 26);
          ctx.fillText(titleText, 120, 62);

          ctx.fillStyle = "#9E9E9E";
          ctx.font = "500 16px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
          const artistText = (st.track.artist || "").slice(0, 32);
          ctx.fillText(artistText, 120, 88);

          // 5-bar adaptive waveform
          const waveX = 414;
          const waveCenterY = 66;
          ctx.fillStyle = st.isPlaying ? st.waveColor : "rgba(255,255,255,0.3)";
          for (let i = 0; i < 5; i++) {
            const phase = st.isPlaying
              ? 0.35 + 0.65 * Math.abs(Math.sin(tick * 0.35 + i * 1.15))
              : 0.22;
            const barH = Math.max(6, phase * 30);
            ctx.beginPath();
            ctx.roundRect(waveX + i * 11, waveCenterY - barH / 2, 5, barH, 3);
            ctx.fill();
          }

          // Timeline bar
          ctx.fillStyle = "rgba(255,255,255,0.5)";
          ctx.font = "600 14px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
          ctx.fillText(formatClock(nowSec), 28, 144);
          ctx.fillText(`-${formatClock(Math.max(0, totalDur - nowSec))}`, 426, 144);

          ctx.fillStyle = "rgba(255,255,255,0.2)";
          ctx.beginPath();
          ctx.roundRect(80, 136, 332, 6, 3);
          ctx.fill();

          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.roundRect(80, 136, Math.max(6, 332 * pct), 6, 3);
          ctx.fill();
        };

        drawFrame();
        const stream = canvas.captureStream(12);
        let video = fallbackVideoRef.current;
        if (!video) {
          video = document.createElement("video");
          video.muted = true;
          video.playsInline = true;
          video.style.position = "fixed";
          video.style.width = "1px";
          video.style.height = "1px";
          video.style.opacity = "0";
          video.style.pointerEvents = "none";
          document.body.appendChild(video);
          fallbackVideoRef.current = video;
        }
        video.srcObject = stream;
        await video.play();
        await video.requestPictureInPicture();

        setCanvasPipActive(true);
        fallbackTimerRef.current = window.setInterval(drawFrame, 120);
        video.addEventListener(
          "leavepictureinpicture",
          () => {
            userDismissedFloatRef.current = true;
            stopCanvasFallbackPip();
          },
          { once: true }
        );
        return true;
      } catch {
        stopCanvasFallbackPip();
        return false;
      }
    }, [playbackClock, stopCanvasFallbackPip]);

    const openDesktopFloat = useCallback(
      async (opts?: { auto?: boolean; bypassUserActivation?: boolean }): Promise<boolean> => {
        if (typeof window === "undefined") return false;
        const isAuto = Boolean(opts?.auto);
        const bypassActivation = Boolean(opts?.bypassUserActivation);

        // Enforce Desktop-only viewport (never float PiP on mobile phones)
        const desktopNow =
          isDesktopViewportRef.current ||
          (window.innerWidth >= 1024 && window.innerHeight >= 520);
        if (!desktopNow) return false;

        if (isAuto) {
          if (!desktopFloatAutoEnabled) return false;
          if (userDismissedFloatRef.current) return false;
          if (
            !bypassActivation &&
            "userActivation" in navigator &&
            !(navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation
              ?.isActive
          ) {
            return false;
          }
        } else {
          // Manual click always resets session dismissal
          userDismissedFloatRef.current = false;
        }

        const win = window as WindowWithDocumentPiP;
        const dpip = win.documentPictureInPicture;

        // Already open? Focus on manual click or simply succeed on auto
        if (dpip?.window && !dpip.window.closed) {
          if (!isAuto) {
            try {
              dpip.window.focus();
            } catch {}
          }
          return true;
        }
        if (pipWinRef.current && !pipWinRef.current.closed) {
          if (!isAuto) {
            try {
              pipWinRef.current.focus();
            } catch {}
          }
          return true;
        }
        if (canvasPipActive) return true;
        if (isOpeningPipRef.current) return false;

        // Engine 1: Document Picture-in-Picture (Chrome / Edge / Opera / Brave Desktop)
        if (dpip && typeof dpip.requestWindow === "function") {
          isOpeningPipRef.current = true;
          try {
            const pipWin = await dpip.requestWindow({
              width: 376,
              height: 158,
              disallowReturnToOpener: false,
              preferInitialWindowPlacement: true
            });

            pipWin.document.title = `${isPlaying ? "▶" : "⏸"} ${track.title} — Brnsic`;
            pipWin.document.documentElement.style.background = "#000000";

            const styleEl = pipWin.document.createElement("style");
            styleEl.textContent = PIP_STYLES;
            pipWin.document.head.appendChild(styleEl);

            const container = pipWin.document.createElement("div");
            container.id = "brnsic-pip-root";
            pipWin.document.body.appendChild(container);

            pipWinRef.current = pipWin;
            setPipCompact(pipWin.innerHeight <= 108);
            setPipState({ win: pipWin, container });
            setExpanded(false);

            const onResize = () => {
              if (!pipWin.closed) {
                setPipCompact(pipWin.innerHeight <= 108);
              }
            };
            pipWin.addEventListener("resize", onResize);

            pipWin.addEventListener("pagehide", () => {
              pipWin.removeEventListener("resize", onResize);
              if (!isProgrammaticCloseRef.current) {
                userDismissedFloatRef.current = true;
              }
              isProgrammaticCloseRef.current = false;
              pipWinRef.current = null;
              setPipState(null);
            });

            return true;
          } catch {
            return false;
          } finally {
            isOpeningPipRef.current = false;
          }
        }

        // Engine 2: Canvas Video Picture-in-Picture Fallback (Firefox / Safari - manual click only)
        if (!isAuto) {
          return openCanvasFallbackPip();
        }
        return false;
      },
      [
        desktopFloatAutoEnabled,
        canvasPipActive,
        isPlaying,
        track.title,
        openCanvasFallbackPip
      ]
    );

    // Register Chrome/Edge Automatic Picture-in-Picture on tab switch whenever music is playing!
    useEffect(() => {
      if (typeof window === "undefined" || !("mediaSession" in navigator)) return;
      const win = window as WindowWithDocumentPiP;
      if (!win.documentPictureInPicture) return;

      if (!isDesktopViewport || !desktopFloatAutoEnabled || !isPlaying) {
        try {
          (
            navigator.mediaSession as MediaSession & {
              setActionHandler: (action: string, handler: (() => void) | null) => void;
            }
          ).setActionHandler("enterpictureinpicture", null);
        } catch {}
        return;
      }

      try {
        (
          navigator.mediaSession as MediaSession & {
            setActionHandler: (action: string, handler: (() => void) | null) => void;
          }
        ).setActionHandler("enterpictureinpicture", () => {
          void openDesktopFloat({ auto: true, bypassUserActivation: true });
        });
      } catch {}

      return () => {
        try {
          (
            navigator.mediaSession as MediaSession & {
              setActionHandler: (action: string, handler: (() => void) | null) => void;
            }
          ).setActionHandler("enterpictureinpicture", null);
        } catch {}
      };
    }, [isDesktopViewport, desktopFloatAutoEnabled, isPlaying, openDesktopFloat]);

    // Cleanup floating Desktop window when page unloads or component unmounts
    useEffect(() => {
      const handleBeforeUnload = () => {
        if (pipWinRef.current && !pipWinRef.current.closed) {
          try {
            pipWinRef.current.close();
          } catch {}
        }
      };
      window.addEventListener("beforeunload", handleBeforeUnload);
      return () => {
        window.removeEventListener("beforeunload", handleBeforeUnload);
        closeDesktopFloat();
        if (fallbackVideoRef.current && fallbackVideoRef.current.parentNode) {
          fallbackVideoRef.current.parentNode.removeChild(fallbackVideoRef.current);
          fallbackVideoRef.current = null;
        }
      };
    }, [closeDesktopFloat]);

    useImperativeHandle(
      ref,
      () => ({
        openDesktopFloat,
        closeDesktopFloat,
        isDesktopFloatOpen: () =>
          Boolean(pipWinRef.current && !pipWinRef.current.closed) || canvasPipActive
      }),
      [openDesktopFloat, closeDesktopFloat, canvasPipActive]
    );

    const handleTogglePipCompact = () => {
      const nextCompact = !pipCompact;
      setPipCompact(nextCompact);
      const pipWin = pipWinRef.current;
      if (pipWin && !pipWin.closed) {
        try {
          if (nextCompact) {
            pipWin.resizeTo(336, 82);
          } else {
            pipWin.resizeTo(376, 166);
          }
        } catch {}
      }
    };

    const handleFocusMainTab = () => {
      try {
        window.focus();
      } catch {}
    };

    const safeDuration = Math.max(1, duration || track.duration || 210);
    const isLongTitle = (track.title || "").length > 22;

    const pipPortal =
      pipState && !pipState.win.closed
        ? createPortal(
            <DesktopPipContent
              track={track}
              coverSrc={coverSrc}
              fallbackIcon={fallbackIcon}
              waveColor={waveColor}
              isPlaying={isPlaying}
              isLoading={isLoading}
              isLiked={isLiked}
              playbackClock={playbackClock}
              safeDuration={safeDuration}
              compact={pipCompact}
              onToggleCompact={handleTogglePipCompact}
              onFocusMainTab={handleFocusMainTab}
              onTogglePlay={onTogglePlay}
              onPrev={onPrev}
              onNext={onNext}
              onToggleLike={onToggleLike}
              onSeek={onSeek}
            />,
            pipState.container
          )
        : null;

    if (!isDesktopViewport || hideInTab) {
      return pipPortal;
    }

    const isCompactLaptop = viewportWidth < 1220;
    const isStandardLaptop = viewportWidth >= 1220 && viewportWidth < 1520;
    const isShortScreen = viewportHeight < 740;

    // Smart notch docking for Desktop & Laptop screens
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
      ? 210
      : isStandardLaptop
      ? 232
      : 262;

    const expandedWidth = Math.min(392, Math.max(328, Math.round(viewportWidth * 0.27)));
    const showTitleInPill = trackAnnouncement || viewportWidth >= 1220;

    return (
      <>
        {pipPortal}
        <div
          ref={rootRef}
          style={anchorStyle}
          className="hidden lg:block fixed z-[45] pointer-events-auto select-none"
          aria-label="Brnsic Dynamic Island"
        >
          <div
            className={`relative bg-black text-white border overflow-hidden brnsic-island-shell ${
              expanded
                ? "border-white/[0.13] shadow-[0_24px_64px_rgba(0,0,0,0.92),0_0_0_1px_rgba(255,255,255,0.06)_inset]"
                : "border-white/[0.10] shadow-[0_10px_32px_rgba(0,0,0,0.85),0_0_0_0.5px_rgba(255,255,255,0.05)_inset] hover:border-white/20"
            }`}
            style={{
              width: `${expanded ? expandedWidth : collapsedWidth}px`,
              borderRadius: expanded ? (isShortScreen ? "28px" : "32px") : "9999px"
            }}
          >
            {/* Subtle top hairline specular sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent"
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
                className="group flex items-center justify-between gap-2 cursor-pointer transition-colors h-[38px] px-2.5"
              >
                {/* Cover Art with Live Indicator */}
                <div className="relative flex-shrink-0">
                  <img
                    src={coverSrc}
                    alt={track.title}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = fallbackIcon;
                    }}
                    className={`w-6 h-6 rounded-[8px] object-cover ring-1 ${
                      isPlaying ? "ring-white/25" : "ring-white/10"
                    }`}
                  />
                  {isLoading ? (
                    <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                  ) : isFloatingOnDesktop ? (
                    <span
                      title="Sedang melayang di Desktop"
                      className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#1ed760] ring-2 ring-black"
                    />
                  ) : null}
                </div>

                {/* Adaptive Track Info Peek */}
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

                {/* Quick Desktop Float Pin Button on Hover */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isFloatingOnDesktop) {
                      closeDesktopFloat();
                    } else {
                      void openDesktopFloat({ auto: false });
                    }
                  }}
                  aria-label={
                    isFloatingOnDesktop
                      ? "Tutup Dynamic Island dari Desktop"
                      : "Munculkan Dynamic Island di Desktop"
                  }
                  title={
                    isFloatingOnDesktop
                      ? "Aktif di Desktop (Klik untuk tutup)"
                      : "Munculkan melayang di Desktop"
                  }
                  className={`${
                    isFloatingOnDesktop
                      ? "opacity-100 text-[#1ed760] bg-[#1ed760]/15 hover:bg-[#1ed760]/25"
                      : "opacity-0 group-hover:opacity-100 focus:opacity-100 text-white/80 hover:text-white bg-white/10 hover:bg-white/20"
                  } w-6 h-6 rounded-full flex items-center justify-center transition-all flex-shrink-0 cursor-pointer`}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="3" width="20" height="14" rx="3" />
                    <rect x="11" y="9" width="9" height="6" rx="1.5" fill="currentColor" stroke="none" />
                  </svg>
                </button>

                {/* Quick Play/Pause Mini Button on Desktop Hover */}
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

                {/* Live Adaptive Equalizer Waveform */}
                <IslandWaveform active={isPlaying} loading={isLoading} color={waveColor} />
              </div>
            ) : (
              /* ================= EXPANDED LUXURY AMOLED CARD ================= */
              <div className={isShortScreen ? "p-3.5" : "p-4"}>
                {/* Top Row: Album Art + Track Meta + Adaptive Waveform + Close */}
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

                {/* Laptop Quick Position Bar + Desktop Always-on-Top Button */}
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

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (isFloatingOnDesktop) {
                          closeDesktopFloat();
                        } else {
                          if (!desktopFloatAutoEnabled) {
                            onToggleDesktopFloatAuto(true);
                          }
                          void openDesktopFloat({ auto: false });
                        }
                      }}
                      title={
                        isFloatingOnDesktop
                          ? "Tutup jendela melayang di Desktop"
                          : "Munculkan melayang di atas semua aplikasi Desktop"
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold transition cursor-pointer ${
                        isFloatingOnDesktop
                          ? "bg-[#1ed760] text-black hover:bg-[#1fdf64]"
                          : "bg-white/10 text-white hover:bg-white/20"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isFloatingOnDesktop ? "bg-black animate-pulse" : "bg-[#1ed760]"
                        }`}
                      />
                      {isFloatingOnDesktop ? "Aktif di Desktop" : "Muncul di Desktop"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </>
    );
  }
);

export default WebDynamicIsland;
