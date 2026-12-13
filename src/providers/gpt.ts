import type { Provider } from "./types.js";

interface GptSlot {
  addService: (service: unknown) => GptSlot;
  setTargeting: (key: string, value: string | string[]) => GptSlot;
}

interface RenderEndedEvent {
  slot: GptSlot;
  isEmpty: boolean;
  size: [number, number] | number[] | null;
}

interface PubAds {
  addEventListener: (name: string, listener: (event: RenderEndedEvent) => void) => void;
  setTargeting: (key: string, value: string | string[]) => void;
  setPrivacySettings?: (settings: Record<string, unknown>) => void;
  enableLazyLoad?: (settings: Record<string, number>) => void;
  collapseEmptyDivs: () => void;
}

interface GoogleTag {
  cmd: (() => void)[] | { push: (command: () => void) => void };
  defineSlot: (path: string, sizes: unknown, id: string) => GptSlot | null;
  destroySlots: (slots: GptSlot[]) => boolean;
  display: (id: string) => void;
  enableServices: () => void;
  pubads: () => PubAds;
}

interface GptWindow extends Window {
  googletag?: GoogleTag;
}

export interface GptOptions {
  // The ad unit path from Google Ad Manager, like /1234567/site/inline.
  adUnitPath: string;
  targeting?: Record<string, string | string[]>;
  // Sizes to ask for when the slot lists none. "fluid" lets native ads size themselves.
  fallbackSizes?: ([number, number] | "fluid")[];
}

const GPT_SRC = "https://securepubads.g.doubleclick.net/tag/js/gpt.js";

let ready = false;
const slots = new Map<GptSlot, { filled: (height?: number) => void; empty: () => void }>();

function tag(): GoogleTag {
  const w = window as GptWindow;

  w.googletag ??= { cmd: [] } as unknown as GoogleTag;

  return w.googletag;
}

function command(run: () => void): void {
  tag().cmd.push(run);
}

// Google Ad Manager through Google Publisher Tags. Each spot gets its own slot, defined when the spot comes near and destroyed when it goes, so it works the same in a single
// page app. Prebid or Amazon bids work as usual on top of it.
export function gpt(options: GptOptions): Provider {
  return {
    scripts: [{ src: GPT_SRC, attributes: { crossorigin: "anonymous" } }],
    refreshable: true,
    pageStart(env) {
      command(() => {
        const googletag = tag();

        if (!ready) {
          ready = true;
          googletag.pubads().addEventListener("slotRenderEnded", (event) => {
            const watcher = slots.get(event.slot);

            if (!watcher) {
              return;
            }

            if (event.isEmpty) {
              watcher.empty();
            } else {
              watcher.filled(Array.isArray(event.size) ? Number(event.size[1]) || undefined : undefined);
            }
          });
          googletag.enableServices();
        }

        if (!env.consent.granted) {
          googletag.pubads().setPrivacySettings?.({ nonPersonalizedAds: true });
        }
      });
    },
    render(container, spot, done) {
      const id = `${spot.id}-gpt`;
      let slot: GptSlot | null = null;
      let destroyed = false;

      container.id = id;
      container.style.cssText = "display:flex;justify-content:center";

      command(() => {
        if (destroyed) {
          return;
        }

        const googletag = tag();
        const sizes = spot.sizes.length > 0 ? spot.sizes.map(([w, h]) => [w, h]) : (options.fallbackSizes ?? ["fluid"]);

        slot = googletag.defineSlot(options.adUnitPath, sizes, id);

        if (!slot) {
          done.empty();

          return;
        }

        slot.addService(googletag.pubads());

        for (const [key, value] of Object.entries({ ...options.targeting, ...spot.targeting, aa_slot: spot.slot, aa_index: String(spot.index) })) {
          slot.setTargeting(key, value);
        }

        slots.set(slot, done);
        googletag.display(id);
      });

      return {
        destroy() {
          destroyed = true;

          if (slot) {
            const gone = slot;

            slots.delete(gone);
            command(() => tag().destroySlots([gone]));
          }
        }
      };
    }
  };
}
