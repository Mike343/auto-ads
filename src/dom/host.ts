import type { FoundGap } from "./finder.js";
import { AUTO_ATTR, HOST_MARGIN_REM, SKIPPED_TAGS, STACK_SLACK, rootFontSize } from "./shared.js";

type HostGap = Pick<FoundGap, "spaced" | "grid" | "parent">;

const MIN_SECTION_GAP_REM = 0.75;
const MAX_HOST_MARGIN_REM = 3;

// The least padding, both sides together, that marks a block as the page's container.
const MIN_PAGE_PADDING = 16;

const BAND_DEPTH = 5;

const PAINTED_TAGS = new Set(["IMG", "SVG", "VIDEO", "CANVAS", "IFRAME", "INPUT", "BUTTON", "SELECT", "TEXTAREA", "HR", "PICTURE"]);

interface ContentBox {
  left: number;
  width: number;
}

// Puts an empty box for an ad into a gap and checks it landed between the two blocks it was meant for, which a reordered grid or flex box can prevent. Returns null and
// leaves the page as it was when it didn't.
export function insertHost(gap: FoundGap): HTMLElement | null {
  if (!gap.parent.isConnected || (gap.below ? gap.below.parentElement !== gap.parent : gap.above.parentElement !== gap.parent)) {
    return null;
  }

  const host = document.createElement("div");

  host.setAttribute(AUTO_ATTR, "");
  host.style.width = "100%";
  host.style.contain = "layout style";

  if (gap.grid) {
    host.style.gridColumn = "1 / -1";
  }

  if (gap.order !== null && gap.order !== "0") {
    host.style.order = gap.order;
  }

  // The room the page leaves between the two blocks, measured before the box is in so its own margins don't count.
  const pageGap = gap.grid || gap.spaced ? null : sectionGap(gap);

  gap.parent.insertBefore(host, gap.below);
  keepToPageContent(host, gap);

  const box = host.getBoundingClientRect();
  const above = gap.above.getBoundingClientRect();
  const below = gap.below?.getBoundingClientRect() ?? null;

  if (box.top < above.bottom - STACK_SLACK || (below && box.bottom > below.top + STACK_SLACK)) {
    host.remove();

    return null;
  }

  if (pageGap !== null) {
    const rem = rootFontSize();
    const aboveEdge = shownEdge(gap.above, "bottom", above);
    const belowEdge = gap.below && below ? shownEdge(gap.below, "top", below) : null;
    // The ad gets the same room on each side as the page already left between these two blocks, so it reads as one more section.
    const room = pageGap >= MIN_SECTION_GAP_REM * rem ? Math.min(pageGap, MAX_HOST_MARGIN_REM * rem) : HOST_MARGIN_REM * rem;

    host.dataset.autoAdsMarginTop = `${Math.max(0, room - (above.bottom - aboveEdge))}px`;
    host.dataset.autoAdsMarginBottom = `${Math.max(0, belowEdge !== null && below ? room - (belowEdge - below.top) : room)}px`;
  }

  return host;
}

// A box placed in a parent that runs the whole width of the window keeps to the width of the content next to it and sits where that content sits. A grid's neighbors are
// single cells, so a box across a grid keeps the grid's width.
function keepToPageContent(host: HTMLElement, gap: FoundGap): void {
  const box = host.getBoundingClientRect();

  if (gap.grid || box.width < document.documentElement.clientWidth - STACK_SLACK) {
    return;
  }

  const content = [gap.below, gap.above]
    .map((block) => (block ? pageContent(block) : null))
    .filter((found): found is ContentBox => found !== null && found.width > 0)
    .sort((a, b) => b.width - a.width)[0];

  if (!content || content.width >= box.width - STACK_SLACK) {
    return;
  }

  const left = content.left - box.left;
  const right = box.right - (content.left + content.width);

  host.style.maxWidth = `${content.width}px`;

  if (Math.abs(left - right) <= STACK_SLACK * 2) {
    host.style.marginLeft = "auto";
    host.style.marginRight = "auto";
  } else {
    host.style.marginLeft = `${Math.max(0, left)}px`;
  }
}

function withoutPadding(element: Element): ContentBox {
  const rect = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  const paddingLeft = parseFloat(style.paddingLeft) || 0;

  return { left: rect.left + paddingLeft, width: rect.width - paddingLeft - (parseFloat(style.paddingRight) || 0) };
}

// The content of a block without its padding. For a block that spans the whole window: the first block, following the widest child down, that's narrower than the window
// or keeps padding at its sides.
function pageContent(block: Element): ContentBox | null {
  const full = document.documentElement.clientWidth - STACK_SLACK;
  let node = block;

  if (node.getBoundingClientRect().width < full) {
    return withoutPadding(node);
  }

  for (let depth = 0; depth < BAND_DEPTH; depth++) {
    const style = getComputedStyle(node);
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);

    if (padding >= MIN_PAGE_PADDING) {
      return withoutPadding(node);
    }

    const widest = [...node.children]
      .filter((child) => !SKIPPED_TAGS.has(child.tagName.toUpperCase()))
      .map((child) => ({ child, width: child.getBoundingClientRect().width }))
      .sort((a, b) => b.width - a.width)[0];

    if (!widest || widest.width === 0) {
      return null;
    }

    if (widest.width < full) {
      return withoutPadding(widest.child);
    }

    node = widest.child;
  }

  return null;
}

// Where the content of a block starts or ends: text, a picture or a box with a background, border or shadow. The space a block keeps inside itself counts toward the room
// around an ad, so an ad next to a padded section doesn't get twice the spacing. A block that skips drawing while off the screen (content-visibility) has no content to
// measure, so its own edge counts.
function shownEdge(element: Element, side: "top" | "bottom", rect: DOMRect): number {
  const visibility = getComputedStyle(element).contentVisibility;

  return !visibility || visibility === "visible" ? (contentEdge(element, side) ?? rect[side]) : rect[side];
}

// The visible room between two blocks. After the last block, the room the page kept below its content is what separates it from what follows.
function sectionGap(gap: FoundGap): number {
  const above = gap.above.getBoundingClientRect();
  const aboveEdge = shownEdge(gap.above, "bottom", above);

  if (!gap.below) {
    return above.bottom - aboveEdge;
  }

  return shownEdge(gap.below, "top", gap.below.getBoundingClientRect()) - aboveEdge;
}

function contentEdge(element: Element, side: "top" | "bottom"): number | null {
  const rect = element.getBoundingClientRect();

  if (rect.height === 0 || rect.width === 0) {
    return null;
  }

  const style = getComputedStyle(element);

  if (style.visibility === "hidden" || style.opacity === "0") {
    return null;
  }

  const border = side === "top" ? style.borderTopWidth : style.borderBottomWidth;
  const painted =
    PAINTED_TAGS.has(element.tagName.toUpperCase()) ||
    parseFloat(border) > 0 ||
    style.boxShadow !== "none" ||
    style.backgroundImage !== "none" ||
    !/^(transparent|rgba\(.*,\s*0\))$/.test(style.backgroundColor);

  if (painted) {
    return side === "top" ? rect.top : rect.bottom;
  }

  let edge: number | null = null;
  const better = (value: number) => edge === null || (side === "top" ? value < edge : value > edge);

  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      const range = document.createRange();

      range.selectNodeContents(node);

      const box = range.getBoundingClientRect();

      if (box.height > 0 && better(side === "top" ? box.top : box.bottom)) {
        edge = side === "top" ? box.top : box.bottom;
      }
    } else if (node instanceof Element && !SKIPPED_TAGS.has(node.tagName.toUpperCase())) {
      const box = node.getBoundingClientRect();

      if (edge !== null && !better(side === "top" ? box.top : box.bottom)) {
        continue;
      }

      const inner = contentEdge(node, side);

      if (inner !== null && better(inner)) {
        edge = inner;
      }
    }
  }

  return edge;
}

// The room a box takes while it shows an ad, and as little as can be while it doesn't. In a flex box with a gap between its children an empty box pulls itself up by that
// gap. A grid can't be pulled up that way (its rows never go below 0 and a negative margin only stretches the box), so an empty box in a grid leaves one gap.
export function setHostShowing(host: HTMLElement, gap: HostGap, isShowing: boolean): void {
  const showing = isShowing || host.dataset.autoAdsReserved !== undefined;

  if (gap.grid) {
    host.style.alignSelf = "start";

    return;
  }

  if (gap.spaced) {
    host.style.marginTop = showing ? "" : `-${getComputedStyle(gap.parent).rowGap}`;

    return;
  }

  host.style.marginTop = showing ? (host.dataset.autoAdsMarginTop ?? `${HOST_MARGIN_REM}rem`) : "";
  host.style.marginBottom = showing ? (host.dataset.autoAdsMarginBottom ?? `${HOST_MARGIN_REM}rem`) : "";
}

// Holds a spot open at the height of the ad it will most likely show, so the page doesn't move when the ad arrives. Used on the screen the reader is looking at; spots
// further down open where nobody sees the page move. The room goes as soon as something shows, so a shorter ad isn't left with empty space around it.
export function reserveHost(host: HTMLElement, gap: HostGap, height: number): void {
  host.dataset.autoAdsReserved = "";
  host.style.minHeight = `${height}px`;
  host.style.display = "grid";
  host.style.alignContent = "center";
  setHostShowing(host, gap, false);
}

export function releaseHost(host: HTMLElement, gap: HostGap, showing: boolean): void {
  if (host.dataset.autoAdsReserved === undefined) {
    return;
  }

  delete host.dataset.autoAdsReserved;
  host.style.minHeight = "";
  host.style.display = "";
  host.style.alignContent = "";
  setHostShowing(host, gap, showing);
}

const LAYOUT_BREAKPOINTS = [640, 768, 1024, 1280, 1536];

// Which layout the page is in. Spots placed for one layout are placed again when the page moves to another, because a grid's order and columns change.
export function layoutBucket(width: number, breakpoints: readonly number[] = LAYOUT_BREAKPOINTS): number {
  return breakpoints.filter((breakpoint) => width >= breakpoint).length;
}
