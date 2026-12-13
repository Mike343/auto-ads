import { DEFAULT_BREAKPOINTS } from "../dom/device.js";
import type { Provider, ProviderFactory } from "../providers/types.js";
import type { AutoAdsConfig, Breakpoints, ProviderConfig } from "../types.js";

export interface ResolvedConfig extends AutoAdsConfig {
  site: string;
  exclude: string[];
  existingAds: string;
  breakpoints: Breakpoints;
  settle: { quietMs: number; longestMs: number };
  nearMargin: number;
  spa: boolean;
}

// Ads the page may already carry from AdSense, Ad Manager or its own markup.
const EXISTING_ADS = "[data-ad], ins.adsbygoogle, [id^='div-gpt-ad']";

export const DEFAULTS = {
  quietMs: 300,
  longestMs: 2500,
  nearMargin: 800
};

export function resolveConfig(config: AutoAdsConfig): ResolvedConfig {
  if (!config || !Array.isArray(config.slots)) {
    throw new TypeError("auto-ads: the config needs a slots list");
  }

  for (const slot of config.slots) {
    if (!slot.name || !Array.isArray(slot.sources) || slot.sources.length === 0) {
      throw new TypeError(`auto-ads: slot ${slot.name || "(unnamed)"} needs a name and at least one source`);
    }
  }

  return {
    ...config,
    site: config.site ?? location.hostname,
    exclude: config.exclude ?? [],
    existingAds: config.existingAds ?? EXISTING_ADS,
    breakpoints: { ...DEFAULT_BREAKPOINTS, ...config.breakpoints },
    settle: { quietMs: config.settle?.quietMs ?? DEFAULTS.quietMs, longestMs: config.settle?.longestMs ?? DEFAULTS.longestMs },
    nearMargin: config.nearMargin ?? DEFAULTS.nearMargin,
    spa: config.spa ?? true
  };
}

function isProvider(value: ProviderConfig | Provider): value is Provider {
  return typeof (value as Provider).render === "function";
}

// Providers given as objects are used as they are. Ones given as { type, ...options } are made by the factory for that type.
export function resolveProviders(config: AutoAdsConfig, types: Record<string, ProviderFactory>): Map<string, Provider> {
  const providers = new Map<string, Provider>();

  for (const [name, value] of Object.entries(config.providers ?? {})) {
    if (isProvider(value)) {
      providers.set(name, value);

      continue;
    }

    const factory = types[value.type];

    if (!factory) {
      console.warn(`auto-ads: no provider type "${value.type}" for ${name}`);

      continue;
    }

    providers.set(name, factory(value));
  }

  for (const slot of config.slots) {
    for (const source of slot.sources) {
      if (!providers.has(source)) {
        console.warn(`auto-ads: slot ${slot.name} uses ${source}, which isn't in providers`);
      }
    }
  }

  return providers;
}
