import type { Budget } from "../core/budget.js";
import type { FoundGap } from "../dom/finder.js";
import { releaseHost, reserveHost, setHostShowing } from "../dom/host.js";
import type { Provider, ProviderEnv, RenderCallbacks, Rendered } from "../providers/types.js";
import type { Reporter } from "../track/reporter.js";
import { watchView } from "../track/view.js";
import type { AutoAdsEvent, SlotConfig, SpotInfo } from "../types.js";
import type { NearWatcher } from "./near.js";

export interface SpotContext {
  providers: ReadonlyMap<string, Provider>;
  budgets: ReadonlyMap<string, Budget>;
  env: ProviderEnv;
  reporter: Reporter;
  loadArm: string | null;
  near: NearWatcher;
  emit: (event: AutoAdsEvent) => void;
  // Puts in the scripts a provider asked to load lazily, the first time one of its ads is asked for.
  needScripts: (source: string) => void;
}

export interface PlacedSpot {
  gap: FoundGap;
  host: HTMLElement;
  slot: SlotConfig;
  info: SpotInfo;
  firstScreen: boolean;
}

type Status = "idle" | "pending" | "filled" | "empty";

interface Source {
  name: string;
  provider: Provider;
  box: HTMLElement | null;
  rendered: Rendered | null;
  status: Status;
  generation: number;
}

export const DEFAULT_FALLBACK_MS = 3000;

// A held spot lets its room go when nothing has shown this long after the fallback had its turn.
const HOLD_EXTRA_MS = 4000;

const MIN_REFRESH_SECONDS = 30;

export const LABEL_HEIGHT = 20;

function labelFor(text: string): HTMLElement {
  const label = document.createElement("div");

  label.setAttribute("data-auto-ads-label", "");
  label.textContent = text;
  label.style.cssText = "display:none;font:11px/20px system-ui,sans-serif;text-align:center;opacity:.6;letter-spacing:.02em";

  return label;
}

// One spot and the sources it can show, best first. The best source that has an ad is the one shown; a lower one only gets asked when everything above it is empty or
// slow, and an ad from a better source that arrives later takes the spot over. The returned function takes the spot out of the page.
export function mountSpot(context: SpotContext, placed: PlacedSpot): () => void {
  const { host, gap, slot, info } = placed;
  const sources: Source[] = slot.sources.flatMap((name) => {
    const provider = context.providers.get(name);

    return provider ? [{ name, provider, box: null, rendered: null, status: "idle" as Status, generation: 0 }] : [];
  });
  const label = slot.label ? labelFor(slot.label) : null;
  const fallbackMs = slot.fallbackAfterMs ?? DEFAULT_FALLBACK_MS;
  const refreshMs = slot.refreshSeconds ? Math.max(MIN_REFRESH_SECONDS, slot.refreshSeconds) * 1000 : 0;
  const stops: (() => void)[] = [];
  let shown: number | null = null;
  let near = false;
  let alive = true;
  let toldFill = false;
  let inViewMs = 0;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;

  const best = (): number | null => {
    const index = sources.findIndex((source) => source.status === "filled");

    return index === -1 ? null : index;
  };

  const show = () => {
    const next = best();

    if (next !== null || shown !== null) {
      releaseHost(host, gap, next !== null);
    }

    shown = next;
    setHostShowing(host, gap, next !== null);

    if (label) {
      label.style.display = next === null ? "none" : "";
    }
  };

  const destroy = (index: number) => {
    const source = sources[index];

    if (!source || source.status === "idle") {
      return;
    }

    source.generation++;
    source.rendered?.destroy();
    source.rendered = null;
    source.box?.remove();
    source.box = null;
    source.status = "idle";
    context.budgets.get(source.name)?.release(info.id);
  };

  // Asks the next source below index that hasn't been asked yet, unless one above it already shows an ad.
  const startAfter = (index: number) => {
    const filled = best();

    if (filled !== null && filled < index) {
      return;
    }

    for (let next = index + 1; next < sources.length; next++) {
      const status = sources[next]?.status;

      if (status === "idle") {
        start(next);

        return;
      }

      if (status !== "empty") {
        return;
      }
    }
  };

  const callbacks = (index: number, source: Source): RenderCallbacks => {
    const generation = ++source.generation;
    const current = () => alive && source.generation === generation && source.status !== "idle";

    return {
      filled(height) {
        if (!current()) {
          return;
        }

        const first = source.status !== "filled";

        source.status = "filled";

        for (let lower = index + 1; lower < sources.length; lower++) {
          destroy(lower);
        }

        show();

        if (first) {
          context.emit({ type: "filled", spot: info, source: source.name, height });

          if (index === 0 && !toldFill) {
            toldFill = true;
            context.reporter.add(info.key, "f");
          }
        }
      },
      empty() {
        if (!current() || source.status === "empty") {
          return;
        }

        source.status = "empty";
        show();
        context.emit({ type: "empty", spot: info, source: source.name });
        startAfter(index);
      },
      lost() {
        if (!current()) {
          return;
        }

        source.status = "pending";
        show();
        startAfter(index);
      }
    };
  };

  const evicted = (index: number) => {
    destroy(index);
    show();
    startAfter(index);
  };

  function start(index: number): void {
    const source = sources[index];

    if (!alive || !source || source.status !== "idle") {
      return;
    }

    const budget = context.budgets.get(source.name);

    if (budget && !budget.claim(info.id, () => evicted(index), () => near && (best() ?? Infinity) > index && start(index))) {
      startAfter(index);

      return;
    }

    const box = document.createElement("div");
    const after = sources.slice(index + 1).find((other) => other.box)?.box ?? null;

    box.setAttribute("data-auto-ads-source", source.name);
    host.insertBefore(box, after);
    source.box = box;
    source.status = "pending";
    context.needScripts(source.name);
    context.emit({ type: "request", spot: info, source: source.name });

    try {
      source.rendered = source.provider.render(box, info, callbacks(index, source), context.env);
    } catch (error) {
      context.emit({ type: "error", error, spot: info, source: source.name });
      source.status = "empty";
      startAfter(index);
    }
  }

  // Once the spot is on the screen, each source gets fallbackMs to fill before the next one is asked too.
  const fallBack = () => {
    fallbackTimer = null;

    if (!alive || best() !== null) {
      return;
    }

    const next = sources.findIndex((source) => source.status === "idle");

    if (next > 0) {
      start(next);

      if (sources.some((source) => source.status === "idle")) {
        fallbackTimer = setTimeout(fallBack, fallbackMs);
      }
    }
  };

  const hold = () => {
    if (holdTimer) {
      clearTimeout(holdTimer);
    }

    holdTimer = setTimeout(() => {
      if (best() === null) {
        releaseHost(host, gap, false);
      }
    }, fallbackMs + HOLD_EXTRA_MS);
  };

  const refresh = () => {
    if (!sources.every((source) => source.provider.refreshable !== false)) {
      return;
    }

    // The spot keeps the height of the ad it had until the next one arrives, so nothing on the page moves.
    const height = host.getBoundingClientRect().height;

    context.emit({ type: "refresh", spot: info });
    sources.forEach((_, index) => destroy(index));
    show();
    reserveHost(host, gap, height);
    hold();
    start(0);
  };

  if (label) {
    host.append(label);
  }

  if (host.dataset.autoAdsReserved !== undefined) {
    hold();
  }

  // On the first screen the last source shows at once, so the visitor sees an ad straight away, and a better one takes its place when it fills.
  if (placed.firstScreen && (slot.instantFallback ?? true) && sources.length > 1) {
    start(sources.length - 1);
  }

  stops.push(
    context.near.watch(host, (isNear) => {
      near = isNear;

      for (const source of sources) {
        if (source.status !== "idle") {
          context.budgets.get(source.name)?.setNear(info.id, isNear);
        }
      }

      if (isNear && sources[0]?.status === "idle") {
        start(0);
      }
    })
  );

  stops.push(
    watchView(host, {
      isShowing: () => shown !== null,
      onReach() {
        context.reporter.add(info.key, "s");
        fallbackTimer ??= setTimeout(fallBack, fallbackMs);
      },
      onViewable() {
        context.reporter.add(info.key, "v");

        if (context.loadArm) {
          context.reporter.add(context.loadArm, "v");
        }

        context.emit({ type: "viewable", spot: info, source: shown === null ? null : (sources[shown]?.name ?? null) });
      },
      onInView: refreshMs
        ? (elapsed) => {
            inViewMs += elapsed;

            if (inViewMs >= refreshMs) {
              inViewMs = 0;
              refresh();
            }
          }
        : undefined
    })
  );

  return () => {
    alive = false;
    stops.forEach((stop) => stop());

    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
    }

    if (holdTimer) {
      clearTimeout(holdTimer);
    }

    sources.forEach((_, index) => destroy(index));
    host.remove();
  };
}
