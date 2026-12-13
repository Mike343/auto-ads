import type { AutoAdsEvent, ConsentState, PageInfo, ScriptConfig, SpotInfo } from "../types.js";

export interface RenderCallbacks {
  // An ad is showing. Height is what it takes, when the provider knows it.
  filled: (height?: number) => void;
  // There's no ad. The spot asks its next source.
  empty: () => void;
  // An ad that was showing went away. The spot asks its next source and keeps this one, in case it fills again.
  lost: () => void;
}

export interface Rendered {
  destroy: () => void;
}

export interface ProviderEnv {
  page: PageInfo;
  consent: ConsentState;
  loadScript: (spec: ScriptConfig) => Promise<void>;
  emit: (event: AutoAdsEvent) => void;
}

export interface Provider {
  // Scripts the provider needs. They go in when auto ads starts, unless a script asks to load later.
  scripts?: ScriptConfig[];
  // The most units the network allows on one page. Spots far off the screen give theirs back to spots coming near.
  maxPerPage?: number;
  // Whether an ad here may be swapped for a new one while it's in view. AdSense, for one, doesn't allow it.
  refreshable?: boolean;
  // Called once per page before any render, for providers that set things up per page.
  pageStart?: (env: ProviderEnv) => void;
  pageEnd?: () => void;
  render: (container: HTMLElement, spot: SpotInfo, done: RenderCallbacks, env: ProviderEnv) => Rendered;
}

// Makes a provider from the options in a JSON config, for providers named by type.
export type ProviderFactory = (options: Record<string, unknown>) => Provider;
