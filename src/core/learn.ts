import type { Device } from "../types.js";

export interface ArmStat {
  arm: string;
  shown: number;
  viewable: number;
  filled: number;
}

const LONGEST_SCREEN = 12;

export function deviceCode(device: Device): string {
  return device[0] ?? "d";
}

// The name a gap learns under: the device, the container it sits in and which screen of the page it is on. The same spot on two pages of one kind is the same arm.
export function armKey(device: Device, container: string, top: number, viewport: number): string {
  const screen = viewport > 0 ? Math.min(LONGEST_SCREEN, Math.max(0, Math.floor(top / viewport))) : 0;

  return `${deviceCode(device)}:${container}:${screen}`;
}

// The arm a load step learns under. Shown counts page views, Viewable the ads seen on them and Filled the views that went on to another page.
export function loadArm(device: Device, step: number): string {
  return `${deviceCode(device)}:load:${step + 1}`;
}

export function shortHash(text: string): string {
  let hash = 5381;

  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }

  return (hash >>> 0).toString(36);
}

// The kind of page a path is, which is what arms learn per: "/" is home, "/help" is help and every page below it is help/*.
export function templateFor(path: string): string {
  const parts = (path.split(/[?#]/)[0] ?? "").split("/").filter(Boolean);
  const head = parts[0];

  if (!head) {
    return "home";
  }

  const first = head.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) || "page";

  return parts.length === 1 ? first : `${first}/*`;
}

function gammaSample(shape: number, random: () => number): number {
  if (shape < 1) {
    return gammaSample(shape + 1, random) * Math.pow(Math.max(random(), Number.EPSILON), 1 / shape);
  }

  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);

  for (;;) {
    let x = 0;
    let v = 0;

    do {
      const u1 = Math.max(random(), Number.EPSILON);
      const u2 = random();

      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);

    v = v * v * v;

    const u = Math.max(random(), Number.EPSILON);

    if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) {
      return d * v;
    }
  }
}

export function betaSample(successes: number, failures: number, random: () => number): number {
  const a = gammaSample(1 + Math.max(0, successes), random);
  const b = gammaSample(1 + Math.max(0, failures), random);

  return a / (a + b);
}

// A draw from what an arm has earned: how often an ad there was seen, raised by how often the network filled it. An arm with no history draws anything, which is how new
// spots get tried.
export function learnedScore(stat: ArmStat | undefined, random: () => number): number {
  const shown = stat?.shown ?? 0;
  const viewable = Math.min(stat?.viewable ?? 0, shown);
  const filled = Math.min(stat?.filled ?? 0, shown);
  const seen = betaSample(viewable, shown - viewable, random);
  const fill = betaSample(filled, shown - filled, random);

  return seen * (0.5 + 0.5 * fill);
}

// Picks the load step for this view by drawing what each one has earned: seen ads per page view, times the pages a visit lasts (1 / (1 - the chance of going on)).
export function pickLoadStep(device: Device, steps: readonly number[], arms: ReadonlyMap<string, ArmStat>, random: () => number = Math.random): number {
  let best = steps[0] ?? 0;
  let bestValue = -1;

  for (const step of steps) {
    const stat = arms.get(loadArm(device, step));
    const views = stat?.shown ?? 0;
    const wentOn = Math.min(stat?.filled ?? 0, views);
    const seenRate = gammaSample(1 + (stat?.viewable ?? 0), random) / (1 + views);
    const goesOn = betaSample(wentOn, views - wentOn, random);
    const value = seenRate / (1 - Math.min(goesOn, 0.95));

    if (value > bestValue) {
      best = step;
      bestValue = value;
    }
  }

  return best;
}
