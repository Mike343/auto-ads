import type { DebugOverlay } from "./debug/types.js";
import { createAutoAds as create, type AutoAds, type CreateOptions } from "./runtime/autoAds.js";
import type { AutoAdsConfig } from "./types.js";

// Starts auto ads with a config. Providers are passed as objects made by the functions below, so a bundle only carries the ones you use. The debug overlay is loaded only
// when it's asked for.
export function createAutoAds(config: AutoAdsConfig, options: CreateOptions = {}): AutoAds {
  return create(config, {
    loadDebug: () => import("./debug/overlay.js").then((module): DebugOverlay => module.drawDebug),
    ...options
  });
}

export type { AutoAds, CreateOptions } from "./runtime/autoAds.js";
export type * from "./types.js";

export { adsense, type AdsenseOptions } from "./providers/adsense.js";
export { gpt, type GptOptions } from "./providers/gpt.js";
export { house, type HouseOptions } from "./providers/house.js";
export { nitropay, type NitroPayOptions } from "./providers/nitropay.js";
export { server, buildRequest, readResponse, type ServerAd, type ServerOptions, type ServerRequest, type ServerResponse, type ServerSpot } from "./providers/server.js";
export { tag, type TagOptions } from "./providers/tag.js";
export { builtInProviders } from "./providers/index.js";
export { renderCreative, HEIGHT_MESSAGE, type Creative, type CreativeOptions, type Trackers } from "./providers/creative.js";
export { watchFill, type FillState } from "./providers/fill.js";
export type { Provider, ProviderEnv, ProviderFactory, RenderCallbacks, Rendered } from "./providers/types.js";

export { pickGaps, adQuota, densityCap, ruleScore, type Gap, type GapVerdict, type PlanOptions } from "./core/plan.js";
export { DEFAULT_RULES, type Rules } from "./core/rules.js";
export { templateFor, type ArmStat } from "./core/learn.js";
export { matchSlot, fitSizes } from "./core/match.js";
export type { DebugInfo, DebugOverlay } from "./debug/types.js";
