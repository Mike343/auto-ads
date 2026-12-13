import type { ConsentState, Device, PageInfo, Size, SpotInfo } from "../types.js";
import { renderCreative, type Creative, type CreativeOptions } from "./creative.js";
import type { Provider, ProviderEnv, RenderCallbacks } from "./types.js";

export interface ServerSpot {
  id: string;
  slot: string;
  index: number;
  sizes: Size[];
  width: number;
  firstScreen: boolean;
  targeting: Record<string, string | string[]>;
}

// What auto ads sends your ad server: one request for every spot that comes near the screen at the same time.
export interface ServerRequest {
  site: string;
  page: Pick<PageInfo, "url" | "path" | "referrer" | "template" | "language">;
  device: { type: Device; width: number; height: number; pixelRatio: number };
  consent: { gdpr?: boolean; tcString?: string; gpp?: string; granted: boolean };
  user?: { key: string };
  targeting: Record<string, string | string[]>;
  spots: ServerSpot[];
  // Ads already on this page, so the server can skip showing the same one twice.
  exclude: string[];
}

export interface ServerAd extends Creative {
  spot: string;
}

// What auto ads expects back. ads can be a list, each naming its spot, or an object keyed by spot id. A spot with no ad is left out or null.
export interface ServerResponse {
  ads: ServerAd[] | Record<string, Creative | null>;
}

export interface ServerOptions extends CreativeOptions {
  endpoint: string;
  method?: "POST" | "GET";
  timeoutMs?: number;
  // Cookies on the decision request. Off by default; send a user key instead.
  credentials?: RequestCredentials;
  headers?: Record<string, string>;
  targeting?: Record<string, string | string[]>;
  // Sends a random id kept on this site, for frequency caps. Only sent once the visitor has given consent.
  userKey?: boolean;
  // How long to collect spots before asking, so spots that come near together go in one request.
  batchMs?: number;
  // Turns the request into another system's format. With these two, any ad server with an HTTP API works.
  mapRequest?: (request: ServerRequest, options: ServerOptions) => { url: string; init: RequestInit };
  mapResponse?: (body: unknown, request: ServerRequest) => ServerAd[];
}

interface Pending {
  spot: SpotInfo;
  container: HTMLElement;
  done: RenderCallbacks;
  cancelled: boolean;
  stop: (() => void) | null;
}

const USER_KEY = "auto-ads-uid";
const DEFAULT_TIMEOUT_MS = 1500;

function userKey(): string | undefined {
  try {
    let key = localStorage.getItem(USER_KEY);

    if (!key) {
      key = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(USER_KEY, key);
    }

    return key;
  } catch {
    return undefined;
  }
}

export function buildRequest(env: ProviderEnv, spots: readonly SpotInfo[], options: ServerOptions, exclude: readonly string[]): ServerRequest {
  const consent: ConsentState = env.consent;
  const key = options.userKey && consent.granted ? userKey() : undefined;

  return {
    site: env.page.site,
    page: { url: env.page.url, path: env.page.path, referrer: env.page.referrer, template: env.page.template, language: env.page.language },
    device: { type: env.page.device, width: window.innerWidth, height: window.innerHeight, pixelRatio: window.devicePixelRatio || 1 },
    consent: { granted: consent.granted, gdpr: consent.gdpr, tcString: consent.tcString, gpp: consent.gpp },
    ...(key ? { user: { key } } : {}),
    targeting: options.targeting ?? {},
    spots: spots.map((spot) => ({ id: spot.id, slot: spot.slot, index: spot.index, sizes: spot.sizes, width: spot.width, firstScreen: spot.firstScreen, targeting: spot.targeting })),
    exclude: [...exclude]
  };
}

export function readResponse(body: unknown): ServerAd[] {
  const ads = (body as Partial<ServerResponse> | null)?.ads;

  if (Array.isArray(ads)) {
    return ads.filter((ad): ad is ServerAd => typeof ad?.spot === "string" && typeof ad.type === "string");
  }

  if (ads && typeof ads === "object") {
    return Object.entries(ads).flatMap(([spot, ad]) => (ad && typeof ad.type === "string" ? [{ ...ad, spot }] : []));
  }

  return [];
}

function defaultRequest(request: ServerRequest, options: ServerOptions): { url: string; init: RequestInit } {
  const headers = { ...options.headers };

  if (options.method === "GET") {
    const url = new URL(options.endpoint, location.href);

    url.searchParams.set("request", JSON.stringify(request));

    return { url: url.toString(), init: { method: "GET", headers } };
  }

  return { url: options.endpoint, init: { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(request) } };
}

// Your own ad server, or any other one with an HTTP API. Spots that come near together go in one request, a slow answer is given up on after timeoutMs, and each ad's
// impression, viewable and click pixels are fired the way the IAB counts them.
export function server(options: ServerOptions): Provider {
  let queue: Pending[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let env: ProviderEnv | null = null;
  let shown = new Set<string>();
  let controllers = new Set<AbortController>();

  const flush = async () => {
    timer = null;

    const batch = queue.filter((pending) => !pending.cancelled);

    queue = [];

    if (batch.length === 0 || !env) {
      return;
    }

    const request = buildRequest(env, batch.map((pending) => pending.spot), options, [...shown]);
    const { url, init } = (options.mapRequest ?? defaultRequest)(request, options);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    let ads: ServerAd[] = [];

    controllers.add(controller);

    try {
      const response = await fetch(url, { credentials: options.credentials ?? "omit", ...init, signal: controller.signal });

      if (response.ok && response.status !== 204) {
        const body: unknown = await response.json();

        ads = options.mapResponse ? options.mapResponse(body, request) : readResponse(body);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        env?.emit({ type: "error", error, source: "server" });
      }
    } finally {
      clearTimeout(timeout);
      controllers.delete(controller);
    }

    for (const pending of batch) {
      const ad = ads.find((candidate) => candidate.spot === pending.spot.id);

      if (pending.cancelled) {
        continue;
      }

      if (!ad) {
        pending.done.empty();

        continue;
      }

      if (ad.id) {
        shown.add(ad.id);
      }

      pending.stop = renderCreative(pending.container, ad, options, pending.done);
    }
  };

  return {
    refreshable: true,
    pageStart(next) {
      env = next;
      shown = new Set();
    },
    pageEnd() {
      controllers.forEach((controller) => controller.abort());
      controllers = new Set();
      queue = [];
      env = null;
    },
    render(container, spot, done, current) {
      const pending: Pending = { spot, container, done, cancelled: false, stop: null };

      env ??= current;
      queue.push(pending);
      timer ??= setTimeout(flush, options.batchMs ?? 0);

      return {
        destroy() {
          pending.cancelled = true;
          pending.stop?.();
        }
      };
    }
  };
}
