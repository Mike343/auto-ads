import { titleFrames, watchFill, type FillState } from "./fill.js";
import type { Provider } from "./types.js";

interface NitroWindow extends Window {
  nitroAds?: {
    createAd?: (id: string, options: object) => unknown;
    getAdState?: (id: string) => { status?: string } | null;
  };
}

export interface NitroPayOptions {
  // Your site's script, https://s.nitropay.com/ads-0000.js.
  scriptUrl: string;
  // NitroPay allows a few units on a page; 4 unless your account says otherwise.
  maxPerPage?: number;
  // Passed to createAd as they are, for anything not set here (report, mediaQuery, and so on).
  adOptions?: Record<string, unknown>;
}

// The stub NitroPay's documentation asks for before its script, so a page can queue an ad before the script has arrived.
const STUB =
  'window.nitroAds=window.nitroAds||{createAd:function(){return new Promise(e=>{window.nitroAds.queue.push(["createAd",arguments,e])})},addUserToken:function(){window.nitroAds.queue.push(["addUserToken",arguments])},queue:[]};';

const NO_AD = new Set(["unfilled", "blocked", "error", "skipped", "timeout"]);
const WAITING = new Set(["deferred", "pending"]);

export function nitroState(status: string | undefined): FillState {
  if (status === "filled") {
    return "filled";
  }

  if (status !== undefined && NO_AD.has(status)) {
    return "empty";
  }

  return status !== undefined && WAITING.has(status) ? "waiting" : undefined;
}

let count = 0;

// NitroPay display units. Each spot that comes near asks for one; when the page's units are all out, a spot far off the screen gives its unit back.
export function nitropay(options: NitroPayOptions): Provider {
  return {
    scripts: [
      { id: "auto-ads-nitropay-stub", inline: STUB, attributes: { "data-cfasync": "false" } },
      { src: options.scriptUrl, attributes: { "data-cfasync": "false" } }
    ],
    maxPerPage: options.maxPerPage ?? 4,
    refreshable: false,
    render(container, spot, done, env) {
      const nitro = (window as NitroWindow).nitroAds;
      const id = `${spot.id}-nitro-${++count}`;
      const height = Math.max(0, ...spot.sizes.map(([, h]) => h));

      if (typeof nitro?.createAd !== "function" || spot.sizes.length === 0) {
        done.empty();

        return { destroy: () => {} };
      }

      container.id = id;
      container.style.cssText = "width:100%;margin:0 auto";

      try {
        nitro.createAd(id, { format: "display", height, sizes: spot.sizes.map(([w, h]) => [w, h]), renderVisibleOnly: false, ...options.adOptions });
      } catch (error) {
        env.emit({ type: "error", error, spot, source: "nitropay" });
        done.empty();

        return { destroy: () => {} };
      }

      const stops = [titleFrames(container), watchFill(container, done, () => nitroState((window as NitroWindow).nitroAds?.getAdState?.(id)?.status))];

      return {
        destroy() {
          stops.forEach((stop) => stop());
          container.removeAttribute("id");
          container.replaceChildren();
        }
      };
    }
  };
}
