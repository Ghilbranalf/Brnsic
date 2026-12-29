import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export const dynamic = "force-dynamic";

export async function GET() {
  let apkSize = "9.1 MB";
  try {
    const apkPath = path.join(process.cwd(), "public", "Brnsic.apk");
    if (fs.existsSync(apkPath)) {
      const stats = fs.statSync(apkPath);
      apkSize = `${(stats.size / 1000000).toFixed(1)} MB`;
    }
  } catch {}

  return NextResponse.json({
    version: "4.1.3",
    versionCode: 31,
    minVersionCode: 31,
    releaseDate: "2026-12-29",
    title: "Pembaruan Brnsic v4.1.3",
    notes: "Pembaruan v4.1.3: Dynamic Island makin mirip iPhone asli — warna waveform kini otomatis mengikuti warna dominan cover album (putih elegan untuk cover monokrom), kapsul hitam pekat matte dengan padding konsentris simetris 1:1 dan border hairline halus, serta animasi morph napas lembut setiap ganti lagu.",
    apkUrl: "/Brnsic.apk",
    apkSize,
    forceUpdate: true,
    buildId: "20261229-iphone-island-v413"
  });
}
