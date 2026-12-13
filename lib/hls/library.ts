import packedTracks from "./catalog.json";

type Segment = { duration: number; range: string };
type AudioTrack = {
  id: string;
  title: string;
  artist: string;
  album: string;
  source: string;
  url: string;
  duration: number;
  initRange: string;
  segments: Segment[];
  youtubeBeat?: { id: string; offsetSeconds: number };
};

export const audioTracks: readonly AudioTrack[] = packedTracks;
const catalog = new Map(audioTracks.map((track) => [track.id, track]));

export function getPackagedAudio(id: string) {
  return catalog.get(id);
}

export function getYoutubeBeatTrack(videoId: string) {
  return audioTracks.find((track) => track.youtubeBeat?.id === videoId);
}

function getYoutubeBeatLink(query: string) {
  if (!/^https?:\/\//i.test(query)) return;
  try {
    const url = new URL(query);
    const id = url.hostname === "youtu.be" ? url.pathname.slice(1) :
      ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(url.hostname) && url.pathname === "/watch"
        ? url.searchParams.get("v") : null;
    return id ? getYoutubeBeatTrack(id) : undefined;
  } catch {
    return undefined;
  }
}

function packagedSearchResult(track: AudioTrack) {
  return {
    type: "song" as const,
    trackId: track.id,
    trackName: track.title,
    artistName: track.artist,
    album: track.album,
    artworkUrl100: "/app-icon.png",
    duration: Math.round(track.duration),
    source: "brnsic-audio",
  };
}

export function searchPackagedAudio(query: string) {
  const youtubeTrack = getYoutubeBeatLink(query.trim());
  if (youtubeTrack?.youtubeBeat) {
    const youtubeId = youtubeTrack.youtubeBeat.id;
    return [{ ...packagedSearchResult(youtubeTrack), trackId: `youtube-beat-${youtubeId}`, youtubeId, source: "youtube-beat" }];
  }

  const key = query.toLowerCase().replace(/\s+/g, " ").trim();
  return audioTracks.filter((track) =>
    key === track.artist.toLowerCase() || key === track.title.toLowerCase()
  ).map(packagedSearchResult);
}
