import Link from "next/link";
import Image from "next/image";
import {
  PackageSearch,
  Bookmark,
  LibraryBig,
  Store,
  Download,
  ScanLine,
} from "lucide-react";
import {
  researchRowSchema,
  type ResearchRow,
} from "@/features/retail/clipper-research";
import { ResearchLibrary } from "@/components/parts/research-library";
import { PartsLens } from "@/components/community/parts-lens";
import { clipperGarage } from "@/features/retail/clipper-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { RetailSearch } from "@/components/community/retail-search";
import { PartsBoardProvider } from "@/components/parts/parts-board";
import { getAuthStatus } from "@/features/auth/auth-config";
import { Marketplace } from "@/components/community/marketplace";
import { PublicMarketplace } from "@/components/community/public-marketplace";
import { currentUser } from "@/lib/supabase/current-user";
import { CommunityShell } from "@/components/community/community-shell";
import { getTranslations } from "next-intl/server";
import { pageMetadata } from "@/features/seo/public-metadata";
import type { Metadata } from "next";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Community");
  const description = await getTranslations("PageMeta");
  return pageMetadata(
    "/marketplace",
    t("marketplaceTitle"),
    description("marketplace"),
    { index: false, follow: false },
  );
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    listing?: string;
    view?: string;
    sell?: string;
    q?: string;
  }>;
}) {
  const params = await searchParams;
  const selected =
    typeof params.listing === "string" &&
    /^[0-9a-f-]{36}$/i.test(params.listing)
      ? params.listing
      : "";
  const [user, t] = await Promise.all([
    currentUser(),
    getTranslations("MarketplaceTools"),
  ]);
  const view =
    params.view === "offers" ||
    params.view === "saved" ||
    params.view === "lens" ||
    params.view === "research"
      ? params.view
      : "community";
  const config = getAuthStatus().configured;
  const query =
    typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const vehicles =
    view === "lens" && user && config
      ? await Promise.resolve()
          .then(() => clipperGarage(createAdminClient(), user.id))
          .then((g) => g.vehicles)
          .catch(() => [])
      : [];
  let research: ResearchRow[] | null = null;
  if (view === "research" && user && config) {
    try {
      const { data, error } = await createAdminClient()
        .from("offer_clipper_research")
        .select("id,kind,payload,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(170);
      if (!error)
        research = (data || []).map((row) => researchRowSchema.parse(row));
    } catch {
      /* allow a manual retry */
    }
  }
  const tabs = [
    { id: "community", label: "community", href: "/marketplace", icon: Store },
    {
      id: "offers",
      label: "offers",
      href: "/marketplace?view=offers",
      icon: PackageSearch,
    },
    {
      id: "lens",
      label: "lens",
      href: "/marketplace?view=lens",
      icon: ScanLine,
    },
    {
      id: "saved",
      label: "savedLabel",
      href: "/marketplace?view=saved",
      icon: Bookmark,
    },
    {
      id: "research",
      label: "researchLabel",
      href: "/marketplace?view=research",
      icon: LibraryBig,
    },
  ] as const;
  return (
    <CommunityShell titleKey="marketplaceTitle">
      <div className="space-y-6">
        <nav
          className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
          aria-label={t("navigation")}
        >
          {tabs.map(({ id, label, href, icon: Icon }) => (
            <Link
              key={id}
              href={href}
              aria-current={view === id ? "page" : undefined}
              className="bg-card border-foreground/20 focus-visible:outline-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground flex min-h-12 min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <Icon size={18} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 wrap-break-word">{t(label)}</span>
            </Link>
          ))}
        </nav>
        {view === "research" ? (
          <ResearchLibrary
            key={user?.id ?? "guest"}
            owner={user?.id}
            configured={config}
            initialItems={research}
          />
        ) : view === "lens" ? (
          <PartsLens
            key={user?.id ?? "guest"}
            owner={user?.id}
            vehicles={vehicles}
            configured={config}
          />
        ) : view === "offers" ? (
          <RetailSearch
            key={query}
            initialQuery={query}
            marketplace
            signedIn={Boolean(user)}
            garageSyncConfigured={config}
          />
        ) : view === "saved" ? (
          <>
            <section className="space-y-2" aria-label={t("extensionTitle")}>
              <a
                href="/extensions/capcar-offer-clipper.zip"
                download
                aria-labelledby="offer-clipper-download"
                aria-describedby="offer-clipper-summary"
                className="border-primary/30 bg-card hover:border-primary focus-visible:outline-primary flex min-h-24 flex-wrap items-center gap-4 rounded-2xl border p-4 focus-visible:outline-2 focus-visible:outline-offset-4 motion-safe:transition-colors sm:flex-nowrap sm:p-5"
              >
                <Image
                  src="/extensions/offer-clipper-icon.png"
                  alt=""
                  width={64}
                  height={64}
                  className="size-16 shrink-0 rounded-2xl bg-white"
                />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                    {t("extensionTitle")}
                  </p>
                  <p className="text-foreground mt-1 text-lg font-semibold">
                    CapCar Offer Clipper · v2.0.0 RC
                  </p>
                  <p
                    id="offer-clipper-summary"
                    className="text-muted-foreground mt-1 text-sm leading-relaxed"
                  >
                    {t("extensionTeaser")}
                  </p>
                </div>
                <span
                  id="offer-clipper-download"
                  className="bg-primary text-primary-foreground flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold sm:w-auto"
                >
                  <Download size={18} aria-hidden="true" />
                  {t("extensionDownload")}
                </span>
              </a>
              <details className="text-muted-foreground rounded-xl px-2 text-sm">
                <summary className="text-primary focus-visible:outline-primary min-h-11 cursor-pointer py-3 font-medium focus-visible:outline-2 focus-visible:outline-offset-2">
                  {t("extensionSetup")}
                </summary>
                <p className="max-w-3xl leading-6">{t("extensionHelp")}</p>
                <a
                  href="/extensions/capcar-offer-clipper-v3-preview.zip"
                  download
                  className="text-primary focus-visible:outline-primary inline-flex min-h-11 items-center gap-2 underline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <Download size={16} className="shrink-0" aria-hidden="true" />
                  {t("extensionPreview")}
                </a>
              </details>
            </section>
            <PartsBoardProvider
              key={user?.id ?? "guest"}
              tracking
              garageSyncConfigured={config}
              signedIn={Boolean(user)}
            />
          </>
        ) : (
          <>
            <Link
              href={
                user
                  ? "/marketplace?sell=1"
                  : "/login?next=%2Fmarketplace%3Fsell%3D1"
              }
              className="bg-primary text-primary-foreground inline-flex min-h-12 items-center rounded-full px-5 text-sm font-semibold"
            >
              {t("listPart")}
            </Link>
            {user ? (
              <Marketplace
                key={params.sell === "1" ? "sell" : "browse"}
                initialSell={params.sell === "1"}
                initialListingId={selected}
              />
            ) : (
              <PublicMarketplace />
            )}
          </>
        )}
      </div>
    </CommunityShell>
  );
}
