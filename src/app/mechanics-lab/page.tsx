import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";

import Link from "@/components/i18n/public-link";
import { EngineLesson } from "@/components/mechanics-lab/engine-lesson";
import { pageMetadata } from "@/features/seo/public-metadata";

export async function generateMetadata() {
  const t = await getTranslations("MechanicsLab");
  return pageMetadata("/mechanics-lab", t("title"), t("intro"));
}

export default async function MechanicsLabPage() {
  const t = await getTranslations("MechanicsLab");

  return (
    <main
      id="main-content"
      className="mx-auto max-w-6xl px-4 pt-10 pb-16 sm:px-8 sm:pt-14"
    >
      <Link
        href="/roadmap"
        className="text-muted-foreground hover:text-foreground mb-5 inline-flex min-h-11 items-center gap-2 text-sm"
      >
        <ArrowLeft size={18} aria-hidden="true" />
        {t("roadmap")}
      </Link>
      <header>
        <p className="text-primary text-xs font-semibold tracking-[.17em] uppercase">
          {t("name")}
        </p>
        <h1 className="mt-3 max-w-4xl text-4xl leading-tight font-medium tracking-[-.045em] sm:text-6xl">
          {t("title")}
        </h1>
        <p className="text-muted-foreground mt-4 max-w-2xl leading-7">
          {t("intro")}
        </p>
      </header>
      <EngineLesson />
      <p className="text-muted-foreground mt-5 max-w-3xl text-sm leading-6">
        {t("modelNote")}
      </p>
    </main>
  );
}
