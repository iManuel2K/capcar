/* eslint-disable @typescript-eslint/no-unused-vars -- classic script helpers */
function capcarVideoMoments(duration, start, end, count) {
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
    throw Error(
      "Choose a valid range within the video and one to four moments.",
    );
  const points =
    count === 1
      ? [(start + end) / 2]
      : Array.from(
          { length: count },
          (_, i) => start + ((end - start) * i) / (count - 1),
        );
  return points
    .map((t) => Math.min(Math.max(0, duration - 0.04), t))
    .map((t) => Math.round(t * 100) / 100)
    .filter((t, i, all) => i === 0 || t > all[i - 1]);
}
function capcarSeekVideo(video, time, signal) {
  if (signal?.aborted) return Promise.reject(Error("Sampling cancelled."));
  if (
    Math.abs(video.currentTime - time) < 0.01 &&
    !video.seeking &&
    video.readyState >= 2
  )
    return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = (error) => {
      clearTimeout(timeout);
      video.removeEventListener("seeked", done);
      video.removeEventListener("error", failed);
      signal?.removeEventListener("abort", cancel);
      if (error) reject(error);
      else resolve();
    };
    const done = () =>
      video.readyState >= 2 ? finish() : finish(Error("Frame not decoded."));
    const failed = () => finish(Error("Video could not be decoded."));
    const cancel = () => finish(Error("Sampling cancelled."));
    const timeout = setTimeout(
      () => finish(Error("Video seek timed out.")),
      5000,
    );
    video.addEventListener("seeked", done, { once: true });
    video.addEventListener("error", failed, { once: true });
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      video.currentTime = time;
    } catch (e) {
      finish(e);
    }
  });
}
