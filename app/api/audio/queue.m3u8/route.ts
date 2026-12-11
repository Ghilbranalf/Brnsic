import { getPackagedAudio } from "@/lib/hls/library";
import { MAX_HLS_TRACKS } from "@/lib/hls/queue";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const ids = new URL(request.url).searchParams.get("tracks")?.split(",") ?? [];
  if (ids.length === 0 || ids.length > MAX_HLS_TRACKS || ids.some((id) => !/^[a-z0-9-]{1,64}$/.test(id))) {
    return new Response("Invalid HLS queue", { status: 400 });
  }

  const tracks = ids.map(getPackagedAudio);
  if (tracks.some((track) => !track)) return new Response("Audio not available", { status: 404 });
  const available = tracks.filter((track) => track !== undefined);
  const target = Math.ceil(Math.max(...available.flatMap((track) => track.segments.map((segment) => segment.duration))));
  const playlist = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    "#EXT-X-PLAYLIST-TYPE:VOD",
    "#EXT-X-MEDIA-SEQUENCE:0",
    "#EXT-X-TARGETDURATION:" + target,
    "#EXT-X-INDEPENDENT-SEGMENTS",
  ];
  available.forEach((track, index) => {
    if (index) playlist.push("#EXT-X-DISCONTINUITY");
    playlist.push('#EXT-X-MAP:URI="' + track.url + '",BYTERANGE="' + track.initRange + '"');
    for (const segment of track.segments) {
      playlist.push("#EXTINF:" + segment.duration.toFixed(6) + ",", "#EXT-X-BYTERANGE:" + segment.range, track.url);
    }
  });
  playlist.push("#EXT-X-ENDLIST", "");

  return new Response(playlist.join("\n"), {
    headers: {
      "Content-Type": "application/vnd.apple.mpegurl",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
