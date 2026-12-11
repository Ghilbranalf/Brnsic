import { getPackagedAudio } from "./library";

export const MAX_HLS_TRACKS = 20;
type QueueTrack = { id: string };
type RepeatMode = "off" | "one" | "all";

export function planAudioQueue<T extends QueueTrack>(track: T, queue: readonly T[], index: number, mode: RepeatMode, useHls: boolean) {
  const ordered = queue[index]?.id === track.id
    ? [...queue.slice(index), ...(mode === "all" ? queue.slice(0, index) : [])]
    : [track];
  const limit = useHls && mode !== "one" ? MAX_HLS_TRACKS : 1;
  let offset = 0;
  const entries: Array<{ track: T; start: number; duration: number }> = [];
  for (const item of ordered.slice(0, limit)) {
    const audio = getPackagedAudio(item.id);
    if (!audio) break;
    entries.push({ track: item, start: offset, duration: audio.duration });
    offset += audio.duration;
  }
  return {
    entries,
    loop: mode === "one" || (mode === "all" && entries.length === ordered.length),
  };
}

export function locateAudioTrack<T extends { start: number; duration: number }>(entries: readonly T[], seconds: number) {
  let index = 0;
  while (index + 1 < entries.length && seconds >= entries[index + 1].start) index++;
  const entry = entries[index];
  return { index, position: Math.max(0, Math.min(seconds - entry.start, entry.duration)) };
}

export function hlsQueueUrl(ids: readonly string[]) {
  return "/api/audio/queue.m3u8?" + new URLSearchParams({ tracks: ids.join(",") });
}
