import type { ScriptConfig } from "../types.js";

const loading = new Map<string, Promise<void>>();

function keyOf(spec: ScriptConfig): string {
  return spec.id ?? spec.src ?? spec.inline ?? "";
}

// Adds a script to the page once, however many times it's asked for. Resolves when it has loaded; an inline script runs as it goes in.
export function loadScript(spec: ScriptConfig): Promise<void> {
  const key = keyOf(spec);
  const known = loading.get(key);

  if (known) {
    return known;
  }

  const promise = new Promise<void>((resolve, reject) => {
    if (spec.src && document.querySelector(`script[src="${CSS.escape(spec.src)}"]`)) {
      resolve();

      return;
    }

    const script = document.createElement("script");

    if (spec.id) {
      script.id = spec.id;
    }

    if (spec.module) {
      script.type = "module";
    }

    for (const [name, value] of Object.entries(spec.attributes ?? {})) {
      script.setAttribute(name, value);
    }

    if (spec.src) {
      script.async = spec.async ?? true;
      script.defer = spec.defer ?? false;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`auto-ads: ${spec.src} failed to load`));
      script.src = spec.src;
    } else {
      script.textContent = spec.inline ?? "";
    }

    document.head.append(script);

    if (!spec.src) {
      resolve();
    }
  });

  loading.set(key, promise);

  return promise;
}

// Opens the connection to a script's host straight away, so the script is quicker to arrive when it's asked for.
export function preconnect(src: string): void {
  let origin: string;

  try {
    origin = new URL(src, location.href).origin;
  } catch {
    return;
  }

  if (origin === location.origin || document.querySelector(`link[rel="preconnect"][href="${CSS.escape(origin)}"]`)) {
    return;
  }

  const link = document.createElement("link");

  link.rel = "preconnect";
  link.href = origin;
  link.crossOrigin = "anonymous";
  document.head.append(link);
}

export function whenIdle(run: () => void): void {
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run, { timeout: 2000 });
  } else {
    setTimeout(run, 1);
  }
}
