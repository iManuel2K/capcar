import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json(
    {
      service: "capcar-web",
      status: "ok",
      version: "0.1.0",
      release: process.env.CAPCAR_BUILD_RELEASE || null,
      checkedAt: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
