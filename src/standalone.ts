import type { DebugOverlay } from "./debug/types.js";
import { builtInProviders } from "./providers/index.js";
import { createAutoAds, type AutoAds } from "./runtime/autoAds.js";
import type { AutoAdsConfig } from "./types.js";

// The drop in script. Add it to a page with a config in one of three ways:
//   <script async src="auto-ads.min.js" data-config="/ads.json"></script>
//   <script type="application/json" id="auto-ads-config">{ ... }</script>
//   window.autoAds = window.autoAds || []; autoAds.push({ ... });
// The last is a command queue like most ad tags use, so a config pushed before the script arrives still runs.

interface QueueWindow extends Window {
  autoAds?: unknown[] | { push: (config: AutoAdsConfig) => void; instances: AutoAds[] };
  __autoAdsDebug?: DebugOverlay;
}

const w = window as QueueWindow;
const script = document.currentScript as HTMLScriptElement | null;
const instances: AutoAds[] = [];

function debugLoader(): Promise<DebugOverlay> {
  if (w.__autoAdsDebug) {
    return Promise.resolve(w.__autoAdsDebug);
  }

  return new Promise((resolve, reject) => {
    const debug = document.createElement("script");

    debug.src = (script?.src ?? "").replace(/auto-ads(\.[a-z]+)?(\.min)?\.js(\?.*)?$/, "auto-ads.debug.min.js");
    debug.onload = () => (w.__autoAdsDebug ? resolve(w.__autoAdsDebug) : reject(new Error("auto-ads: debug overlay missing")));
    debug.onerror = reject;
    document.head.append(debug);
  });
}

function run(config: AutoAdsConfig): void {
  try {
    const ads = createAutoAds(config, { providerTypes: builtInProviders, loadDebug: debugLoader });

    instances.push(ads);
    ads.start();
  } catch (error) {
    console.error(error);
  }
}

const queued = Array.isArray(w.autoAds) ? (w.autoAds as AutoAdsConfig[]) : [];

w.autoAds = { push: run, instances };
queued.forEach(run);

const inline = document.getElementById("auto-ads-config");

if (inline?.textContent) {
  try {
    run(JSON.parse(inline.textContent) as AutoAdsConfig);
  } catch (error) {
    console.error("auto-ads: the config in #auto-ads-config isn't valid JSON", error);
  }
}

const remote = script?.dataset.config;

if (remote) {
  fetch(remote, { credentials: "same-origin" })
    .then((response) => (response.ok ? (response.json() as Promise<AutoAdsConfig>) : Promise.reject(new Error(`auto-ads: ${remote} returned ${response.status}`))))
    .then(run)
    .catch((error: unknown) => console.error(error));
}
