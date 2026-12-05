import { expect, test, vi } from "vitest";
import { videoMoments, seekFrame } from "./video-sampling";
test("range sampling is bounded, avoids final frame and deduplicates short clips", () => {
  expect(videoMoments(30, 12, 24, 4)).toEqual([12, 16, 20, 24]);
  expect(videoMoments(30, 0, 30, 4)).toEqual([0, 10, 20, 29.96]);
  expect(videoMoments(0.02, 0, 0.02, 4)).toEqual([0]);
  expect(() => videoMoments(30, 20, 12, 4)).toThrow();
  expect(() => videoMoments(30, 0, 31, 4)).toThrow();
  expect(() => videoMoments(30, 0, 30, 5)).toThrow();
});
test("seek cancels without waiting for decode", async () => {
  const video = document.createElement("video"),
    abort = new AbortController();
  vi.spyOn(video, "currentTime", "set").mockImplementation(() => {});
  const operation = seekFrame(video, 4, abort.signal);
  abort.abort();
  await expect(operation).rejects.toThrow("cancelled");
});
