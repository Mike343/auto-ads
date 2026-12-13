import type { ConsentSetting, ConsentState } from "../types.js";

interface TcData {
  gdprApplies?: boolean;
  tcString?: string;
  eventStatus?: string;
  listenerId?: number;
  purpose?: { consents?: Record<string, boolean> };
}

type TcfApi = (command: string, version: number, callback: (data: TcData, success: boolean) => void, parameter?: unknown) => void;

interface ConsentWindow extends Window {
  __tcfapi?: TcfApi;
}

// How long to wait for a consent tool to show up before deciding the page doesn't have one.
const CMP_WAIT_MS = 1500;

function fromTcf(api: TcfApi): Promise<ConsentState> {
  return new Promise((resolve) => {
    api("addEventListener", 2, (data, success) => {
      if (!success) {
        resolve({ granted: false });

        return;
      }

      if (data.gdprApplies === false) {
        resolve({ granted: true, gdpr: false });

        return;
      }

      if (data.eventStatus !== "tcloaded" && data.eventStatus !== "useractioncomplete") {
        return;
      }

      if (data.listenerId !== undefined) {
        api("removeEventListener", 2, () => {}, data.listenerId);
      }

      // Purpose 1 is storing and reading information on the device, which every ad network needs for anything personal.
      resolve({ granted: data.purpose?.consents?.["1"] === true, gdpr: true, tcString: data.tcString });
    });
  });
}

function waitForTcf(): Promise<TcfApi | null> {
  const found = (window as ConsentWindow).__tcfapi;

  if (found) {
    return Promise.resolve(found);
  }

  return new Promise((resolve) => {
    const started = Date.now();
    const timer = setInterval(() => {
      const api = (window as ConsentWindow).__tcfapi;

      if (api || Date.now() - started > CMP_WAIT_MS) {
        clearInterval(timer);
        resolve(api ?? null);
      }
    }, 50);
  });
}

// What the visitor agreed to. With "tcf" it waits for the page's IAB consent tool, and a page without one is taken as not needing it.
export async function readConsent(setting: ConsentSetting | undefined): Promise<ConsentState> {
  if (!setting || setting === "none") {
    return { granted: true };
  }

  if (setting === "tcf") {
    const api = await waitForTcf();

    return api ? fromTcf(api) : { granted: true };
  }

  try {
    const result = await setting();

    return typeof result === "boolean" ? { granted: result } : result;
  } catch {
    return { granted: false };
  }
}
