export interface Rules {
  // Ads on a normal page. A page from midPage screens long gets one more.
  minAds: number;
  // Ads on a very long page.
  maxAds: number;
  // A page under shortPage screens long gets at most this many.
  shortPageAds: number;
  shortPage: number;
  midPage: number;
  longPage: number;
  // A hard cap from the site, 0 for none.
  cap: number;
  // Ads added to or taken from what the page length asks for.
  load: number;
  // The most of a page ads may take up. Chrome's Better Ads Standards allow under 30% of a mobile page.
  maxDensity: number;
  // A page too short for minAds under the density limit still gets this many.
  densityFloor: number;
  // How tall an ad box is, for the density limit.
  adHeight: number;
  // The least room between two ads, in screens.
  minSpacing: number;
  // The least room between two ads placed between the page's own boxes, in screens.
  boxSpacing: number;
  // How far down the first screen a gap has to be before it can hold an ad, so an ad never sits on the page's own heading.
  topClearance: number;
  // The room the first ad takes. A gap where all of it fits above the fold is picked over one where only its top does.
  firstAdHeight: number;
  // The narrowest gap that can hold an ad. Defaults to the narrowest the slots take.
  minWidth: number;
}

export const DEFAULT_RULES: Rules = {
  minAds: 3,
  maxAds: 5,
  shortPageAds: 2,
  shortPage: 2.5,
  midPage: 4.5,
  longPage: 9,
  cap: 0,
  load: 0,
  maxDensity: 0.28,
  densityFloor: 2,
  adHeight: 310,
  minSpacing: 0.8,
  boxSpacing: 1,
  topClearance: 0.15,
  firstAdHeight: 150,
  minWidth: 250
};

export function resolveRules(rules: Partial<Rules> | undefined): Rules {
  return { ...DEFAULT_RULES, ...rules };
}
