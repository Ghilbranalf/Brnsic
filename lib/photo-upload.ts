import { NextResponse } from "next/server";
import sharp from "sharp";
import { PHOTO_DATA_PREFIX, PHOTO_SIZE } from "./profile-photo";

const MAX_UPLOAD_BYTES = 192 * 1024;

export async function readUploadedPhoto(request: Request): Promise<string | NextResponse> {
  if (request.headers.get("content-type") !== "image/jpeg") {
    return NextResponse.json({ error: "Format foto tidak didukung." }, { status: 415 });
  }
  if (Number(request.headers.get("content-length")) > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "Ukuran foto terlalu besar." }, { status: 413 });
  }

  try {
    const photo = Buffer.from(await request.arrayBuffer());
    if (photo.length > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "Ukuran foto terlalu besar." }, { status: 413 });
    }
    if (photo[0] !== 0xff || photo[1] !== 0xd8 || photo[2] !== 0xff) {
      return NextResponse.json({ error: "Foto tidak bisa dibuka." }, { status: 422 });
    }

    const jpeg = await sharp(photo, { limitInputPixels: 1024 * 1024 })
      .resize(PHOTO_SIZE, PHOTO_SIZE)
      .jpeg({ quality: 85 })
      .toBuffer();
    return PHOTO_DATA_PREFIX + jpeg.toString("base64");
  } catch {
    return NextResponse.json({ error: "Foto tidak bisa dibuka." }, { status: 422 });
  }
}
