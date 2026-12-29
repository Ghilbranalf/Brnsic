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
    version: "4.1.1",
    versionCode: 29,
    minVersionCode: 29,
    releaseDate: "2026-12-29",
    title: "Pembaruan Brnsic v4.1.1",
    notes: "Perbaikan hasil audit v4.1.1: Pencarian lirik & autocomplete lebih presisi (lagu resmi selalu di atas cover/reupload), kualitas audio Otomatis lebih hemat kuota & anti-buffering saat video disembunyikan, dan deteksi lubang kamera Display.getCutout() di semua ROM Android (MIUI/HyperOS/OneUI/ColorOS) agar Dynamic Island makin presisi.",
    apkUrl: "/Brnsic.apk",
    apkSize,
    forceUpdate: true,
    buildId: "20261229-audit-polish-v411"
  });
}
