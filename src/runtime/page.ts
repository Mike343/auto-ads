import { createBudget, type Budget } from "../core/budget.js";
import { loadArm, pickLoadStep, templateFor, type ArmStat } from "../core/learn.js";
import { deviceAllowed, fitSizes, matchSlot, pageAllowed, slotMinWidth } from "../core/match.js";
import { pickGaps } from "../core/plan.js";
import { resolveRules, type Rules } from "../core/rules.js";
import type { DebugOverlay, ExplainedGap } from "../debug/types.js";
import { readConsent } from "../dom/consent.js";
import { detectDevice } from "../dom/device.js";
import { existingAdTops, findGaps, type FoundGap } from "../dom/finder.js";
import { insertHost, reserveHost, setHostShowing } from "../dom/host.js";
import { loadScript, preconnect, whenIdle } from "../dom/scripts.js";
import { whenSettled } from "../dom/settle.js";
import { AUTO_SELECTOR } from "../dom/shared.js";
import type { Provider, ProviderEnv } from "../providers/types.js";
import type { Learning } from "../track/learning.js";
import { NO_REPORTER } from "../track/reporter.js";
import type { AutoAdsEvent, Device, PageInfo, ScriptConfig, SlotConfig, SpotInfo } from "../types.js";
import type { ResolvedConfig } from "./config.js";
import { createNearWatcher } from "./near.js";
import { LABEL_HEIGHT, mountSpot, type PlacedSpot } from "./spot.js";

export interface PageRuntime {
  config: ResolvedConfig;
  providers: ReadonlyMap<string, Provider>;
  learning: Learning | null;
  loadDebug: (() => Promise<DebugOverlay>) | null;
  emit: (event: AutoAdsEvent) => void;
}

let pageCount = 0;

export function debugRequested(config: ResolvedConfig): boolean {
  return config.debug === true || new URLSearchParams(location.search).get("ad_debug") === "1";
}

function scriptWanted(spec: ScriptConfig, device: Device, path: string): boolean {
  return deviceAllowed(device, spec.devices) && pageAllowed(path, spec.pages);
}

// The narrowest gap worth looking at is the narrowest any slot on this page can take.
function rulesFor(config: ResolvedConfig, slots: readonly SlotConfig[]): Rules {
  const rules = resolveRules(config.rules);

  if (config.rules?.minWidth !== undefined) {
    return rules;
  }

  const widths = slots.map(slotMinWidth).filter((width) => width > 0);

  return widths.length > 0 ? { ...rules, minWidth: Math.min(...widths) } : rules;
}

// Places the ads of the page that's showing and returns what takes them away again, for when a single page app moves on.
export function runPage(runtime: PageRuntime): () => void {
  const { config, providers, learning, emit } = runtime;
  const path = location.pathname;

  if (!pageAllowed(path, config.pages)) {
    return () => {};
  }

  const device = detectDevice(config.breakpoints);
  const slots = config.slots.filter((slot) => deviceAllowed(device, slot.devices) && pageAllowed(path, slot.pages));

  if (slots.length === 0) {
    return () => {};
  }

  const template = typeof config.template === "function" ? config.template(path) : (config.template ?? templateFor(path));
  const page: PageInfo = {
    site: config.site,
    path,
    url: location.href,
    referrer: document.referrer,
    template,
    device,
    language: navigator.language
  };
  const serial = ++pageCount;
  const used = new Set(slots.flatMap((slot) => slot.sources).filter((name) => providers.has(name)));
  const consent = readConsent(config.consent);
  const arms = learning ? learning.arms(page) : Promise.resolve(new Map<string, ArmStat>());
  const reporter = learning ? learning.reporter(page) : NO_REPORTER;
  const lazy = new Map<string, ScriptConfig[]>();
  const stops: (() => void)[] = [];
  let cancelled = false;

  const inject = (spec: ScriptConfig) => {
    consent.then((state) => {
      if (!cancelled && (!spec.consent || state.granted)) {
        loadScript(spec).catch((error: unknown) => emit({ type: "error", error }));
      }
    });
  };

  const schedule = (spec: ScriptConfig, owner: string | null) => {
    if (!scriptWanted(spec, device, path)) {
      return;
    }

    if (spec.src) {
      preconnect(spec.src);
    }

    if (spec.load === "lazy" && owner) {
      lazy.set(owner, [...(lazy.get(owner) ?? []), spec]);
    } else if (spec.load === "idle") {
      whenIdle(() => inject(spec));
    } else {
      inject(spec);
    }
  };

  config.scripts?.forEach((spec) => schedule(spec, null));

  for (const name of used) {
    providers.get(name)?.scripts?.forEach((spec) => schedule(spec, name));
  }

  const root = (config.root ? document.querySelector(config.root) : null) ?? document.body;
  const adSelector = `${AUTO_SELECTOR}, ${config.existingAds}`;

  // Everything both passes share, worked out once: the learned numbers and consent have to be in before any spot is placed.
  const setup = (async () => {
    const [learned, consentState] = await Promise.all([arms, consent]);

    if (cancelled) {
      return null;
    }

    const env: ProviderEnv = { page, consent: consentState, loadScript, emit };
    const rules = rulesFor(config, slots);
    const step = learning && learning.steps.length > 1 ? pickLoadStep(device, learning.steps, learned) : 0;
    const budgets = new Map<string, Budget>();

    for (const name of used) {
      providers.get(name)?.pageStart?.(env);

      const max = providers.get(name)?.maxPerPage;

      if (max !== undefined && max > 0) {
        budgets.set(name, createBudget(max));
      }
    }

    const near = createNearWatcher(config.nearMargin);
    const armForLoad = learning && learning.steps.length > 1 ? loadArm(device, step) : null;

    if (learning && armForLoad) {
      learning.countLoadView(reporter, page, armForLoad);
    }

    stops.push(() => near.stop());
    stops.push(() => used.forEach((name) => providers.get(name)?.pageEnd?.()));

    const context = {
      providers,
      budgets,
      env,
      reporter,
      loadArm: armForLoad,
      near,
      emit,
      needScripts(source: string) {
        lazy.get(source)?.forEach(inject);
        lazy.delete(source);
      }
    };

    return { learned, rules, step, context };
  })();

  const state: PlaceState = { used: new Map(), count: 0 };

  // One pass over the page. The first only places the spot on the opening screen, so its ad is asked for while the rest of the page is still loading. The second, once the
  // page has settled, places the rest; the first spot is on the page by then and counts toward the quota like any other ad.
  const place = async (firstScreenOnly: boolean) => {
    const shared = await setup;

    if (!shared || cancelled) {
      return;
    }

    const { learned, rules, step, context } = shared;
    const explained: ExplainedGap[] | null = !firstScreenOnly && debugRequested(config) && runtime.loadDebug ? [] : null;
    const minTop = window.scrollY;
    const gaps = findGaps(root, { device, exclude: config.exclude, adSelector });
    const chosen = pickGaps(gaps, {
      viewport: window.innerHeight,
      pageHeight: document.documentElement.scrollHeight,
      rules,
      load: step,
      minTop,
      existing: existingAdTops(root, adSelector),
      arms: learned,
      explain: explained ? (gap, verdict, score) => explained.push({ gap: gap as FoundGap, verdict, score }) : undefined
    });
    const fold = window.scrollY + window.innerHeight;
    const wanted = firstScreenOnly ? chosen.filter((gap) => gap.top < fold).slice(0, 1) : chosen;
    const placed = placeSpots(wanted, slots, { device, path, template, serial }, state);

    if (!firstScreenOnly || placed.length > 0) {
      emit({ type: "placed", spots: placed.map((spot) => spot.info), page });
    }

    placed.forEach((spot) => stops.push(mountSpot(context, spot)));

    if (explained && runtime.loadDebug) {
      runtime.loadDebug().then((draw) => {
        if (!cancelled) {
          stops.push(draw({ explained, placed: state.count, device, rules, step, minTop }));
        }
      }, () => {});
    }
  };

  const fail = (error: unknown) => emit({ type: "error", error });
  const first = place(true).catch(fail);

  const stopSettle = whenSettled(root, config.settle.quietMs, config.settle.longestMs, () => {
    first.then(() => place(false)).catch(fail);
  });

  return () => {
    cancelled = true;
    stopSettle();
    stops.splice(0).forEach((stop) => stop());
    reporter.stop();
  };
}

// What the passes of one page view share, so slot limits and spot numbers carry on from one to the next.
interface PlaceState {
  used: Map<string, number>;
  count: number;
}

interface PlaceContext {
  device: Device;
  path: string;
  template: string;
  serial: number;
}

// Gives each chosen gap a slot and an empty box. A gap no slot takes, or whose box didn't land where it should, is skipped.
function placeSpots(chosen: readonly FoundGap[], slots: readonly SlotConfig[], context: PlaceContext, state: PlaceState): PlacedSpot[] {
  const { used } = state;
  const before = state.count;
  const placed: PlacedSpot[] = [];
  const fold = window.scrollY + window.innerHeight;

  chosen.forEach((gap, k) => {
    const firstScreen = gap.top < fold;
    const slot = matchSlot(slots, { device: context.device, path: context.path, width: gap.width, firstScreen, index: before + k + 1 }, used);

    if (!slot) {
      return;
    }

    const host = insertHost(gap);

    if (!host) {
      return;
    }

    const width = host.clientWidth;
    const sizes = fitSizes(slot.sizes, width, slot.maxHeight);

    if (slot.sizes && slot.sizes.length > 0 && sizes.length === 0) {
      host.remove();

      return;
    }

    setHostShowing(host, gap, false);

    if (firstScreen) {
      const reserve = slot.reserve ?? (sizes[0] ? sizes[0][1] + (slot.label ? LABEL_HEIGHT : 0) : 0);

      if (reserve > 0) {
        reserveHost(host, gap, reserve);
      }
    }

    const info: SpotInfo = {
      id: `auto-ads-${context.serial}-${state.count + 1}`,
      index: state.count + 1,
      slot: slot.name,
      device: context.device,
      template: context.template,
      firstScreen,
      width,
      sizes,
      targeting: slot.targeting ?? {},
      key: gap.key
    };

    used.set(slot.name, (used.get(slot.name) ?? 0) + 1);
    host.dataset.autoAdsSlot = slot.name;
    state.count++;
    placed.push({ gap, host, slot, info, firstScreen });
  });

  return placed;
}
