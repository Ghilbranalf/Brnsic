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
    version: "4.1.2",
    versionCode: 30,
    minVersionCode: 30,
    releaseDate: "2026-12-29",
    title: "Pembaruan Brnsic v4.1.2",
    notes: "Pembaruan v4.1.2: Tampilan Dynamic Island saat dipencet diperbarui total — bebas tertindih kamera punch-hole, timeline ramping inline ala iOS (4dp), header judul lega, 5 tombol kontrol vektor simetris dengan animasi tekan, dan morph keluar dari kapsul atas lebih halus.",
    apkUrl: "/Brnsic.apk",
    apkSize,
    forceUpdate: true,
    buildId: "20261229-expanded-island-v412"
  });
}
