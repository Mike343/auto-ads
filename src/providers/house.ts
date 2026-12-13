import type { SpotInfo } from "../types.js";
import { renderCreative, type Creative, type CreativeOptions } from "./creative.js";
import type { Provider } from "./types.js";

export interface HouseOptions extends CreativeOptions {
  // Your own ads: pictures, HTML or frames. One that fits the spot is picked for each.
  ads: Creative[];
  // random picks any that fits. sequence goes through them in order down the page.
  rotate?: "random" | "sequence";
}

function fits(creative: Creative, spot: SpotInfo): boolean {
  return creative.width === undefined || creative.width <= spot.width;
}

// Ads you sell or run yourself, drawn straight from the config with no ad server. Good as the last source of a slot, so a spot never stays empty.
export function house(options: HouseOptions): Provider {
  let next = 0;

  return {
    refreshable: true,
    render(container, spot, done) {
      const choices = options.ads.filter((creative) => fits(creative, spot));
      const pick = options.rotate === "sequence" ? choices[next++ % choices.length] : choices[Math.floor(Math.random() * choices.length)];

      if (!pick) {
        done.empty();

        return { destroy: () => {} };
      }

      const stop = renderCreative(container, pick, options, done);

      return { destroy: stop };
    }
  };
}
