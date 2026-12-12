import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const isDevelopment = process.env.NODE_ENV === "development";

const buildCommit =
  process.env.COMMIT_REF || process.env.VERCEL_GIT_COMMIT_SHA || "";
const release = /^[a-f0-9]{40}$/i.test(buildCommit)
  ? buildCommit.toLowerCase()
  : "";

const nextConfig: NextConfig = {
  env: {
    CAPCAR_BUILD_RELEASE: release,
  },
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  images: {
    qualities: [65, 72, 75],
  },
  turbopack: {
    root: process.cwd(),
  },
  async rewrites() {
    return [{ source: "/__capcar-next-home", destination: "/" }];
  },
  async redirects() {
    const slugs = [
      "bmw-wochenendprojekt-planen",
      "bmw-wartung-ohne-garage",
      "bmw-diy-wartung-dokumentieren",
      "ruesselsheim-rheingau-tagesausflug",
    ];
    return slugs.flatMap((slug) => [
      {
        source: `/downloads/journal/${slug}.txt`,
        destination: `/de/journal/${slug}#checklist`,
        permanent: true,
      },
      ...["en", "de", "el", "sq", "ja"].map((locale) => ({
        source: `/downloads/journal/${locale}/${slug}.txt`,
        destination: `/${locale}/journal/${slug}#checklist`,
        permanent: true,
      })),
    ]);
  },
  async headers() {
    const contentSecurityPolicy = [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""} https://static.sketchfab.com`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://i.ebayimg.com https://www.google.com/s2/favicons https://*.gstatic.com/faviconV2 https://i.ytimg.com https://images.contentstack.io https://images.unsplash.com https://*.sketchfab.com https://*.supabase.co https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://tiles.openfreemap.org",
      "font-src 'self' data:",
      "connect-src 'self' blob: https://*.supabase.co https://*.sketchfab.com https://tiles.openfreemap.org https://us.i.posthog.com",
      "frame-src 'self' https://sketchfab.com https://*.sketchfab.com https://www.youtube-nocookie.com",
      "media-src 'self' blob: https://*.sketchfab.com",
      "worker-src 'self' blob:",
      "child-src blob:",
      "manifest-src 'self'",
      ...(isDevelopment ? [] : ["upgrade-insecure-requests"]),
    ].join("; ");

    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(self)",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
