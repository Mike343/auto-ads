import { armKey, shortHash } from "../core/learn.js";
import type { Gap } from "../core/plan.js";
import type { Device } from "../types.js";
import { AUTO_SELECTOR, HOST_MARGIN_REM, SKIPPED_TAGS, STACK_SLACK, drawsBox, rootFontSize } from "./shared.js";

export interface FoundGap extends Gap {
  parent: Element;
  above: Element;
  // Null for the gap after the last block of the page.
  below: Element | null;
  grid: boolean;
  spaced: boolean;
  order: string | null;
}

export interface FindOptions {
  device: Device;
  exclude: readonly string[];
  // Ads already on the page, ours included.
  adSelector: string;
}

// Containers whose children can't take a block between them, or that aren't content at all.
const CLOSED_TAGS = new Set([
  "UL", "OL", "DL", "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "SELECT", "PRE", "CODE", "A", "BUTTON", "FORM", "LABEL", "NAV", "HEADER", "FOOTER", "P",
  "H1", "H2", "H3", "H4", "H5", "H6", "FIGURE", "PICTURE", "SVG", "CANVAS", "VIDEO", "IFRAME", "DETAILS", "SUMMARY", "BLOCKQUOTE"
]);

const NO_ADS = "[data-no-ads], [aria-hidden='true'], [role='dialog'], [role='tablist'], [role='menu'], [contenteditable='true']";

const MAX_DEPTH = 8;

const TEXT_CAP = 2000;

// Controls an ad must not sit against, so a tap meant for one never lands on the ad.
const INTERACTIVE = "button, input, select, textarea, [role='button'], [role='slider'], a[rel='next'], a[rel='prev'], [aria-label*='page' i][href]";

// How close a control may come to the edge of an ad. The room kept around a showing ad counts toward it.
const BUTTON_CLEARANCE = 24;

const MEDIA = "img, video, iframe, canvas";

const MEDIA_BUFFER = 150;

const LARGE_MEDIA = 120;

const WRAPPER_DEPTH = 4;

// The least distance from the edge of a gap to a matching element in the blocks on either side of it: the bottom of those above, the top of those below.
function distanceTo(selector: string, adSelector: string, above: readonly Element[], below: readonly Element[], gapTop: number, gapBottom: number, large: boolean): number {
  let least = Infinity;

  const measure = (block: Element, side: "above" | "below") => {
    const matches = block.matches(selector) ? [block] : [...block.querySelectorAll(selector)];

    for (const element of matches) {
      if (element.closest(adSelector)) {
        continue;
      }

      const rect = element.getBoundingClientRect();

      if (rect.width === 0 || rect.height === 0 || (large && Math.min(rect.width, rect.height) < LARGE_MEDIA)) {
        continue;
      }

      least = Math.min(least, side === "above" ? gapTop - rect.bottom : rect.top - gapBottom);
    }
  };

  above.forEach((block) => measure(block, "above"));
  below.forEach((block) => measure(block, "below"));

  return least;
}

export function excluded(element: Element, exclude: readonly string[]): boolean {
  if (CLOSED_TAGS.has(element.tagName.toUpperCase()) || element.matches(NO_ADS)) {
    return true;
  }

  return exclude.some((selector) => {
    try {
      return element.matches(selector);
    } catch {
      return false;
    }
  });
}

function flows(style: CSSStyleDeclaration): boolean {
  return style.display !== "none" && style.visibility !== "hidden" && style.position !== "fixed" && style.position !== "sticky" && !/(auto|scroll)/.test(style.overflowY);
}

function path(root: Element, element: Element): string {
  const parts: string[] = [];

  for (let node: Element | null = element; node && node !== root; node = node.parentElement) {
    const index = node.parentElement ? Array.prototype.indexOf.call(node.parentElement.children, node) : 0;

    parts.push(node.id ? `#${node.id}` : `${node.tagName.toLowerCase()}${index}`);
  }

  return parts.reverse().join(">");
}

function textLength(element: Element): number {
  return Math.min(TEXT_CAP, (element.textContent ?? "").replace(/\s+/g, " ").trim().length);
}

function heading(element: Element): boolean {
  return /^H[1-6]$/.test(element.tagName.toUpperCase()) || element.getAttribute("role") === "heading";
}

interface Placed {
  element: Element;
  rect: DOMRect;
}

// Groups the children of a grid into the rows they sit in, top to bottom. A row ends where nothing above it reaches into the next one.
function gridRows(items: Placed[]): Placed[][] {
  const sorted = [...items].sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
  const rows: Placed[][] = [];
  let bottom = -Infinity;

  for (const item of sorted) {
    const current = rows.at(-1);

    if (!current || item.rect.top >= bottom - STACK_SLACK) {
      rows.push([item]);
    } else {
      current.push(item);
    }

    bottom = Math.max(bottom, item.rect.bottom);
  }

  return rows;
}

// The block whose children are the page's own blocks: root, or the one block inside it that wraps everything, a few levels down at most.
function pageStack(root: Element, options: FindOptions): Element {
  let stack = root;

  for (let depth = 0; depth < WRAPPER_DEPTH; depth++) {
    const shown = [...stack.children].filter((child) => {
      const rect = child.getBoundingClientRect();

      return !SKIPPED_TAGS.has(child.tagName.toUpperCase()) && !child.matches(options.adSelector) && rect.height > STACK_SLACK && rect.width > 0;
    });
    const only = shown[0];

    if (shown.length !== 1 || !only || excluded(only, options.exclude) || drawsBox(getComputedStyle(only))) {
      break;
    }

    stack = only;
  }

  return stack;
}

// Every place under root where a block could go between two others, read from where things are drawn rather than from the order of the markup.
export function findGaps(root: Element, options: FindOptions): FoundGap[] {
  const viewport = window.innerHeight;
  const scrollY = window.scrollY;
  const rem = rootFontSize();
  const gaps: FoundGap[] = [];
  const endOfPage = pageStack(root, options);

  const visit = (container: Element, depth: number, inBox: boolean) => {
    if (depth > MAX_DEPTH) {
      return;
    }

    const style = getComputedStyle(container);
    const grid = style.display.includes("grid");
    const flex = style.display.includes("flex");
    const flexRow = flex && !style.flexDirection.startsWith("column");
    const spaced = (grid || flex) && parseFloat(style.rowGap) > 0;
    const room = grid || spaced ? parseFloat(style.rowGap) || 0 : HOST_MARGIN_REM * rem;
    const signature = shortHash(path(root, container));
    const items: Placed[] = [];

    for (const child of container.children) {
      if (SKIPPED_TAGS.has(child.tagName.toUpperCase()) || child.matches(options.adSelector)) {
        continue;
      }

      const rect = child.getBoundingClientRect();

      if (rect.height > 0 && rect.width > 0) {
        items.push({ element: child, rect });
      }
    }

    const addGap = (above: Placed[], below: Placed[]) => {
      const bottom = Math.max(...above.map((p) => p.rect.bottom));
      const top = below.length > 0 ? Math.min(...below.map((p) => p.rect.top)) : bottom;
      const first = below.length > 0 ? below.reduce((a, b) => (b.rect.left < a.rect.left ? b : a)) : null;
      const last = above.reduce((a, b) => (b.rect.bottom > a.rect.bottom ? b : a));
      const at = (bottom + top) / 2 + scrollY;
      const width = grid ? container.getBoundingClientRect().width : Math.max(last.rect.width, first?.rect.width ?? 0);
      const aboveElements = above.map((p) => p.element);
      const belowElements = below.map((p) => p.element);

      gaps.push({
        key: armKey(options.device, signature, at, viewport),
        top: at,
        width,
        textBefore: above.reduce((sum, p) => sum + textLength(p.element), 0),
        afterHeading: heading(last.element),
        nearButton: distanceTo(INTERACTIVE, options.adSelector, aboveElements, belowElements, bottom, top, false) + room < BUTTON_CLEARANCE,
        nearMedia: distanceTo(MEDIA, options.adSelector, aboveElements, belowElements, bottom, top, true) < MEDIA_BUFFER,
        between: !inBox,
        parent: container,
        above: last.element,
        below: first?.element ?? null,
        grid,
        spaced,
        order: first && (grid || flex) ? getComputedStyle(first.element).order : null
      });
    };

    if (!flexRow && !excluded(container, options.exclude) && flows(style)) {
      const rows = grid ? gridRows(items) : [...items].sort((a, b) => a.rect.top - b.rect.top).map((item) => [item]);

      rows.slice(1).forEach((below, i) => {
        const above = rows[i] ?? [];
        const bottom = Math.max(...above.map((p) => p.rect.bottom));
        const top = Math.min(...below.map((p) => p.rect.top));

        if (above.length > 0 && top >= bottom - STACK_SLACK) {
          addGap(above, below);
        }
      });

      // The end of the content: after the last block of the page itself, or of the one block that wraps it all.
      const lastRow = rows.at(-1);

      if (container === endOfPage && rows.length > 1 && lastRow) {
        addGap(lastRow, []);
      }
    }

    for (const { element, rect } of items) {
      const childStyle = getComputedStyle(element);

      if (rect.height > viewport * 0.6 && !excluded(element, options.exclude) && flows(childStyle)) {
        visit(element, depth + 1, inBox || drawsBox(childStyle));
      }
    }
  };

  visit(root, 0, false);

  return gaps;
}

// Where the ads already on the page are. A spot can draw two boxes next to each other, so boxes this close together are one ad.
const SAME_AD = 60;

export function existingAdTops(root: Element, adSelector: string): number[] {
  const tops = [...root.querySelectorAll(adSelector)]
    .filter((element) => !element.parentElement?.closest(AUTO_SELECTOR) && element.getBoundingClientRect().height > 0)
    .map((element) => element.getBoundingClientRect().top + window.scrollY)
    .sort((a, b) => a - b);

  return tops.filter((top, index) => index === 0 || top - (tops[index - 1] ?? 0) > SAME_AD);
}
