import type { ScriptConfig, SpotInfo } from "../types.js";
import { runScripts } from "./creative.js";
import { titleFrames, watchFill, type FillState } from "./fill.js";
import type { Provider } from "./types.js";

export interface TagOptions {
  // The ad tag a network gives you. {id}, {width}, {height}, {slot} and {index} are filled in per spot; width and height are the first size that fits.
  html: string;
  scripts?: ScriptConfig[];
  maxPerPage?: number;
  refreshable?: boolean;
  // Whether the network has said anything about this spot yet, for networks that expose it.
  state?: (spot: SpotInfo, container: HTMLElement) => FillState;
}

function escape(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function fillTemplate(html: string, spot: SpotInfo, id: string): string {
  const [width, height] = spot.sizes[0] ?? [spot.width, 0];
  const values: Record<string, string> = { id, width: String(width), height: String(height), slot: spot.slot, index: String(spot.index) };

  return html.replace(/\{(id|width|height|slot|index)\}/g, (_, name: string) => escape(values[name] ?? ""));
}

// Any network that gives you a snippet of HTML and script to paste where the ad goes. The snippet is put in each spot and its scripts run; an ad counts as there once a
// frame or picture of ad size shows up in it.
export function tag(options: TagOptions): Provider {
  return {
    scripts: options.scripts,
    maxPerPage: options.maxPerPage,
    refreshable: options.refreshable ?? false,
    render(container, spot, done) {
      const id = `${spot.id}-tag`;

      container.innerHTML = fillTemplate(options.html, spot, id);
      runScripts(container);

      const stops = [titleFrames(container), watchFill(container, done, options.state ? () => options.state?.(spot, container) : undefined)];

      return {
        destroy() {
          stops.forEach((stop) => stop());
          container.replaceChildren();
        }
      };
    }
  };
}
