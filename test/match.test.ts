import { describe, expect, it } from "vitest";
import { fitSizes, matchSlot, pageAllowed, pathMatches, slotMinWidth, type SpotQuery } from "../src/core/match.js";
import type { SlotConfig } from "../src/types.js";

const query = (extra: Partial<SpotQuery> = {}): SpotQuery => ({ device: "desktop", path: "/blog/post", width: 800, firstScreen: false, index: 2, ...extra });

describe("pages", () => {
  it("matches globs within and across path segments", () => {
    expect(pathMatches("/blog/post", "/blog/*")).toBe(true);
    expect(pathMatches("/blog/2026/post", "/blog/*")).toBe(false);
    expect(pathMatches("/blog/2026/post", "/blog/**")).toBe(true);
    expect(pathMatches("/blog", "/blog/**")).toBe(true);
    expect(pathMatches("/blogroll", "/blog/**")).toBe(false);
    expect(pathMatches("/shop/cart", /^\/shop/)).toBe(true);
  });

  it("lets exclude win over include", () => {
    const rule = { include: ["/blog/**"], exclude: ["/blog/drafts/**"] };

    expect(pageAllowed("/blog/post", rule)).toBe(true);
    expect(pageAllowed("/blog/drafts/one", rule)).toBe(false);
    expect(pageAllowed("/about", rule)).toBe(false);
    expect(pageAllowed("/about", undefined)).toBe(true);
  });
});

describe("sizes", () => {
  it("keeps the sizes that fit, best first", () => {
    expect(fitSizes([[728, 90], [468, 60], [320, 50]], 500)).toEqual([[468, 60], [320, 50]]);
    expect(fitSizes([[336, 280], [320, 100]], 400, 120)).toEqual([[320, 100]]);
    expect(fitSizes(undefined, 400)).toEqual([]);
  });

  it("takes a slot's narrowest size as its narrowest spot", () => {
    expect(slotMinWidth({ name: "a", sources: ["x"], sizes: [[728, 90], [320, 50]] })).toBe(320);
    expect(slotMinWidth({ name: "a", sources: ["x"], sizes: [[728, 90]], minWidth: 200 })).toBe(200);
    expect(slotMinWidth({ name: "a", sources: ["x"] })).toBe(0);
  });
});

describe("matchSlot", () => {
  const top: SlotConfig = { name: "top", sources: ["gam"], position: "first", sizes: [[728, 90], [320, 50]] };
  const mobile: SlotConfig = { name: "mobile", sources: ["gam"], devices: ["mobile"], sizes: [[300, 250]] };
  const inline: SlotConfig = { name: "inline", sources: ["gam"], position: "rest", sizes: [[336, 280], [300, 250]], maxPerPage: 2 };
  const slots = [top, mobile, inline];

  it("picks by position on the page", () => {
    expect(matchSlot(slots, query({ firstScreen: true }), new Map())?.name).toBe("top");
    expect(matchSlot(slots, query(), new Map())?.name).toBe("inline");
  });

  it("picks by device", () => {
    expect(matchSlot([mobile, inline], query({ device: "mobile", width: 360 }), new Map())?.name).toBe("mobile");
    expect(matchSlot([mobile], query({ device: "tablet" }), new Map())).toBeNull();
  });

  it("skips a slot with nothing that fits the spot's width", () => {
    expect(matchSlot([inline], query({ width: 280 }), new Map())).toBeNull();
  });

  it("stops a slot at its limit for the page", () => {
    expect(matchSlot([inline], query(), new Map([["inline", 2]]))).toBeNull();
  });

  it("takes only the spots a slot names", () => {
    const second: SlotConfig = { name: "second", sources: ["gam"], spots: [2] };

    expect(matchSlot([second], query({ index: 2 }), new Map())?.name).toBe("second");
    expect(matchSlot([second], query({ index: 3 }), new Map())).toBeNull();
  });

  it("takes only the pages a slot names", () => {
    const shop: SlotConfig = { name: "shop", sources: ["gam"], pages: { include: ["/shop/**"] } };

    expect(matchSlot([shop], query(), new Map())).toBeNull();
    expect(matchSlot([shop], query({ path: "/shop/boots" }), new Map())?.name).toBe("shop");
  });
});
