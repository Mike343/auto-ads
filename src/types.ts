import type { ArmStat } from "./core/learn.js";
import type { Rules } from "./core/rules.js";
import type { Provider } from "./providers/types.js";

export type Device = "mobile" | "tablet" | "desktop";

export type Size = readonly [width: number, height: number];

export type PathPattern = string | RegExp;

export interface PageRule {
  // Glob patterns matched against the path: * matches within one segment, ** across segments.
  include?: PathPattern[];
  exclude?: PathPattern[];
}

export interface ScriptConfig {
  src?: string;
  // Code run as an inline script, for the stub many networks ask for before their script loads.
  inline?: string;
  id?: string;
  async?: boolean;
  defer?: boolean;
  module?: boolean;
  attributes?: Record<string, string>;
  devices?: Device[];
  pages?: PageRule;
  // eager: as soon as auto ads starts. idle: once the browser has nothing else to do. lazy: when the first ad that needs it comes near.
  load?: "eager" | "idle" | "lazy";
  // Only loads once the visitor has given consent.
  consent?: boolean;
}

export type Position = "first" | "rest" | "any";

export interface SlotConfig {
  name: string;
  // Provider names, best first. The next one is asked when the one before it has no ad.
  sources: string[];
  devices?: Device[];
  // Sizes this slot can show, best first. Only the ones that fit the spot's width are asked for.
  sizes?: Size[];
  // The tallest ad this slot takes, so a short banner spot never gets a tall rectangle.
  maxHeight?: number;
  minWidth?: number;
  maxWidth?: number;
  // first: the screen the visitor sees when the page opens. rest: anywhere below it.
  position?: Position;
  // Which ads on the page this slot can be, counted from 1 at the top.
  spots?: number[];
  pages?: PageRule;
  maxPerPage?: number;
  // The room held open on the first screen until the ad arrives. Defaults to the height of the first size that fits.
  reserve?: number;
  // How long a source gets once the spot is on the screen before the next one is asked too.
  fallbackAfterMs?: number;
  // On the first screen, shows the last source at once and lets a better one take over when it fills.
  instantFallback?: boolean;
  // Asks for a new ad after this many seconds in view. Never less than 30.
  refreshSeconds?: number;
  label?: string;
  targeting?: Record<string, string | string[]>;
}

export interface ProviderConfig {
  type: string;
  [option: string]: unknown;
}

export interface SettleConfig {
  quietMs?: number;
  longestMs?: number;
}

export interface Breakpoints {
  tablet: number;
  desktop: number;
}

export interface ConsentState {
  granted: boolean;
  gdpr?: boolean;
  tcString?: string;
  gpp?: string;
}

export type ConsentSetting = "none" | "tcf" | (() => boolean | ConsentState | Promise<boolean | ConsentState>);

export interface PageInfo {
  site: string;
  path: string;
  url: string;
  referrer: string;
  template: string;
  device: Device;
  language: string;
}

export interface LearningConfig {
  // GET {statsUrl}?site=&template=&device= returns { arms: ArmStat[] }.
  statsUrl?: string;
  // Events are POSTed here as text/plain JSON: { site, template, events: [[arm, kind], ...] }.
  eventsUrl?: string;
  load?: (page: PageInfo) => Promise<ArmStat[]>;
  send?: (batch: EventBatch) => void;
  // Ad counts tried around what the page length asks for, to learn which one earns the most ads seen per visit.
  loadSteps?: number[];
  timeoutMs?: number;
}

export type LearnEvent = "s" | "v" | "f";

export interface EventBatch {
  site: string;
  template: string;
  events: [arm: string, kind: LearnEvent][];
}

export interface SpotInfo {
  id: string;
  index: number;
  slot: string;
  device: Device;
  template: string;
  firstScreen: boolean;
  width: number;
  sizes: Size[];
  targeting: Record<string, string | string[]>;
  // The name the spot learns under.
  key: string;
}

export type AutoAdsEvent =
  | { type: "placed"; spots: SpotInfo[]; page: PageInfo }
  | { type: "request"; spot: SpotInfo; source: string }
  | { type: "filled"; spot: SpotInfo; source: string; height?: number }
  | { type: "empty"; spot: SpotInfo; source: string }
  | { type: "viewable"; spot: SpotInfo; source: string | null }
  | { type: "refresh"; spot: SpotInfo }
  | { type: "error"; error: unknown; spot?: SpotInfo; source?: string };

export interface AutoAdsConfig {
  site?: string;
  // Where the content is. Defaults to the body.
  root?: string;
  // Elements that never get an ad inside them.
  exclude?: string[];
  // Ads the page already has, which count toward the quota and keep their distance.
  existingAds?: string;
  pages?: PageRule;
  template?: string | ((path: string) => string);
  breakpoints?: Partial<Breakpoints>;
  scripts?: ScriptConfig[];
  providers?: Record<string, ProviderConfig | Provider>;
  slots: SlotConfig[];
  rules?: Partial<Rules>;
  settle?: SettleConfig;
  // How close to the screen a spot has to be before its ad is asked for, in pixels.
  nearMargin?: number;
  consent?: ConsentSetting;
  learning?: LearningConfig;
  // Places ads again when a single page app moves to another page.
  spa?: boolean;
  // Draws the debug overlay. Also turned on by ?ad_debug=1 in the address.
  debug?: boolean;
  onEvent?: (event: AutoAdsEvent) => void;
}
