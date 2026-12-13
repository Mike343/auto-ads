import type { GapVerdict } from "../core/plan.js";
import type { Rules } from "../core/rules.js";
import type { FoundGap } from "../dom/finder.js";
import type { Device } from "../types.js";

export interface ExplainedGap {
  gap: FoundGap;
  verdict: GapVerdict;
  score: number | null;
}

export interface DebugInfo {
  explained: ExplainedGap[];
  placed: number;
  device: Device;
  rules: Rules;
  // The load step tried on this view.
  step: number;
  minTop: number;
}

export type DebugOverlay = (info: DebugInfo) => () => void;
