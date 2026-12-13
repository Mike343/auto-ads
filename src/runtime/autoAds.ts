import type { DebugOverlay } from "../debug/types.js";
import { layoutBucket } from "../dom/host.js";
import type { ProviderFactory } from "../providers/types.js";
import { createLearning } from "../track/learning.js";
import type { AutoAdsConfig, AutoAdsEvent } from "../types.js";
import { resolveConfig, resolveProviders } from "./config.js";
import { runPage } from "./page.js";

export interface AutoAds {
  // Places ads on the page now, and again after each move of a single page app. Safe to call more than once.
  start: () => void;
  // Takes the ads off and places them again, for when the page changed in a way auto ads can't see.
  refresh: () => void;
  // Takes every ad off and stops watching the page.
  destroy: () => void;
  on: (listener: (event: AutoAdsEvent) => void) => () => void;
}

export interface CreateOptions {
  // Factories for providers a JSON config names by type.
  providerTypes?: Record<string, ProviderFactory>;
  loadDebug?: () => Promise<DebugOverlay>;
}

const RESIZE_SETTLE_MS = 200;

interface NavigationLike {
  addEventListener: (type: "navigatesuccess", listener: () => void) => void;
  removeEventListener: (type: "navigatesuccess", listener: () => void) => void;
}

// Tells moved after every client side navigation. The Navigation API covers it where there is one; elsewhere pushState and replaceState are wrapped, and the wrapper just
// passes through once stopped, so a router that wrapped them after us keeps working.
function watchNavigation(moved: () => void): () => void {
  const navigation = (window as { navigation?: NavigationLike }).navigation;
  let active = true;

  if (navigation) {
    const onNavigate = () => setTimeout(moved, 0);

    navigation.addEventListener("navigatesuccess", onNavigate);

    return () => navigation.removeEventListener("navigatesuccess", onNavigate);
  }

  for (const method of ["pushState", "replaceState"] as const) {
    const original = history[method];

    history[method] = function (this: History, ...args: Parameters<History["pushState"]>) {
      original.apply(this, args);

      if (active) {
        setTimeout(moved, 0);
      }
    };
  }

  window.addEventListener("popstate", moved);

  return () => {
    active = false;
    window.removeEventListener("popstate", moved);
  };
}

export function createAutoAds(input: AutoAdsConfig, options: CreateOptions = {}): AutoAds {
  const config = resolveConfig(input);
  const providers = resolveProviders(config, options.providerTypes ?? {});
  const learning = createLearning(config.learning);
  const listeners = new Set<(event: AutoAdsEvent) => void>();
  const stops: (() => void)[] = [];
  let teardown: (() => void) | null = null;
  let started = false;
  let path = "";
  let layout = -1;

  const emit = (event: AutoAdsEvent) => {
    config.onEvent?.(event);
    listeners.forEach((listener) => listener(event));
  };

  const run = () => {
    teardown?.();
    path = location.pathname;
    layout = layoutBucket(window.innerWidth);
    teardown = runPage({ config, providers, learning, loadDebug: options.loadDebug ?? null, emit });
  };

  const begin = () => {
    run();

    if (config.spa) {
      stops.push(
        watchNavigation(() => {
          if (location.pathname !== path) {
            run();
          }
        })
      );
    }

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    // Spots placed for one layout are placed again when the page moves to another, because a grid's order and columns change.
    const onResize = () => {
      if (resizeTimer) {
        clearTimeout(resizeTimer);
      }

      resizeTimer = setTimeout(() => {
        if (layoutBucket(window.innerWidth) !== layout) {
          run();
        }
      }, RESIZE_SETTLE_MS);
    };

    window.addEventListener("resize", onResize);
    stops.push(() => window.removeEventListener("resize", onResize));
  };

  return {
    start() {
      if (started) {
        return;
      }

      started = true;

      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", begin, { once: true });
        stops.push(() => document.removeEventListener("DOMContentLoaded", begin));
      } else {
        begin();
      }
    },
    refresh() {
      if (started) {
        run();
      }
    },
    destroy() {
      started = false;
      teardown?.();
      teardown = null;
      stops.splice(0).forEach((stop) => stop());
    },
    on(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    }
  };
}
