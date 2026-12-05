import { encodeLensImage } from "./media";
import type { LensFrame } from "./contracts";

export function videoMoments(
  duration: number,
  start: number,
  end: number,
  count: number,
) {
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    duration > 86400 ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end > duration ||
    end <= start ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 4
  )
    throw Error("Choose a valid time range and one to four moments.");
  const points =
    count === 1
      ? [(start + end) / 2]
      : Array.from(
          { length: count },
          (_, i) => start + ((end - start) * i) / (count - 1),
        );
  return [
    ...new Set(
      points.map(
        (t) =>
          Math.round(Math.min(Math.max(0, duration - 0.04), t) * 100) / 100,
      ),
    ),
  ];
}
export function seekFrame(
  video: HTMLVideoElement,
  time: number,
  signal: AbortSignal,
) {
  if (signal.aborted) return Promise.reject(Error("Sampling cancelled."));
  if (
    Math.abs(video.currentTime - time) < 0.01 &&
    !video.seeking &&
    video.readyState >= 2
  )
    return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    function finish(error?: Error) {
      clearTimeout(timeout);
      video.removeEventListener("seeked", done);
      video.removeEventListener("error", failed);
      signal.removeEventListener("abort", cancel);
      if (error) reject(error);
      else resolve();
    }
    function done() {
      if (video.readyState >= 2) finish();
      else finish(Error("Frame was not decoded."));
    }
    function failed() {
      finish(Error("Video could not be decoded."));
    }
    function cancel() {
      finish(Error("Sampling cancelled."));
    }
    const timeout = setTimeout(
      () => finish(Error("Video seek timed out.")),
      5000,
    );
    video.addEventListener("seeked", done, { once: true });
    video.addEventListener("error", failed, { once: true });
    signal.addEventListener("abort", cancel, { once: true });
    try {
      video.currentTime = time;
    } catch {
      failed();
    }
  });
}
export async function sampleLensVideo(
  video: HTMLVideoElement,
  moments: number[],
  signal: AbortSignal,
  onProgress: (n: number) => void,
): Promise<LensFrame[]> {
  if (!moments.length || moments.length > 4)
    throw Error("Select up to four moments.");
  video.pause();
  const previous = video.currentTime,
    controls = video.controls,
    src = video.currentSrc,
    frames: LensFrame[] = [];
  video.controls = false;
  try {
    for (const time of moments) {
      await seekFrame(video, time, signal);
      if (signal.aborted) throw Error("Sampling cancelled.");
      frames.push({
        image: encodeLensImage(video, video.videoWidth, video.videoHeight),
        time: Math.round(video.currentTime * 100) / 100,
      });
      onProgress(frames.length);
    }
    return frames;
  } finally {
    video.controls = controls;
    if (video.currentSrc === src && Number.isFinite(previous)) {
      try {
        video.currentTime = previous;
      } catch {}
    }
  }
}
