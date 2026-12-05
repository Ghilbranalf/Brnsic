import { NextResponse } from "next/server";

async function fetchDeezerAlbum(deezerId: string, fallbackName = "", fallbackArtist = "") {
  try {
    const res = await fetch(`https://api.deezer.com/album/${encodeURIComponent(deezerId)}`, {
      next: { revalidate: 86400 }
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || data.error || !data.tracks?.data) return null;

    const cover = data.cover_xl || data.cover_big || data.cover_medium || data.cover || "";
    const artist = data.artist?.name || fallbackArtist || "Artist";
    const title = data.title || fallbackName || "Album";

    const tracks = (data.tracks.data || []).map((t: any, idx: number) => ({
      id: `deezer-${t.id}`,
      trackNumber: t.track_position || idx + 1,
      title: t.title || t.title_short,
      artist: t.artist?.name || artist,
      album: title,
      duration: t.duration || 210,
      cover,
      collectionId: `dz-${data.id}`,
      previewUrl: t.preview,
      youtubeQuery: `${t.artist?.name || artist} - ${t.title || t.title_short}`
    }));

    return {
      album: {
        id: `dz-${data.id}`,
        title,
        artist,
        cover,
        trackCount: tracks.length,
        releaseDate: (data.release_date || "").slice(0, 4) || "2024",
        genre: data.genres?.data?.[0]?.name || "Pop",
        copyright: data.label || ""
      },
      tracks
    };
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const collectionId = (searchParams.get("collectionId") || "").trim();
  const albumName = (searchParams.get("album") || "").trim();
  const artistName = (searchParams.get("artist") || "").trim();

  try {
    // 1. Direct Deezer album support (collectionId = "dz-12345")
    if (collectionId.startsWith("dz-")) {
      const dzId = collectionId.slice(3);
      const dzAlbum = await fetchDeezerAlbum(dzId, albumName, artistName);
      if (dzAlbum && dzAlbum.tracks.length > 0) {
        return NextResponse.json(dzAlbum);
      }
    }

    let targetCollectionId = collectionId && !collectionId.startsWith("dz-") && Number(collectionId) > 0 ? collectionId : "";

    // 2. If no direct iTunes collectionId, search iTunes first
    if (!targetCollectionId && albumName) {
      const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
        `${artistName} ${albumName}`.trim()
      )}&country=id&entity=album&limit=3`;
      const searchRes = await fetch(searchUrl, { next: { revalidate: 86400 } });
      if (searchRes.ok) {
        const searchData = await searchRes.json();
        if (searchData.results && searchData.results.length > 0) {
          targetCollectionId = String(searchData.results[0].collectionId);
        }
      }
    }

    // 3. Fallback to Deezer album search if iTunes ID didn't find the album
    if (!targetCollectionId && albumName) {
      const dzSearchRes = await fetch(
        `https://api.deezer.com/search/album?q=${encodeURIComponent(`${artistName} ${albumName}`.trim())}&limit=3`,
        { next: { revalidate: 86400 } }
      );
      if (dzSearchRes.ok) {
        const dzData = await dzSearchRes.json();
        const firstId = dzData?.data?.[0]?.id;
        if (firstId) {
          const dzAlbum = await fetchDeezerAlbum(String(firstId), albumName, artistName);
          if (dzAlbum && dzAlbum.tracks.length > 0) {
            return NextResponse.json(dzAlbum);
          }
        }
      }
    }

    if (!targetCollectionId) {
      return NextResponse.json({ error: "Album not found", tracks: [] }, { status: 404 });
    }

    // Lookup full album tracks in official sequence (no destructive lyrics filtering!)
    const lookupUrl = `https://itunes.apple.com/lookup?id=${targetCollectionId}&country=id&entity=song`;
    const lookupRes = await fetch(lookupUrl, { next: { revalidate: 86400 } });
    if (!lookupRes.ok) {
      return NextResponse.json({ error: "Failed to load album tracks", tracks: [] }, { status: 500 });
    }

    const data = await lookupRes.json();
    const albumMeta = data.results?.find((r: any) => r.wrapperType === "collection") || {};
    const songEntries = (data.results || []).filter((r: any) => r.wrapperType === "track");

    const tracks = songEntries.map((t: any) => ({
      id: `itunes-${t.trackId}`,
      trackNumber: t.trackNumber || 1,
      title: t.trackName,
      artist: t.artistName,
      album: t.collectionName,
      duration: Math.round((t.trackTimeMillis || 210000) / 1000),
      cover: (t.artworkUrl100 || albumMeta.artworkUrl100 || "").replace("100x100bb", "600x600bb"),
      collectionId: t.collectionId,
      previewUrl: t.previewUrl,
      youtubeQuery: `${t.artistName} - ${t.trackName}`
    }));

    return NextResponse.json({
      album: {
        id: targetCollectionId,
        title: albumMeta.collectionName || albumName,
        artist: albumMeta.artistName || artistName,
        cover: (albumMeta.artworkUrl100 || "").replace("100x100bb", "600x600bb"),
        trackCount: tracks.length,
        releaseDate: albumMeta.releaseDate?.slice(0, 4) || "2024",
        genre: albumMeta.primaryGenreName || "Pop",
        copyright: albumMeta.copyright || ""
      },
      tracks
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message, tracks: [] }, { status: 500 });
  }
}
