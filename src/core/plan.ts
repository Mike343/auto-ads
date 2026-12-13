import { learnedScore, type ArmStat } from "./learn.js";
import type { Rules } from "./rules.js";

// Where on a page the ads go. Everything here is pure, so it runs the same in a test as on a page.

export interface Gap {
  key: string;
  top: number;
  width: number;
  textBefore: number;
  afterHeading: boolean;
  // A button or field touches the gap, so an ad there would take clicks meant for it.
  nearButton?: boolean;
  // A large picture or video is close to the gap, where an ad crowds it and can be taken for part of it.
  nearMedia?: boolean;
  // Between two of the page's own boxes (sections, cards, bands), not inside one.
  between?: boolean;
}

export type GapVerdict = "chosen" | "narrow" | "after heading" | "top of page" | "next to a button" | "above the reader" | "too close to an ad" | "not needed";

export interface PlanOptions {
  viewport: number;
  pageHeight: number;
  rules: Rules;
  // Added to rules.load: the step being tried on this view.
  load?: number;
  // Nothing goes above this point: where the reader has already scrolled to, so a new ad never moves what they are reading.
  minTop?: number;
  existing: readonly number[];
  arms: ReadonlyMap<string, ArmStat>;
  random?: () => number;
  // Told what became of every gap, for the debug overlay.
  explain?: (gap: Gap, verdict: GapVerdict, score: number | null) => void;
}

// Text above a gap that makes it as good as a gap can be by the rules alone: someone who has read this much is reading, not passing.
const FULL_TEXT = 600;

// How many sightings an arm needs before what it has learned counts as much as the rules do.
const LEARNING_HALF_WAY = 50;

const EXPLORE = 0.15;

// What a gap next to a large picture keeps of its rule score. Not ruled out, because on a page of cards nearly every gap has one.
const MEDIA_PENALTY = 0.8;

// The screen height the ad count and spacing are worked out from stays within these, so a window a little taller or shorter than usual gets the same ads in the same gaps.
const SPACING_SCREEN_MIN = 820;
const SPACING_SCREEN_MAX = 950;

// A gap between boxes counts when it's about as wide as the widest one, so a narrow side column's gaps don't.
const BETWEEN_WIDTH = 0.6;

// A page that takes this many ads between its boxes is a page of boxes, and gets none inside them.
const BOXES_ENOUGH = 3;

// How many ads a page gets by its length in screens. Load moves the count inside the limits for that length, and the site's cap has the last word.
export function adQuota(pageHeight: number, viewport: number, rules: Rules, load = rules.load): number {
  const screens = viewport > 0 ? pageHeight / viewport : 0;
  const short = screens < rules.shortPage;
  const base = short ? rules.shortPageAds : screens < rules.midPage ? rules.minAds : screens < rules.longPage ? rules.minAds + 1 : rules.maxAds;
  const wanted = short ? Math.min(rules.shortPageAds, Math.max(1, base + load)) : Math.min(rules.maxAds, Math.max(rules.minAds, base + load));

  return rules.cap > 0 ? Math.min(wanted, rules.cap) : wanted;
}

// The most ads that keep them under maxDensity once they're in the page. The page is measured before they go in, so their own height is added to it.
export function densityCap(pageHeight: number, rules: Pick<Rules, "adHeight" | "maxDensity" | "densityFloor">): number {
  if (rules.adHeight <= 0) {
    return Number.MAX_SAFE_INTEGER;
  }

  return Math.max(rules.densityFloor, Math.floor((rules.maxDensity * pageHeight) / ((1 - rules.maxDensity) * rules.adHeight)));
}

export function planScreen(viewport: number): number {
  return Math.min(SPACING_SCREEN_MAX, Math.max(SPACING_SCREEN_MIN, viewport));
}

// What a gap is worth by the rules alone: more text read above it is better.
export function ruleScore(gap: Gap): number {
  return (0.5 + 0.5 * Math.min(1, gap.textBefore / FULL_TEXT)) * (gap.nearMedia ? MEDIA_PENALTY : 1);
}

export function gapScore(gap: Gap, stat: ArmStat | undefined, random: () => number): number {
  const shown = stat?.shown ?? 0;
  const weight = shown / (shown + LEARNING_HALF_WAY);
  const rules = ruleScore(gap) * (1 - EXPLORE) + EXPLORE * random();

  return weight * learnedScore(stat, random) + (1 - weight) * rules;
}

function farEnough(top: number, taken: readonly number[], spacing: number): boolean {
  return taken.every((other) => Math.abs(other - top) >= spacing);
}

// Where the ads would sit if they were spread evenly: the middle of each equal share of the page.
function targets(pageHeight: number, count: number): number[] {
  return Array.from({ length: count }, (_, k) => ((k + 0.5) * pageHeight) / count);
}

function nearest(top: number, open: readonly number[]): number {
  return open.reduce((best, target) => (Math.abs(target - top) < Math.abs(best - top) ? target : best), open[0] ?? top);
}

// How close a gap is to the nearest place an ad is still wanted: 1 on it, 0 a full share away or more.
function closeness(top: number, open: readonly number[], share: number): number {
  return open.length === 0 || share <= 0 ? 0 : Math.max(0, 1 - Math.abs(nearest(top, open) - top) / share);
}

// The gaps that get an ad. The page's own ads count toward the quota and keep their distance like any other.
// First the gaps between the page's own boxes: one on the opening screen, then the rest spread evenly below it. A page laid out as boxes gets all its ads this way.
// A page without such gaps (an article, a list) gets the best gap of the first screen, then the rest one at a time by score, weighed by how close each is to a place an
// ad is still wanted when the ads are spread evenly.
export function pickGaps<T extends Gap>(gaps: readonly T[], options: PlanOptions): T[] {
  const { rules } = options;
  const random = options.random ?? Math.random;
  const spacingScreen = planScreen(options.viewport);
  const total = Math.min(adQuota(options.pageHeight, spacingScreen, rules, rules.load + (options.load ?? 0)), densityCap(options.pageHeight, rules));
  const quota = total - options.existing.length;

  if (quota <= 0) {
    return [];
  }

  const spacing = rules.minSpacing * options.viewport;
  const fold = options.viewport;
  const share = options.pageHeight / total;
  const minTop = Math.max(fold * rules.topClearance, options.minTop ?? 0);
  const explain = options.explain;

  const verdict = (gap: T): GapVerdict | null => {
    if (gap.width < rules.minWidth) {
      return "narrow";
    }

    if (gap.afterHeading) {
      return "after heading";
    }

    if (gap.nearButton) {
      return "next to a button";
    }

    if (gap.top < fold * rules.topClearance) {
      return "top of page";
    }

    return gap.top < minTop ? "above the reader" : null;
  };

  const usable = gaps.filter((gap) => {
    const reason = verdict(gap);

    if (reason) {
      explain?.(gap, reason, null);
    }

    return reason === null;
  });
  const scored = usable.map((gap) => ({ gap, score: gapScore(gap, options.arms.get(gap.key), random) }));
  const taken = [...options.existing];
  const chosen: T[] = [];
  let open = targets(options.pageHeight, total);

  const fill = (top: number) => {
    const target = nearest(top, open);

    open = open.filter((t) => t !== target);
  };

  const take = (gap: T) => {
    chosen.push(gap);
    taken.push(gap.top);
    fill(gap.top);
  };

  options.existing.forEach(fill);

  const widest = Math.max(0, ...usable.map((gap) => gap.width));
  const between = usable.filter((gap) => gap.between && gap.width >= widest * BETWEEN_WIDTH).sort((a, b) => a.top - b.top);
  const betweenSpacing = Math.max(spacing, rules.boxSpacing * spacingScreen);

  // First an ad on the opening screen, where every reader sees it: the topmost gap between boxes that shows the whole ad above the fold.
  if (chosen.length < quota && !taken.some((top) => top < fold)) {
    const first = between.find((gap) => gap.top + rules.firstAdHeight <= fold && farEnough(gap.top, taken, betweenSpacing));

    if (first) {
      take(first);
    }
  }

  // Then the rest, spread evenly below the first ad: each goes in the gap nearest its share of the page that isn't too close to an ad already there.
  if (between.length > 0 && taken.length > 0) {
    const anchor = Math.min(...taken);
    const left = quota - chosen.length;
    const step = (options.pageHeight - anchor) / (left + 1);

    for (let k = 1; k <= left; k++) {
      const target = anchor + k * step;
      const gap = between
        .filter((candidate) => !chosen.includes(candidate) && farEnough(candidate.top, taken, betweenSpacing))
        .sort((a, b) => Math.abs(a.top - target) - Math.abs(b.top - target))[0];

      if (gap && Math.abs(gap.top - target) <= step / 2) {
        take(gap);
      }
    }
  }

  const boxesOnly = chosen.length >= BOXES_ENOUGH;

  if (!taken.some((top) => top < fold)) {
    const aboveFold = scored.filter(({ gap }) => gap.top < fold && farEnough(gap.top, taken, spacing));
    const whole = aboveFold.filter(({ gap }) => gap.top + rules.firstAdHeight <= fold);
    const first = (whole.length > 0 ? whole : aboveFold).sort((a, b) => b.score - a.score)[0];

    if (first) {
      take(first.gap);
    }
  }

  while (!boxesOnly && chosen.length < quota) {
    const next = scored
      .filter(({ gap }) => !chosen.includes(gap) && farEnough(gap.top, taken, spacing))
      .map(({ gap, score }) => ({ gap, value: score * (0.3 + 0.7 * closeness(gap.top, open, share)) }))
      .sort((a, b) => b.value - a.value)[0];

    if (!next) {
      break;
    }

    take(next.gap);
  }

  if (explain) {
    for (const { gap, score } of scored) {
      explain(gap, chosen.includes(gap) ? "chosen" : farEnough(gap.top, taken.filter((t) => t !== gap.top), spacing) ? "not needed" : "too close to an ad", score);
    }
  }

  return chosen.sort((a, b) => a.top - b.top);
}
