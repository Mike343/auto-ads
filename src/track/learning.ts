import type { ArmStat } from "../core/learn.js";
import type { LearningConfig, PageInfo } from "../types.js";
import { NO_REPORTER, beaconSender, createReporter, type Reporter } from "./reporter.js";

const DEFAULT_TIMEOUT_MS = 800;

export interface Learning {
  steps: number[];
  arms: (page: PageInfo) => Promise<Map<string, ArmStat>>;
  reporter: (page: PageInfo) => Reporter;
  countLoadView: (reporter: Reporter, page: PageInfo, arm: string) => void;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}

async function fetchArms(url: string, page: PageInfo): Promise<ArmStat[]> {
  const address = new URL(url, location.href);

  address.searchParams.set("site", page.site);
  address.searchParams.set("template", page.template);
  address.searchParams.set("device", page.device);

  const response = await fetch(address, { credentials: "omit" });

  if (!response.ok) {
    return [];
  }

  const body = (await response.json()) as ArmStat[] | { arms?: ArmStat[] };

  return Array.isArray(body) ? body : (body.arms ?? []);
}

const VISIT_KEY = "auto-ads-visit";
const VISIT_GAP_MS = 30 * 60 * 1000;

interface VisitRecord {
  site: string;
  template: string;
  arm: string;
  page: string;
  at: number;
}

// Learning which spots earn the most needs somewhere to keep what was seen. Without statsUrl or load, the rules alone place the ads.
export function createLearning(config: LearningConfig | undefined): Learning | null {
  if (!config || (!config.statsUrl && !config.load && !config.eventsUrl && !config.send)) {
    return null;
  }

  const timeout = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const send = config.send ?? (config.eventsUrl ? beaconSender(config.eventsUrl) : null);
  const load = config.load ?? (config.statsUrl ? (page: PageInfo) => fetchArms(config.statsUrl as string, page) : null);

  const reporterFor = (site: string, template: string) => (send ? createReporter(send, site, template) : NO_REPORTER);

  return {
    steps: config.loadSteps && config.loadSteps.length > 0 ? config.loadSteps : [0],
    async arms(page) {
      const list = load ? await withTimeout(load(page), timeout, []) : [];

      return new Map(list.map((stat) => [stat.arm, stat]));
    },
    reporter(page) {
      return reporterFor(page.site, page.template);
    },
    // Counts this page view toward its load arm, and the last one toward going on to another page, which is how a load step learns what it does to the length of a visit.
    // Placing again on the same page counts nothing new.
    countLoadView(reporter, page, arm) {
      const here = location.pathname + location.search;
      let last: VisitRecord | null = null;

      try {
        last = JSON.parse(sessionStorage.getItem(VISIT_KEY) ?? "null") as VisitRecord | null;
      } catch {
        last = null;
      }

      const recent = last !== null && last.site === page.site && Date.now() - last.at < VISIT_GAP_MS;

      if (recent && last?.page === here) {
        return;
      }

      if (recent && last) {
        if (last.template === page.template) {
          reporter.add(last.arm, "f");
        } else {
          const other = reporterFor(page.site, last.template);

          other.add(last.arm, "f");
          other.stop();
        }
      }

      try {
        sessionStorage.setItem(VISIT_KEY, JSON.stringify({ site: page.site, template: page.template, arm, page: here, at: Date.now() } satisfies VisitRecord));
      } catch {
        return;
      }

      reporter.add(arm, "s");
    }
  };
}
