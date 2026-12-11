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
};

export const audioTracks: readonly AudioTrack[] = packedTracks;
const catalog = new Map(audioTracks.map((track) => [track.id, track]));

export function getPackagedAudio(id: string) {
  return catalog.get(id);
}

export function searchPackagedAudio(query: string) {
  const key = query.toLowerCase().replace(/\s+/g, " ").trim();
  return audioTracks.filter((track) =>
    key === track.artist.toLowerCase() || key === track.title.toLowerCase()
  ).map((track) => ({
    type: "song" as const,
    trackId: track.id,
    trackName: track.title,
    artistName: track.artist,
    album: track.album,
    artworkUrl100: "/app-icon.png",
    duration: Math.round(track.duration),
    source: "brnsic-audio",
  }));
}
