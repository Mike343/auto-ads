import type { Breakpoints, Device } from "../types.js";

export const DEFAULT_BREAKPOINTS: Breakpoints = { tablet: 768, desktop: 1024 };

// The device by the width of the window, read through matchMedia so it agrees with the page's own CSS breakpoints.
export function detectDevice(breakpoints: Breakpoints = DEFAULT_BREAKPOINTS): Device {
  if (window.matchMedia(`(min-width: ${breakpoints.desktop}px)`).matches) {
    return "desktop";
  }

  return window.matchMedia(`(min-width: ${breakpoints.tablet}px)`).matches ? "tablet" : "mobile";
}
