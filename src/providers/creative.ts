import { watchView } from "../track/view.js";
import type { RenderCallbacks } from "./types.js";

export interface Trackers {
  // Fired when the ad starts to render, the IAB's begin to render count.
  impression?: string[];
  // Fired once the ad has been in view long enough to count as seen.
  viewable?: string[];
  // Fired on a click, on top of the ad's own click address.
  click?: string[];
}

export interface Creative {
  id?: string;
  type: "html" | "image" | "iframe";
  html?: string;
  src?: string;
  href?: string;
  alt?: string;
  width?: number;
  height?: number;
  // Opens the ad's address in a new tab. On by default.
  newTab?: boolean;
  trackers?: Trackers;
}

export interface CreativeOptions {
  // sandbox runs HTML ads in a frame that can't reach the page, which is what you want for anything an advertiser wrote. inline is for HTML you trust.
  htmlMode?: "sandbox" | "inline";
  // Sent with tracking pixels. Ad servers that count unique views by cookie need "include".
  trackerCredentials?: RequestCredentials;
}

// The message a frame sends with its height, so a frame ad can size itself.
export const HEIGHT_MESSAGE = "auto-ads:height";

const SANDBOX = "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation";

const MAX_FRAME_HEIGHT = 1200;

// Common cache busting macros, so a pixel is never served from a cache.
export function expandMacros(url: string): string {
  const buster = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;

  return url.replace(/\{cachebuster\}|\[timestamp\]|%%CACHEBUSTER%%|\[cachebuster\]/gi, buster);
}

export function firePixels(urls: readonly string[] | undefined, credentials: RequestCredentials = "include"): void {
  for (const url of urls ?? []) {
    fetch(expandMacros(url), { mode: "no-cors", keepalive: true, credentials, cache: "no-store" }).catch(() => {});
  }
}

// A sandboxed frame has an opaque origin, so its height is posted out by a small script added to the ad.
function sizedDocument(html: string): string {
  const reporter = `<script>(function(){function s(){parent.postMessage({type:"${HEIGHT_MESSAGE}",height:Math.ceil(document.documentElement.getBoundingClientRect().height)},"*")}addEventListener("load",s);if(typeof ResizeObserver==="function"){new ResizeObserver(s).observe(document.documentElement)}s()})()</script>`;

  return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;padding:0;overflow:hidden}</style></head><body>${html}${reporter}</body></html>`;
}

// Scripts put in with innerHTML don't run, so each one is swapped for a fresh copy that does.
export function runScripts(container: HTMLElement): void {
  for (const old of container.querySelectorAll("script")) {
    const fresh = document.createElement("script");

    for (const attribute of old.attributes) {
      fresh.setAttribute(attribute.name, attribute.value);
    }

    fresh.textContent = old.textContent;
    old.replaceWith(fresh);
  }
}

function frameFor(creative: Creative): HTMLIFrameElement {
  const frame = document.createElement("iframe");

  frame.title = "Advertisement";
  frame.setAttribute("scrolling", "no");
  frame.style.cssText = `display:block;border:0;overflow:hidden;margin:0 auto;max-width:100%;width:${creative.width ? `${creative.width}px` : "100%"};height:${creative.height ?? 0}px`;

  return frame;
}

// Draws one creative into a box and tells the spot when it's showing. Returns what takes it away again.
export function renderCreative(box: HTMLElement, creative: Creative, options: CreativeOptions, done: RenderCallbacks): () => void {
  const credentials = options.trackerCredentials ?? "include";
  const stops: (() => void)[] = [];
  let shown = false;
  let element: HTMLElement;

  const show = (height?: number) => {
    if (!shown) {
      shown = true;
      firePixels(creative.trackers?.impression, credentials);
    }

    done.filled(height);
  };

  const onClick = () => firePixels(creative.trackers?.click, credentials);

  if (creative.type === "image" && creative.src) {
    const image = document.createElement("img");

    image.src = creative.src;
    image.alt = creative.alt ?? "Advertisement";
    image.decoding = "async";
    image.style.cssText = "display:block;max-width:100%;height:auto;margin:0 auto";

    if (creative.width && creative.height) {
      image.width = creative.width;
      image.height = creative.height;
    }

    image.onload = () => show(image.getBoundingClientRect().height);
    image.onerror = () => done.empty();

    if (creative.href) {
      const link = document.createElement("a");

      link.href = creative.href;
      link.rel = "sponsored noopener";

      if (creative.newTab !== false) {
        link.target = "_blank";
      }

      link.style.display = "block";
      link.append(image);
      link.addEventListener("click", onClick);
      element = link;
    } else {
      element = image;
    }
  } else if (creative.type === "iframe" || (creative.type === "html" && options.htmlMode !== "inline")) {
    const frame = frameFor(creative);
    const sized = creative.height !== undefined && creative.height > 0;

    if (creative.type === "iframe") {
      frame.src = creative.src ?? "about:blank";
    } else {
      frame.setAttribute("sandbox", SANDBOX);
      frame.srcdoc = sizedDocument(creative.html ?? "");
    }

    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.data?.type !== HEIGHT_MESSAGE) {
        return;
      }

      const height = Math.max(0, Math.min(MAX_FRAME_HEIGHT, Number(event.data.height) || 0));

      frame.style.height = `${height}px`;

      if (height > 0) {
        show(height);
      } else if (!shown) {
        done.empty();
      }
    };

    window.addEventListener("message", onMessage);
    stops.push(() => window.removeEventListener("message", onMessage));

    if (sized) {
      frame.addEventListener("load", () => show(creative.height), { once: true });
    }

    element = frame;
  } else if (creative.type === "html") {
    const wrapper = document.createElement("div");

    wrapper.innerHTML = creative.html ?? "";
    wrapper.addEventListener("click", onClick);
    element = wrapper;
    requestAnimationFrame(() => {
      runScripts(wrapper);

      const height = wrapper.getBoundingClientRect().height;

      if (height > 0) {
        show(height);
      } else {
        done.empty();
      }
    });
  } else {
    done.empty();

    return () => {};
  }

  box.append(element);

  if (creative.trackers?.viewable?.length) {
    stops.push(watchView(element, { isShowing: () => shown, onViewable: () => firePixels(creative.trackers?.viewable, credentials) }));
  }

  return () => {
    stops.forEach((stop) => stop());
    element.remove();
  };
}
