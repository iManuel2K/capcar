"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { diagramHeight, diagramWidth, drawEngine } from "./engine-cutaway";
import {
  cycleDegrees,
  degreesPerStroke,
  engineState,
  strokes,
} from "./four-stroke";

const strokeDuration = 1_800;
const focus =
  "focus-visible:outline-primary focus-visible:outline-2 focus-visible:outline-offset-4";

export function EngineLesson() {
  const t = useTranslations("MechanicsLab");
  const [angle, setAngle] = useState(0);
  const [playing, setPlaying] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = playing && angle < cycleDegrees;
  const { index, stroke, intakeOpen, exhaustOpen, movingDown } =
    engineState(angle);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.setTransform(2, 0, 0, 2, 0, 0);
    drawEngine(context, angle);
  }, [angle]);

  useEffect(() => {
    if (!active) return;

    let previous: number | undefined;
    let frame: number;
    function animate(now: number) {
      if (previous !== undefined) {
        const elapsed = Math.min(now - previous, 100);
        setAngle((current) =>
          Math.min(
            cycleDegrees,
            current + (elapsed * degreesPerStroke) / strokeDuration,
          ),
        );
      }
      previous = now;
      frame = requestAnimationFrame(animate);
    }
    function pauseWhenHidden() {
      if (document.hidden) setPlaying(false);
    }
    frame = requestAnimationFrame(animate);
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", pauseWhenHidden);
    };
  }, [active]);

  function selectStroke(next: number) {
    setPlaying(false);
    const previewOffset = strokes[next] === "power" ? 6 : degreesPerStroke / 2;
    setAngle(next * degreesPerStroke + previewOffset);
  }

  function togglePlayback() {
    if (angle >= cycleDegrees) setAngle(0);
    setPlaying(!active);
  }

  const PlayIcon = active ? Pause : Play;
  const readouts = [
    [t("piston"), t(movingDown ? "down" : "up")],
    [t("intakeValve"), t(intakeOpen ? "open" : "closed")],
    [t("exhaustValve"), t(exhaustOpen ? "open" : "closed")],
  ];
  const displayAngle = Math.round(angle);
  return (
    <div className="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <section
        aria-label={t("simulator")}
        className="bg-card rounded-3xl border border-white/10 p-4 sm:p-6"
      >
        <div className="bg-background relative overflow-hidden rounded-2xl border border-white/10">
          <div className="text-muted-foreground flex justify-between gap-3 px-4 pt-3 text-xs sm:text-sm">
            <span>{t("intakeValve")}</span>
            <span className="text-right">{t("exhaustValve")}</span>
          </div>
          <canvas
            ref={canvas}
            width={diagramWidth * 2}
            height={diagramHeight * 2}
            className="block h-auto w-full"
            aria-hidden="true"
          />
        </div>

        <div className="mt-5 grid grid-cols-[auto_minmax(0,1fr)_auto] gap-3">
          <button
            type="button"
            className={`hover:bg-background inline-flex min-h-12 min-w-12 items-center justify-center rounded-full border border-white/15 disabled:opacity-40 ${focus}`}
            disabled={index === 0}
            onClick={() => selectStroke(index - 1)}
            aria-label={t("previous")}
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={togglePlayback}
            className={`bg-primary text-primary-foreground flex min-h-12 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold ${focus}`}
          >
            <PlayIcon size={16} aria-hidden="true" />
            {t(active ? "pause" : angle >= cycleDegrees ? "replay" : "play")}
          </button>
          <button
            type="button"
            className={`hover:bg-background inline-flex min-h-12 min-w-12 items-center justify-center rounded-full border border-white/15 disabled:opacity-40 ${focus}`}
            disabled={index === strokes.length - 1}
            onClick={() => selectStroke(index + 1)}
            aria-label={t("next")}
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>

        <label className="mt-4 block">
          <span className="text-muted-foreground flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span>{t("crankAngle")}</span>
            <span className="text-foreground font-mono">
              {displayAngle}° / {cycleDegrees}°
            </span>
          </span>
          <input
            type="range"
            min={0}
            max={cycleDegrees}
            value={displayAngle}
            aria-valuetext={t("angleAt", {
              angle: displayAngle,
              stroke: t(`stroke.${stroke}.title`),
            })}
            onChange={(event) => {
              setPlaying(false);
              setAngle(event.currentTarget.valueAsNumber);
            }}
            className={`accent-primary block min-h-11 w-full cursor-pointer rounded-full ${focus}`}
          />
        </label>
      </section>

      <section
        className="bg-card rounded-3xl border border-white/10 p-5 sm:p-7"
        aria-label={t("strokes")}
      >
        <div className="grid grid-cols-2 gap-2">
          {strokes.map((item, position) => (
            <button
              type="button"
              key={item}
              aria-pressed={stroke === item}
              onClick={() => selectStroke(position)}
              className={`aria-pressed:border-primary aria-pressed:bg-primary/15 hover:border-primary/70 flex min-h-12 items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-left text-sm font-medium ${focus}`}
            >
              <span
                className="text-primary font-mono text-xs"
                aria-hidden="true"
              >
                0{position + 1}
              </span>
              {t(`stroke.${item}.title`)}
            </button>
          ))}
        </div>
        <div aria-live={active ? "off" : "polite"} className="mt-6">
          <p className="text-primary text-sm">
            {t("strokeCount", { current: index + 1, total: strokes.length })}
          </p>
          <h2 className="mt-1 text-3xl leading-tight font-medium tracking-tight">
            {t(`stroke.${stroke}.title`)}
          </h2>
          <p className="text-muted-foreground mt-3 leading-7">
            {t(`stroke.${stroke}.body`)}
          </p>
          <dl className="mt-5 divide-y divide-white/10 border-y border-white/10">
            {readouts.map(([label, value]) => (
              <div
                key={label}
                className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5 text-sm"
              >
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="text-muted-foreground mt-5 text-sm leading-6">
          {t("cycleNote")}
        </p>
      </section>
    </div>
  );
}
