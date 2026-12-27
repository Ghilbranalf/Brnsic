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
  } catch (e) {}

  return NextResponse.json({
    version: "4.1.0",
    versionCode: 28,
    minVersionCode: 28,
    releaseDate: "2026-12-27",
    title: "Pembaruan Wajib Brnsic v4.1.0",
    notes: "Pembaruan v4.1.0: Pencarian super cerdas ala YouTube Music & Spotify (autocomplete real-time, koreksi ejaan neural, riwayat pencarian, cocok lirik & pencarian suara), pengaturan Kualitas Audio (Otomatis/Hemat/Normal/Tinggi), Web Dynamic Island khusus Desktop, dan Pill Dynamic Island Android simetris adaptif sesuai rasio & ukuran inci HP.",
    apkUrl: "/Brnsic.apk",
    apkSize,
    forceUpdate: true,
    buildId: "20261227-search-quality-island-v410"
  });
}
