import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const RELEASE_BASE = "https://github.com/Ghilbranalf/Brnsic/releases/download/latest-desktop";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const type = url.searchParams.get("type");
  const filename =
    type === "portable"
      ? "Brnsic-Desktop-Portable.exe"
      : "Brnsic-Desktop-Setup.exe";

  return NextResponse.redirect(`${RELEASE_BASE}/${filename}`, 302);
}
