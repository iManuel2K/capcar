import Link from "next/link";
import { PackageSearch, Bookmark, Store } from "lucide-react";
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
    params.view === "offers" || params.view === "saved"
      ? params.view
      : "community";
  const config = getAuthStatus().configured;
  const query =
    typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const tabs = [
    { id: "community", href: "/marketplace", icon: Store },
    { id: "offers", href: "/marketplace?view=offers", icon: PackageSearch },
    { id: "saved", href: "/marketplace?view=saved", icon: Bookmark },
  ] as const;
  return (
    <CommunityShell titleKey="marketplaceTitle">
      <div className="space-y-6">
        <nav className="grid gap-2 sm:grid-cols-3" aria-label={t("navigation")}>
          {tabs.map(({ id, href, icon: Icon }) => (
            <Link
              key={id}
              href={href}
              aria-current={view === id ? "page" : undefined}
              className="bg-card border-foreground/20 aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground flex min-h-12 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold"
            >
              <Icon size={18} aria-hidden="true" />
              {t(id === "saved" ? "savedLabel" : id)}
            </Link>
          ))}
        </nav>
        {view === "offers" ? (
          <RetailSearch
            key={query}
            initialQuery={query}
            marketplace
            signedIn={Boolean(user)}
            garageSyncConfigured={config}
          />
        ) : view === "saved" ? (
          <>
            <PartsBoardProvider tracking garageSyncConfigured={config} />
            <details className="border-foreground/20 rounded-xl border px-4">
              <summary className="min-h-11 cursor-pointer py-3 font-medium">
                {t("extensionTitle")}
              </summary>
              <p className="text-muted-foreground max-w-3xl pb-3 text-sm leading-6">
                {t("extensionHelp")}
              </p>
              <a
                href="/extensions/capcar-offer-clipper.zip"
                download
                className="text-primary inline-flex min-h-11 items-center text-sm underline"
              >
                {t("extensionDownload")}
              </a>
            </details>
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
