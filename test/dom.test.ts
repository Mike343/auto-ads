import { afterEach, describe, expect, it, vi } from "vitest";
import { readConsent } from "../src/dom/consent.js";
import { loadScript } from "../src/dom/scripts.js";
import { expandMacros } from "../src/providers/creative.js";
import { house } from "../src/providers/house.js";
import { fillTemplate } from "../src/providers/tag.js";
import { resolveConfig, resolveProviders } from "../src/runtime/config.js";
import type { SpotInfo } from "../src/types.js";

const spot: SpotInfo = { id: "s1", index: 3, slot: "inline", device: "mobile", template: "post", firstScreen: false, width: 360, sizes: [[300, 250]], targeting: {}, key: "m:x:1" };

afterEach(() => {
  delete (window as { __tcfapi?: unknown }).__tcfapi;
});

describe("consent", () => {
  it("is granted when the site doesn't ask for it", async () => {
    expect(await readConsent(undefined)).toEqual({ granted: true });
  });

  it("reads purpose 1 from an IAB consent tool", async () => {
    (window as { __tcfapi?: unknown }).__tcfapi = (command: string, _version: number, callback: (data: object, ok: boolean) => void) => {
      if (command === "addEventListener") {
        callback({ gdprApplies: true, eventStatus: "tcloaded", tcString: "abc", purpose: { consents: { 1: true } } }, true);
      }
    };

    expect(await readConsent("tcf")).toEqual({ granted: true, gdpr: true, tcString: "abc" });
  });

  it("takes the site's own answer", async () => {
    expect((await readConsent(() => false)).granted).toBe(false);
    expect((await readConsent(async () => ({ granted: true, gpp: "x" }))).gpp).toBe("x");
  });
});

describe("loadScript", () => {
  it("adds a script once however many times it's asked for", () => {
    loadScript({ inline: "window.__once = (window.__once || 0) + 1", id: "once" });
    loadScript({ inline: "window.__once = (window.__once || 0) + 1", id: "once" });

    expect(document.querySelectorAll("script#once")).toHaveLength(1);
  });
});

describe("creatives", () => {
  it("fills in cache busters", () => {
    expect(expandMacros("https://t.example/p?cb={cachebuster}")).toMatch(/cb=\d+$/);
    expect(expandMacros("https://t.example/p?cb=%%CACHEBUSTER%%")).not.toContain("%%");
  });

  it("fills a network's tag in for the spot, escaped", () => {
    expect(fillTemplate('<div id="{id}" data-size="{width}x{height}" data-slot="{slot}"></div>', { ...spot, slot: '"><b>' }, "ad-1")).toBe(
      '<div id="ad-1" data-size="300x250" data-slot="&#34;&#62;&#60;b&#62;"></div>'
    );
  });

  it("leaves a house ad out of a spot it doesn't fit", () => {
    const done = { filled: vi.fn(), empty: vi.fn(), lost: vi.fn() };

    house({ ads: [{ type: "image", src: "/wide.png", width: 728, height: 90 }] }).render(document.createElement("div"), spot, done, {} as never);

    expect(done.empty).toHaveBeenCalledOnce();
  });
});

describe("config", () => {
  it("needs slots, each with a source", () => {
    expect(() => resolveConfig({} as never)).toThrow(/slots/);
    expect(() => resolveConfig({ slots: [{ name: "a", sources: [] }] })).toThrow(/source/);
  });

  it("makes providers named by type and warns about ones it can't make", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const providers = resolveProviders(
      { slots: [{ name: "a", sources: ["mine", "missing"] }], providers: { mine: { type: "house", ads: [] }, odd: { type: "nope" } } },
      { house: (options) => house(options as never) }
    );

    expect(providers.has("mine")).toBe(true);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
