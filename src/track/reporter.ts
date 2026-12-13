import type { EventBatch, LearnEvent } from "../types.js";

export interface Reporter {
  add: (arm: string, kind: LearnEvent) => void;
  stop: () => void;
}

const FLUSH_MS = 3000;
const MAX_BATCH = 40;

export const NO_REPORTER: Reporter = { add: () => {}, stop: () => {} };

// Sends a batch as plain text, so another origin can take it without a preflight request, and with sendBeacon so it still goes when the page closes.
export function beaconSender(url: string): (batch: EventBatch) => void {
  return (batch) => {
    const body = JSON.stringify(batch);

    if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(url, new Blob([body], { type: "text/plain" }))) {
      return;
    }

    fetch(url, { method: "POST", body, keepalive: true, credentials: "omit", headers: { "content-type": "text/plain" } }).catch(() => {});
  };
}

// Collects what happened to each spot and sends it in small batches, and whatever is left when the page is hidden.
export function createReporter(send: (batch: EventBatch) => void, site: string, template: string): Reporter {
  const queue: EventBatch["events"] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }

    while (queue.length > 0) {
      send({ site, template, events: queue.splice(0, MAX_BATCH) });
    }
  };

  const onHide = () => {
    if (document.visibilityState === "hidden") {
      flush();
    }
  };

  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", flush);

  return {
    add(arm, kind) {
      queue.push([arm, kind]);
      timer ??= setTimeout(flush, FLUSH_MS);
    },
    stop() {
      flush();
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
    }
  };
}
