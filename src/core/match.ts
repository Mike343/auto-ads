import type { Device, PageRule, PathPattern, Size, SlotConfig } from "../types.js";

const compiled = new Map<string, RegExp>();

function globToRegExp(glob: string): RegExp {
  let regex = compiled.get(glob);

  if (!regex) {
    const tail = glob.endsWith("/**");
    const body = (tail ? glob.slice(0, -3) : glob)
      .split("**")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*"))
      .join(".*");

    // "/blog/**" takes "/blog" itself too.
    regex = new RegExp(`^${body}${tail ? "(?:/.*)?" : "/?"}$`);
    compiled.set(glob, regex);
  }

  return regex;
}

export function pathMatches(path: string, pattern: PathPattern): boolean {
  return typeof pattern === "string" ? globToRegExp(pattern).test(path) : pattern.test(path);
}

export function pageAllowed(path: string, rule: PageRule | undefined): boolean {
  if (!rule) {
    return true;
  }

  if (rule.exclude?.some((pattern) => pathMatches(path, pattern))) {
    return false;
  }

  return !rule.include || rule.include.length === 0 || rule.include.some((pattern) => pathMatches(path, pattern));
}

export function deviceAllowed(device: Device, devices: readonly Device[] | undefined): boolean {
  return !devices || devices.length === 0 || devices.includes(device);
}

// The sizes that fit a spot of this width, best first. A slot with no sizes takes whatever the network fits to the box.
export function fitSizes(sizes: readonly Size[] | undefined, width: number, maxHeight = Infinity): Size[] {
  return (sizes ?? []).filter(([w, h]) => w <= width && h <= maxHeight);
}

// The narrowest spot a slot can take: its own minimum, else its narrowest size.
export function slotMinWidth(slot: SlotConfig): number {
  if (slot.minWidth !== undefined) {
    return slot.minWidth;
  }

  return slot.sizes && slot.sizes.length > 0 ? Math.min(...slot.sizes.map(([w]) => w)) : 0;
}

export interface SpotQuery {
  device: Device;
  path: string;
  width: number;
  firstScreen: boolean;
  // Counted from 1 at the top of the page.
  index: number;
}

// The slot a spot gets: the first in the list that takes this device, page, width and position and hasn't reached its own limit on this page.
export function matchSlot(slots: readonly SlotConfig[], query: SpotQuery, used: ReadonlyMap<string, number>): SlotConfig | null {
  for (const slot of slots) {
    const position = slot.position ?? "any";

    if (!deviceAllowed(query.device, slot.devices) || !pageAllowed(query.path, slot.pages)) {
      continue;
    }

    if ((position === "first" && !query.firstScreen) || (position === "rest" && query.firstScreen)) {
      continue;
    }

    if (query.width < slotMinWidth(slot) || (slot.maxWidth !== undefined && query.width > slot.maxWidth)) {
      continue;
    }

    if (slot.spots && slot.spots.length > 0 && !slot.spots.includes(query.index)) {
      continue;
    }

    if (slot.maxPerPage !== undefined && (used.get(slot.name) ?? 0) >= slot.maxPerPage) {
      continue;
    }

    if (slot.sizes && slot.sizes.length > 0 && fitSizes(slot.sizes, query.width, slot.maxHeight).length === 0) {
      continue;
    }

    return slot;
  }

  return null;
}
