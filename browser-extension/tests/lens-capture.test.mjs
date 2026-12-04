// @vitest-environment node
import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const script = readFileSync(
  new URL("../offer-clipper/capture.js", import.meta.url),
  "utf8",
);
function harness({
  width = 1000,
  height = 2200,
  viewWidth = 1000,
  viewHeight = 800,
  changePageAt = 0,
  changeLayoutAt = 0,
  cancelAt = 0,
  incognito = false,
} = {}) {
  let x = 0,
    y = 300,
    captures = 0,
    active = true;
  const calls = [],
    draws = [],
    listeners = new Set();
  const tab = {
    id: 4,
    windowId: 7,
    url: "https://example.com/authorized-test",
    incognito,
  };
  const metrics = () => ({
    width,
    height: height + (changeLayoutAt && captures >= changeLayoutAt ? 200 : 0),
    viewWidth,
    viewHeight,
    innerWidth: viewWidth,
    innerHeight: viewHeight,
    x,
    y,
    scale: 1,
  });
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage: (...args) => draws.push(args) }),
  };
  const ctx = vm.createContext({
    crypto: { randomUUID: () => "test-session" },
    chrome: {
      tabs: {
        query: async () => [
          active ? tab : { ...tab, id: 5, url: "https://example.com/other" },
        ],
        onActivated: {
          addListener: (fn) => listeners.add(fn),
          removeListener: (fn) => listeners.delete(fn),
        },
        captureVisibleTab: async () => {
          captures++;
          if (changePageAt === captures) active = false;
          return "image-" + captures;
        },
      },
      scripting: {
        executeScript: async ({ args }) => {
          const [action, session, newX, newY] = args;
          calls.push({ action, session, newX, newY });
          if (action === "restore") {
            x = 0;
            y = 300;
            return [{ result: true }];
          }
          if (action === "scroll") {
            x = newX;
            y = newY;
          }
          return [{ result: metrics() }];
        },
      },
    },
    document: { createElement: () => canvas },
  });
  vm.runInContext(script, ctx);
  return {
    calls,
    draws,
    canvas,
    listeners,
    ctx,
    position: () => ({ x, y }),
    captures: () => captures,
    run: (mode = "full") =>
      ctx.captureLensScreenshot(mode, {
        delay: async () => {},
        cancelled: () => cancelAt > 0 && captures >= cancelAt,
        decode: async (src) => ({
          src,
          naturalWidth: viewWidth * 2,
          naturalHeight: viewHeight * 2,
        }),
      }),
  };
}
test("full-page capture stitches all new regions, handles final overlap, and restores scroll", async () => {
  const h = harness();
  const result = await h.run();
  expect(result).toBe(h.canvas);
  expect(result.width).toBe(1000);
  expect(result.height).toBe(2200);
  expect(
    h.calls.filter((c) => c.action === "scroll").map((c) => c.newY),
  ).toEqual([0, 800, 1400]);
  expect(h.draws.map((d) => d.slice(5))).toEqual([
    [0, 0, 1000, 800],
    [0, 800, 1000, 800],
    [0, 1600, 1000, 600],
  ]);
  expect(h.draws[2].slice(1, 5)).toEqual([0, 400, 2000, 1200]);
  expect(h.position()).toEqual({ x: 0, y: 300 });
  expect(h.listeners.size).toBe(0);
});
test("wide pages include horizontal tiles", async () => {
  const h = harness({
    width: 1400,
    height: 1000,
    viewWidth: 1000,
    viewHeight: 800,
  });
  await h.run();
  expect(h.captures()).toBe(4);
  expect(h.draws.map((d) => d.slice(5))).toEqual([
    [0, 0, 1000, 800],
    [1000, 0, 400, 800],
    [0, 800, 1000, 200],
    [1000, 800, 400, 200],
  ]);
});
test("viewport capture reads one screenshot without scrolling", async () => {
  const h = harness();
  const result = await h.run("area");
  expect(result.src).toBe("image-1");
  expect(h.calls).toHaveLength(0);
});
test("reject oversized pages without partial screenshot and restore", async () => {
  const h = harness({ height: 12000, viewHeight: 800 });
  await expect(h.run()).rejects.toThrow(/too long/);
  expect(h.captures()).toBe(0);
  expect(h.calls.at(-1).action).toBe("restore");
});
test("cancel and changed tab/layout discard partial captures and restore the scroll", async () => {
  for (const config of [
    { changePageAt: 1 },
    { changeLayoutAt: 1 },
    { cancelAt: 1 },
  ]) {
    const h = harness(config);
    await expect(h.run()).rejects.toThrow();
    expect(h.calls.at(-1).action).toBe("restore");
    expect(h.position()).toEqual({ x: 0, y: 300 });
    expect(h.listeners.size).toBe(0);
  }
});
test("private/incognito tabs are rejected and never captured", async () => {
  const h = harness({ incognito: true });
  await expect(h.run("area")).rejects.toThrow(/public HTTPS/);
  expect(h.captures()).toBe(0);
});
test("drag crop is direction-independent and clamped to the displayed image", () => {
  const { ctx } = harness();
  expect(ctx.lensCropRect({ x: 80, y: 60 }, { x: 30, y: 20 })).toEqual({
    x: 30,
    y: 20,
    w: 50,
    h: 40,
  });
  expect(ctx.lensCropRect({ x: -2, y: 20 }, { x: 110, y: 200 })).toEqual({
    x: 0,
    y: 20,
    w: 100,
    h: 80,
  });
  expect(ctx.lensCropRect({ x: 100, y: 100 }, { x: 100, y: 100 })).toEqual({
    x: 99,
    y: 99,
    w: 1,
    h: 1,
  });
});

test("page-local watchdog restores original scroll if panel closes, but respects a user scroll", () => {
  let next = 0;
  const timers = new Map();
  const win = {
    scrollX: 0,
    scrollY: 300,
    innerWidth: 1000,
    innerHeight: 800,
    scrollTo({ left, top }) {
      this.scrollX = left;
      this.scrollY = top;
    },
  };
  const ctx = vm.createContext({
    window: win,
    document: {
      scrollingElement: {
        scrollWidth: 1000,
        scrollHeight: 2200,
        clientWidth: 1000,
        clientHeight: 800,
      },
    },
    setTimeout(fn) {
      const id = ++next;
      timers.set(id, fn);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  });
  vm.runInContext(script, ctx);
  expect(ctx.lensPageControl("start", "session").y).toBe(300);
  ctx.lensPageControl("scroll", "session", 0, 800);
  expect(win.scrollY).toBe(800);
  expect(timers.size).toBe(1);
  [...timers.values()][0]();
  expect(win.scrollY).toBe(300);
  expect(ctx.lensPageControl("measure", "session")).toBe(null);
  ctx.lensPageControl("start", "another");
  ctx.lensPageControl("scroll", "another", 0, 800);
  win.scrollY = 400;
  [...timers.values()][0]();
  expect(win.scrollY).toBe(400);
});
