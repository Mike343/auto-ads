import { describe, expect, it } from "vitest";
import { armKey, betaSample, loadArm, pickLoadStep, templateFor, type ArmStat } from "../src/core/learn.js";
import { adQuota, densityCap, pickGaps, ruleScore } from "../src/core/plan.js";
import { DEFAULT_RULES } from "../src/core/rules.js";
import { gap, options, rules, seeded } from "./helpers.js";

describe("adQuota", () => {
  const plain = { ...DEFAULT_RULES, cap: 0 };

  it("gives 3 or 4 ads to most pages, at most 2 to a very short one and 5 to a very long one", () => {
    expect(adQuota(900, 1000, plain)).toBe(2);
    expect(adQuota(2400, 1000, plain)).toBe(2);
    expect(adQuota(2500, 1000, plain)).toBe(3);
    expect(adQuota(4400, 1000, plain)).toBe(3);
    expect(adQuota(4500, 1000, plain)).toBe(4);
    expect(adQuota(8900, 1000, plain)).toBe(4);
    expect(adQuota(9000, 1000, plain)).toBe(5);
    expect(adQuota(30000, 1000, plain)).toBe(5);
  });

  it("is capped by the site's own limit when it has one", () => {
    expect(adQuota(12000, 1000, { ...plain, cap: 3 })).toBe(3);
  });

  it("moves the count by the load, inside the limits for the page's length", () => {
    expect(adQuota(6000, 1000, plain, 1)).toBe(5);
    expect(adQuota(6000, 1000, plain, -1)).toBe(3);
    expect(adQuota(6000, 1000, plain, -3)).toBe(3);
    expect(adQuota(9000, 1000, plain, 2)).toBe(5);
    expect(adQuota(1000, 1000, plain, 1)).toBe(2);
    expect(adQuota(1000, 1000, plain, -1)).toBe(1);
  });

  it("follows rules a site sets for itself", () => {
    expect(adQuota(6000, 1000, { ...plain, minAds: 1, maxAds: 2 })).toBe(2);
    expect(adQuota(30000, 1000, { ...plain, maxAds: 8 })).toBe(8);
  });
});

describe("densityCap", () => {
  it("keeps ads under the density limit once they are in the page", () => {
    expect(densityCap(10000, { ...DEFAULT_RULES, adHeight: 310 })).toBe(12);
    expect(densityCap(1500, { ...DEFAULT_RULES, adHeight: 310 })).toBe(2);
    expect(densityCap(1500, { ...DEFAULT_RULES, adHeight: 0 })).toBeGreaterThan(100);
  });

  it("caps the plan even when the length asks for more", () => {
    const gaps = Array.from({ length: 20 }, (_, i) => gap(300 + i * 600));
    const chosen = pickGaps(gaps, options({ pageHeight: 3000, viewport: 400, rules: { adHeight: 400, cap: 0 } }));

    expect(chosen.length).toBeLessThanOrEqual(densityCap(3000, rules({ adHeight: 400 })));
  });
});

describe("pickGaps", () => {
  it("never puts an ad against a button, and never above where the reader has scrolled to", () => {
    const button = gap(1500, { nearButton: true, textBefore: 2000 });
    const above = gap(2500, { textBefore: 2000 });
    const below = gap(4500);

    expect(pickGaps([button, above, below], options({ minTop: 3000, pageHeight: 6000 }))).toEqual([below]);
  });

  it("explains what became of every gap", () => {
    const verdicts = new Map<number, string>();
    const gaps = [gap(100), gap(500, { afterHeading: true }), gap(900), gap(1100), gap(5000)];

    pickGaps(gaps, options({ explain: (g, verdict) => verdicts.set(g.top, verdict) }));

    expect(verdicts.size).toBe(gaps.length);
    expect(verdicts.get(100)).toBe("top of page");
    expect(verdicts.get(500)).toBe("after heading");
    expect([...verdicts.values()]).toContain("chosen");
  });

  it("gives a gap beside a large picture less by the rules, without ruling it out", () => {
    expect(ruleScore(gap(2000, { nearMedia: true }))).toBeLessThan(ruleScore(gap(2000)));
    expect(ruleScore(gap(2000, { nearMedia: true }))).toBeGreaterThan(0);
  });

  it("puts the first ad above the fold and keeps the rest apart", () => {
    const gaps = [gap(300), gap(600), gap(1500), gap(1700), gap(3000), gap(5000), gap(7000)];
    const tops = pickGaps(gaps, options()).map((g) => g.top);

    expect(tops).toHaveLength(4);
    expect(tops[0]).toBeLessThan(1000);
    tops.slice(1).forEach((top, i) => expect(top - (tops[i] ?? 0)).toBeGreaterThanOrEqual(800));
  });

  it("picks a first gap where the whole ad is above the fold over a better one at the fold's edge", () => {
    const gaps = [gap(400, { textBefore: 100 }), gap(950, { textBefore: 600 }), gap(3000), gap(5000)];

    expect(pickGaps(gaps, options())[0]?.top).toBe(400);
  });

  it("puts one ad on the opening screen and spreads the rest evenly down a page of boxes", () => {
    const tops = [199, 599, 719, 1310, 1484, 1901, 2326, 2509, 3195, 3471, 3974, 4230, 4497, 4991, 5598];
    const inside = [900, 1100, 2800, 3000].map((top) => gap(top));
    const gaps = [...tops.map((top) => gap(top, { between: true, textBefore: 50 })), ...inside];

    for (const viewport of [700, 772, 889, 913, 1000, 1080]) {
      const chosen = pickGaps(gaps, options({ viewport, pageHeight: 6200, rules: { cap: 0, adHeight: 310 } }));

      expect(chosen.map((g) => g.top), `${viewport}px screen`).toEqual([199, 1901, 3195, 4497]);
    }
  });

  it("fills in from inside the boxes when a page has too few gaps between them", () => {
    const chosen = pickGaps([gap(300, { between: true }), gap(2000), gap(4000), gap(6000)], options());

    expect(chosen.length).toBeGreaterThan(1);
    expect(chosen[0]?.top).toBe(300);
  });

  it("leaves a narrow column's gaps out of the gaps between boxes", () => {
    const gaps = [gap(300, { between: true }), gap(900, { between: true, width: 320 }), gap(1400, { between: true }), gap(2600, { between: true }), gap(3800, { between: true })];

    expect(pickGaps(gaps, options()).map((g) => g.top)).toEqual([300, 2600, 3800]);
  });

  it("counts the page's own ads toward the quota and keeps away from them", () => {
    const chosen = pickGaps([gap(400), gap(2000), gap(2500), gap(5000)], options({ existing: [450, 4800] }));

    expect(chosen).toHaveLength(1);
    expect([2000, 2500]).toContain(chosen[0]?.top);
  });

  it("spreads the ads down a long page instead of bunching them", () => {
    const gaps = Array.from({ length: 30 }, (_, i) => gap(400 + i * 500, { textBefore: i < 6 ? 600 : 100 }));

    for (let seed = 1; seed <= 20; seed++) {
      const tops = pickGaps(gaps, options({ pageHeight: 15000, random: seeded(seed) })).map((g) => g.top);
      const widest = Math.max(...tops.slice(1).map((top, i) => top - (tops[i] ?? 0)));

      expect(tops).toHaveLength(4);
      expect(widest).toBeLessThanOrEqual(6000);
    }
  });

  it("never puts an ad under a heading, in a narrow column or at the very top", () => {
    expect(pickGaps([gap(50), gap(400, { afterHeading: true }), gap(2000, { width: 200 })], options())).toEqual([]);
  });

  it("prefers the arm that has been seen most once there is enough history", () => {
    const good: ArmStat = { arm: "d:c:3", shown: 5000, viewable: 4500, filled: 4000 };
    const bad: ArmStat = { arm: "d:c:2", shown: 5000, viewable: 200, filled: 100 };
    const arms = new Map([[good.arm, good], [bad.arm, bad]]);
    let goodWins = 0;

    for (let seed = 1; seed <= 50; seed++) {
      const [first] = pickGaps([gap(2200), gap(3200)], options({ existing: [500], pageHeight: 2000, arms, random: seeded(seed), rules: { cap: 2 } }));

      goodWins += first?.top === 3200 ? 1 : 0;
    }

    expect(goodWins).toBe(50);
  });
});

describe("learning", () => {
  it("names load arms so they fit the arm format", () => {
    expect(loadArm("mobile", -1)).toBe("m:load:0");
    expect(loadArm("desktop", 1)).toBe("d:load:2");
  });

  it("names a gap by device, container and screen", () => {
    expect(armKey("mobile", "abc", 2500, 1000)).toBe("m:abc:2");
    expect(armKey("tablet", "abc", 99999, 1000)).toBe("t:abc:12");
  });

  it("mostly picks the step that gets the most ads seen per visit once it has data", () => {
    const arms = new Map<string, ArmStat>([
      ["d:load:1", { arm: "d:load:1", shown: 2000, viewable: 3600, filled: 800 }],
      ["d:load:2", { arm: "d:load:2", shown: 2000, viewable: 3800, filled: 300 }]
    ]);
    const picks = Array.from({ length: 200 }, (_, i) => pickLoadStep("desktop", [0, 1], arms, seeded(i + 1)));

    expect(picks.filter((p) => p === 0).length).toBeGreaterThan(180);
  });

  it("tries every step while it knows nothing", () => {
    const picks = new Set(Array.from({ length: 300 }, (_, i) => pickLoadStep("mobile", [-1, 0, 1], new Map(), seeded(i + 1))));

    expect(picks).toEqual(new Set([-1, 0, 1]));
  });

  it("learns per kind of page, not per page", () => {
    expect(templateFor("/")).toBe("home");
    expect(templateFor("/help")).toBe("help");
    expect(templateFor("/help/installing-addons?x=1")).toBe("help/*");
    expect(templateFor("/addons/category/scenery")).toBe("addons/*");
  });

  it("draws near the observed rate when there is a lot of history", () => {
    const random = seeded(3);
    const draws = Array.from({ length: 200 }, () => betaSample(800, 200, random));
    const mean = draws.reduce((a, b) => a + b, 0) / draws.length;

    expect(mean).toBeGreaterThan(0.77);
    expect(mean).toBeLessThan(0.83);
  });
});
