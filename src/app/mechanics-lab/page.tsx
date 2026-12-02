import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";

import Link from "@/components/i18n/public-link";
import { EngineLesson } from "@/components/mechanics-lab/engine-lesson";
import { SystemsLesson } from "@/components/mechanics-lab/systems-lesson";
import {
  isTutorialId,
  tutorialIds,
} from "@/components/mechanics-lab/tutorial-catalog";
import { pageMetadata } from "@/features/seo/public-metadata";

export async function generateMetadata() {
  const t = await getTranslations("MechanicsLab");
  return pageMetadata("/mechanics-lab", t("name"), t("libraryIntro"));
}

export default async function MechanicsLabPage({
  searchParams,
}: {
  searchParams?: Promise<{ lesson?: string | string[] }>;
}) {
  const t = await getTranslations("MechanicsLab");

  const { lesson } = (await searchParams) ?? {};
  const active = isTutorialId(lesson) ? lesson : null;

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
      <nav
        aria-label={t("tutorialList")}
        className="mb-7 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
      >
        {[null, ...tutorialIds].map((id) => (
          <Link
            key={id ?? "engine"}
            href={id ? `/mechanics-lab?lesson=${id}` : "/mechanics-lab"}
            aria-current={active === id ? "page" : undefined}
            className="bg-card text-muted-foreground aria-[current=page]:border-primary aria-[current=page]:bg-primary/15 aria-[current=page]:text-primary hover:text-foreground focus-visible:outline-primary flex min-h-12 items-center rounded-xl border border-white/15 px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            {t(id ? `tutorials.${id}.short` : "engineName")}
          </Link>
        ))}
      </nav>
      <header>
        <p className="text-primary text-xs font-semibold tracking-[.17em] uppercase">
          {t("name")}
        </p>
        <h1 className="mt-3 max-w-4xl text-4xl leading-tight font-medium tracking-[-.045em] sm:text-6xl">
          {t(active ? `tutorials.${active}.title` : "title")}
        </h1>
        <p className="text-muted-foreground mt-4 max-w-2xl leading-7">
          {t(active ? `tutorials.${active}.intro` : "intro")}
        </p>
      </header>
      {active ? (
        <SystemsLesson key={active} id={active} />
      ) : (
        <>
          <EngineLesson />
          <p className="text-muted-foreground mt-5 max-w-3xl text-sm leading-6">
            {t("modelNote")}
          </p>
        </>
      )}
    </main>
  );
}
