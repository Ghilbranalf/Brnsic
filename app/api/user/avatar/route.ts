import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { dbUpdateUser } from "@/lib/db";
import { readUploadedPhoto } from "@/lib/photo-upload";

export const runtime = "nodejs";

export async function PUT(request: Request) {
  const user = await getAuthUser(request);
  if (!user || request.headers.get("x-brnsic-user") !== user.id) {
    return NextResponse.json({ error: "Masuk kembali untuk mengganti foto profil." }, { status: 401 });
  }

  const avatar = await readUploadedPhoto(request);
  if (typeof avatar !== "string") return avatar;

  try {
    const updated = await dbUpdateUser(user.id, { avatar }, { requireCloudWrite: true });
    if (updated?.avatar === avatar) return NextResponse.json({ userId: user.id, avatar });
  } catch (error) {
    console.error("Avatar update failed", error);
  }
  return NextResponse.json({ error: "Foto profil gagal disimpan. Coba lagi." }, { status: 500 });
}
