"use client";

import {
  ArrowDown,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpLeft,
  ArrowUpRight,
  BatteryCharging,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Disc3,
  Droplet,
  Fan,
  Gauge,
  GitFork,
  Pause,
  Play,
  Thermometer,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import type { TutorialId } from "./tutorial-catalog";

const slots = ["first", "second", "third"] as const;
const stepDuration = 5_000;
// Equal bars for straight travel, with the longer bar on the outside of a turn.
const wheelSpeeds = [
  [64, 64],
  [44, 84],
  [84, 44],
] as const;
const focus =
  "focus-visible:outline-primary focus-visible:outline-2 focus-visible:outline-offset-4";

type Direction = -1 | 0 | 1;
type Flow = readonly [Direction, Direction];
type LessonDiagram = {
  icons: readonly [LucideIcon, LucideIcon, LucideIcon];
  flows: readonly [Flow, Flow, Flow];
  split?: boolean;
  reference: string;
};

// For a split diagram positive flow goes from the upper node to the lower one.
// Negative flow goes toward the upper node. Zero means no transfer in that state.
const diagrams: Record<TutorialId, LessonDiagram> = {
  brakes: {
    icons: [Gauge, Droplet, Disc3],
    flows: [
      [0, 0],
      [1, 1],
      [1, 1],
    ],
    reference:
      "https://assets.bendix.com.au/pdfs/bendix-brake-pads-technical-bulletin-how-brake-pads-work-PRJ-07359-2019.pdf#page=2",
  },
  clutch: {
    icons: [Disc3, ArrowLeftRight, Gauge],
    flows: [
      [1, 1],
      [0, 0],
      [1, 1],
    ],
    reference: "https://web.mit.edu/2.972/www/reports/clutch/clutch.html",
  },
  cooling: {
    icons: [Thermometer, Droplet, Fan],
    flows: [
      [1, 0],
      [1, 1],
      [1, 1],
    ],
    reference: "https://go.gates.com/coolcounter.html",
  },
  charging: {
    icons: [Zap, BatteryCharging, CircleDot],
    flows: [
      [-1, 0],
      [1, -1],
      [-1, -1],
    ],
    split: true,
    reference: "https://www.denso-am.eu/products/rotating-electrics/alternator",
  },
  differential: {
    icons: [GitFork, CircleDot, CircleDot],
    flows: [
      [1, 1],
      [1, 1],
      [1, 1],
    ],
    split: true,
    reference:
      "https://www.eaton.com/us/en-us/support/eaton-answers/limited-slip-differentials-and-electric-vehicles.html",
  },
};

function FlowArrow({
  icon: Icon,
  active,
}: {
  icon: LucideIcon;
  active: boolean;
}) {
  return (
    <Icon
      className={`mx-auto size-5 shrink-0 transition-colors motion-reduce:transition-none ${active ? "text-primary" : "text-muted-foreground/35"}`}
      aria-hidden="true"
    />
  );
}

export function SystemsLesson({ id }: { id: TutorialId }) {
  const ui = useTranslations("MechanicsLab");
  const t = useTranslations(`MechanicsLab.tutorials.${id}`);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const step = slots[index];
  const last = index === slots.length - 1;
  const diagram = diagrams[id];
  const [leftFlow, rightFlow] = diagram.flows[index];

  useEffect(() => {
    if (!playing) return;
    const timeout = window.setTimeout(() => {
      if (last) setPlaying(false);
      else setIndex(index + 1);
    }, stepDuration);
    function pauseWhenHidden() {
      if (document.hidden) setPlaying(false);
    }
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", pauseWhenHidden);
    };
  }, [index, last, playing]);

  function selectStep(next: number) {
    setPlaying(false);
    setIndex(next);
  }

  function togglePlayback() {
    if (!playing && last) setIndex(0);
    setPlaying(!playing);
  }

  const nodes = slots.map((slot, position) => {
    const Icon = diagram.icons[position];
    const relativeSpeed =
      id === "differential" && position > 0
        ? wheelSpeeds[index][position - 1]
        : undefined;
    return (
      <div
        key={slot}
        className="bg-card flex min-w-0 flex-col items-center justify-center gap-2 rounded-xl border border-white/15 p-3 text-center sm:px-4"
      >
        <Icon size={22} className="text-primary shrink-0" aria-hidden="true" />
        <p className="w-full text-sm font-medium wrap-break-word">
          {t(`parts.${slot}`)}
        </p>
        <p className="text-muted-foreground w-full text-sm wrap-break-word">
          {t(`steps.${step}.${slot}`)}
        </p>
        {relativeSpeed !== undefined && (
          <span
            aria-hidden="true"
            className="bg-background block h-1.5 w-full max-w-24 overflow-hidden rounded-full"
          >
            <span
              className="bg-primary block h-full rounded-full transition-[width] motion-reduce:transition-none"
              style={{ width: `${relativeSpeed}%` }}
            />
          </span>
        )}
      </div>
    );
  });

  const PlayIcon = playing ? Pause : Play;
  const stepButton = `hover:bg-background flex min-h-12 min-w-12 items-center justify-center rounded-full border border-white/15 disabled:opacity-40 ${focus}`;

  return (
    <div className="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <section
        aria-label={ui("systemDiagram")}
        className="bg-card rounded-3xl border border-white/10 p-4 sm:p-6"
      >
        <div className="bg-background rounded-2xl border border-white/10 p-3 sm:p-5">
          {diagram.split ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 mx-auto w-full max-w-[16rem]">
                {nodes[0]}
              </div>
              <FlowArrow
                icon={leftFlow < 0 ? ArrowUpRight : ArrowDownLeft}
                active={leftFlow !== 0}
              />
              <FlowArrow
                icon={rightFlow < 0 ? ArrowUpLeft : ArrowDownRight}
                active={rightFlow !== 0}
              />
              {nodes[1]}
              {nodes[2]}
            </div>
          ) : (
            <>
              <div className="grid items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
                {nodes[0]}
                <div className="sm:hidden">
                  <FlowArrow icon={ArrowDown} active={leftFlow !== 0} />
                </div>
                <div className="hidden sm:block">
                  <FlowArrow icon={ArrowRight} active={leftFlow !== 0} />
                </div>
                {nodes[1]}
                <div className="sm:hidden">
                  <FlowArrow icon={ArrowDown} active={rightFlow !== 0} />
                </div>
                <div className="hidden sm:block">
                  <FlowArrow icon={ArrowRight} active={rightFlow !== 0} />
                </div>
                {nodes[2]}
              </div>
              {id === "cooling" && (
                <p
                  className={`mt-3 rounded-lg border border-dashed py-2 text-center text-xs ${rightFlow ? "border-primary/50 text-primary" : "text-muted-foreground border-white/15"}`}
                >
                  {t(`steps.${step}.returnPath`)}
                </p>
              )}
            </>
          )}
        </div>

        <div className="mt-5 grid grid-cols-[auto_minmax(0,1fr)_auto] gap-3">
          <button
            type="button"
            className={stepButton}
            disabled={index === 0}
            onClick={() => selectStep(index - 1)}
            aria-label={ui("previousStep")}
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={togglePlayback}
            className={`bg-primary text-primary-foreground flex min-h-12 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold ${focus}`}
          >
            <PlayIcon size={16} aria-hidden="true" />
            {ui(playing ? "pause" : last ? "replayLesson" : "playLesson")}
          </button>
          <button
            type="button"
            className={stepButton}
            disabled={last}
            onClick={() => selectStep(index + 1)}
            aria-label={ui("nextStep")}
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </section>

      <section
        aria-label={ui("lessonSteps")}
        className="bg-card rounded-3xl border border-white/10 p-5 sm:p-7"
      >
        <div className="flex flex-wrap gap-2">
          {slots.map((slot, position) => (
            <button
              type="button"
              key={slot}
              aria-pressed={index === position}
              onClick={() => selectStep(position)}
              className={`aria-pressed:border-primary aria-pressed:bg-primary/15 hover:border-primary/70 min-h-12 rounded-xl border border-white/15 px-3 py-2 text-left text-sm font-medium ${focus}`}
            >
              {t(`steps.${slot}.title`)}
            </button>
          ))}
        </div>
        <div aria-live={playing ? "off" : "polite"} className="mt-6">
          <p className="text-primary text-sm">
            {ui("stepCount", { current: index + 1, total: slots.length })}
          </p>
          <h2 className="mt-1 text-3xl leading-tight font-medium tracking-tight">
            {t(`steps.${step}.title`)}
          </h2>
          <p className="text-muted-foreground mt-3 leading-7">
            {t(`steps.${step}.body`)}
          </p>
        </div>
        <a
          href={diagram.reference}
          className={`text-primary mt-4 inline-flex min-h-11 items-center text-sm underline underline-offset-4 ${focus}`}
        >
          {ui("reference")}
        </a>
      </section>
    </div>
  );
}
