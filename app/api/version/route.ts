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
    version: "4.0.9",
    versionCode: 27,
    minVersionCode: 27,
    releaseDate: "2026-12-26",
    title: "Pembaruan Wajib Brnsic v4.0.9",
    notes: "Pembaruan wajib v4.0.9: Audio lebih lancar tanpa patah-patah/mati di latar belakang (perbaikan AudioFocus & pause loop), Dynamic Island baru lebih halus + hadir di Web Laptop, mode Sembunyikan Video, dan auto-login Web ke APK tanpa login ulang.",
    apkUrl: "/Brnsic.apk",
    apkSize,
    forceUpdate: true,
    buildId: "20261226-audio-island-v409"
  });
}
