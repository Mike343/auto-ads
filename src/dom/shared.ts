// Every box this library puts in a page carries this attribute.
export const AUTO_ATTR = "data-auto-ads";
export const AUTO_SELECTOR = `[${AUTO_ATTR}]`;

export const SKIPPED_TAGS = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "LINK", "META"]);

// How far two edges can be apart and still count as touching.
export const STACK_SLACK = 2;

// The room kept above and below an ad when the page leaves none of its own.
export const HOST_MARGIN_REM = 1.5;

export function rootFontSize(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

// Whether a block draws a box of its own: a border, a shadow or a background.
export function drawsBox(style: CSSStyleDeclaration): boolean {
  return parseFloat(style.borderTopWidth) > 0 || style.boxShadow !== "none" || style.backgroundImage !== "none" || !/^(transparent|rgba\(.*,\s*0\))$/.test(style.backgroundColor);
}
