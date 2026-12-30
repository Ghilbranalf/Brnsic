import { NextResponse } from "next/server";
import { getAuthUser, toSafeUser } from "@/lib/auth";
import { dbLogUserActivity } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await getAuthUser(req);
    if (!user) {
      return NextResponse.json({ mostPlayed: [] }, { status: 200 });
    }

    const mostPlayed: Array<{
      id: string;
      title: string;
      artist: string;
      album: string;
      duration: number;
      cover: string;
      playCount: number;
      plays: string;
      lastPlayedAt: number;
    }> = [];

    try {
      const { prisma } = await import("@/lib/prisma");
      const dbPlays = await prisma.userActivity.groupBy({
        by: ["title", "artist"],
        where: { userId: user.id, action: "play" },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 40
      });

      if (dbPlays && dbPlays.length > 0) {
        const enriched = await Promise.all(
          dbPlays.map(async (row, idx) => {
            const latest = await prisma.userActivity.findFirst({
              where: { userId: user.id, title: row.title, artist: row.artist },
              orderBy: { createdAt: "desc" }
            });
            let cover = "";
            let album = "Diputar dari Brnsic";
            if (latest?.genre) {
              try {
                if (latest.genre.startsWith("{")) {
                  const parsed = JSON.parse(latest.genre);
                  if (parsed.cover) cover = parsed.cover;
                  if (parsed.album) album = parsed.album;
                } else if (latest.genre.startsWith("http")) {
                  cover = latest.genre;
                }
              } catch {}
            }
            const count = row._count.id;
            return {
              id: latest?.songId || `user-play-${idx}-${encodeURIComponent(row.title)}`,
              title: row.title,
              artist: row.artist,
              album,
              duration: latest?.duration || 210,
              cover,
              playCount: count,
              plays: `${count}x diputar`,
              lastPlayedAt: latest?.createdAt ? new Date(latest.createdAt).getTime() : Date.now()
            };
          })
        );
        mostPlayed.push(...enriched);
      }
    } catch {
      // Fallback silently when Prisma/DB is unavailable; client localStorage tracks still work
    }

    return NextResponse.json({ mostPlayed });
  } catch (err: unknown) {
    console.error("Activity GET error:", err);
    return NextResponse.json({ mostPlayed: [] }, { status: 200 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthUser(req);
    if (!user) {
      return NextResponse.json({ error: "Sesi tidak valid, silakan masuk ke akun Anda" }, { status: 401 });
    }

    const body = await req.json();
    const { songId, title, artist, genre, album, action, duration, listenSeconds, cover } = body || {};

    if (!title || !artist || !action) {
      return NextResponse.json({ error: "Data interaksi tidak lengkap" }, { status: 400 });
    }

    // Package genre, album, and cover into metadata string so cover & album are preserved in UserActivity
    const metaGenre =
      cover || album
        ? JSON.stringify({ genre: genre || "Pop", cover: cover || "", album: album || "" })
        : genre || null;

    const updatedUser = await dbLogUserActivity(user.id, {
      songId: songId || title,
      title: title.trim(),
      artist: artist.trim(),
      genre: metaGenre,
      action,
      duration: duration || null,
      listenSeconds: listenSeconds || null
    });

    if (!updatedUser) {
      return NextResponse.json({ error: "Gagal mencatat interaksi" }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      taste: updatedUser.taste,
      user: toSafeUser(updatedUser)
    });
  } catch (err: unknown) {
    console.error("Activity log error:", err);
    return NextResponse.json({ error: "Gagal memproses interaksi" }, { status: 500 });
  }
}
