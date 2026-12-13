import type { Provider } from "./types.js";

interface AdsenseWindow extends Window {
  adsbygoogle?: { push: (options: object) => void; requestNonPersonalizedAds?: number } & unknown[];
}

export interface AdsenseOptions {
  // Your publisher id, ca-pub-0000000000000000.
  client: string;
  // The ad unit id from AdSense.
  slot: string;
  // auto lets AdSense pick a size that fits. With "fixed", the first size that fits the spot is used.
  format?: "auto" | "horizontal" | "rectangle" | "vertical" | "fluid" | "fixed";
  layoutKey?: string;
  fullWidthResponsive?: boolean;
}

// Google AdSense display units. AdSense marks each unit filled or unfilled itself, and Google's own advice is to hide the unfilled ones, so that's what happens here. AdSense
// doesn't allow refreshing an ad, so these never refresh.
export function adsense(options: AdsenseOptions): Provider {
  return {
    scripts: [{ src: `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(options.client)}`, attributes: { crossorigin: "anonymous" } }],
    refreshable: false,
    render(container, spot, done, env) {
      const ins = document.createElement("ins");
      const w = window as AdsenseWindow;
      const fixed = options.format === "fixed" ? spot.sizes[0] : undefined;

      ins.className = "adsbygoogle";
      ins.dataset.adClient = options.client;
      ins.dataset.adSlot = options.slot;
      ins.style.display = "block";

      if (fixed) {
        ins.style.cssText = `display:inline-block;width:${fixed[0]}px;height:${fixed[1]}px`;
        container.style.textAlign = "center";
      } else {
        ins.dataset.adFormat = options.format ?? "auto";
        ins.dataset.fullWidthResponsive = String(options.fullWidthResponsive ?? true);
      }

      if (options.layoutKey) {
        ins.dataset.adLayoutKey = options.layoutKey;
      }

      container.append(ins);

      const observer = new MutationObserver(() => {
        const status = ins.dataset.adStatus;

        if (status === "filled") {
          done.filled(ins.getBoundingClientRect().height || undefined);
        } else if (status === "unfilled") {
          ins.style.display = "none";
          done.empty();
        }
      });

      observer.observe(ins, { attributes: true, attributeFilter: ["data-ad-status"] });

      w.adsbygoogle ??= [] as unknown as NonNullable<AdsenseWindow["adsbygoogle"]>;

      if (!env.consent.granted) {
        w.adsbygoogle.requestNonPersonalizedAds = 1;
      }

      try {
        w.adsbygoogle.push({});
      } catch (error) {
        env.emit({ type: "error", error, spot, source: "adsense" });
        done.empty();
      }

      return {
        destroy() {
          observer.disconnect();
          ins.remove();
        }
      };
    }
  };
}
