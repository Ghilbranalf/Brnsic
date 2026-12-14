import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { dbUpdatePlaylistCover } from "@/lib/db";
import { readUploadedPhoto } from "@/lib/photo-upload";

export const runtime = "nodejs";

export async function PUT(request: Request) {
  const user = await getAuthUser(request);
  if (!user || request.headers.get("x-brnsic-user") !== user.id) {
    return NextResponse.json({ error: "Masuk kembali untuk mengganti sampul playlist." }, { status: 401 });
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id || !user.playlists?.some((playlist) => playlist.id === id)) {
    return NextResponse.json({ error: "Playlist tidak ditemukan di koleksi kamu." }, { status: 404 });
  }

  const cover = await readUploadedPhoto(request);
  if (typeof cover !== "string") return cover;

  try {
    if (await dbUpdatePlaylistCover(user.id, id, cover)) {
      return NextResponse.json({ userId: user.id, id, cover });
    }
  } catch (error) {
    console.error("Playlist cover update failed", error);
  }
  return NextResponse.json({ error: "Sampul playlist gagal disimpan. Coba lagi." }, { status: 500 });
}
