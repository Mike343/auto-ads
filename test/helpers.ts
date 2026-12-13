import type { Gap, PlanOptions } from "../src/core/plan.js";
import { DEFAULT_RULES, type Rules } from "../src/core/rules.js";

export function seeded(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;

    return state / 4294967296;
  };
}

export function gap(top: number, extra: Partial<Gap> = {}): Gap {
  return { key: `d:c:${Math.floor(top / 1000)}`, top, width: 800, textBefore: 600, afterHeading: false, ...extra };
}

export function rules(extra: Partial<Rules> = {}): Rules {
  return { ...DEFAULT_RULES, cap: 4, minSpacing: 0.8, minWidth: 300, adHeight: 0, ...extra };
}

export function options(extra: Partial<Omit<PlanOptions, "rules">> & { rules?: Partial<Rules> } = {}): PlanOptions {
  const { rules: ruleExtra, ...rest } = extra;

  return { viewport: 1000, pageHeight: 8000, existing: [], arms: new Map(), random: seeded(7), ...rest, rules: rules(ruleExtra) };
}
