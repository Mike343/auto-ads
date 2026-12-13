import { adQuota, densityCap, planScreen, type GapVerdict } from "../core/plan.js";
import { AUTO_SELECTOR } from "../dom/shared.js";
import type { DebugInfo } from "./types.js";

export type { DebugInfo, DebugOverlay, ExplainedGap } from "./types.js";

const COLORS: Record<GapVerdict, string> = {
  chosen: "#16a34a",
  "not needed": "#2563eb",
  "too close to an ad": "#d97706",
  narrow: "#dc2626",
  "after heading": "#dc2626",
  "top of page": "#dc2626",
  "next to a button": "#dc2626",
  "above the reader": "#dc2626"
};

function element(tag: string, style: string, text = ""): HTMLElement {
  const node = document.createElement(tag);

  node.style.cssText = style;
  node.textContent = text;

  return node;
}

// The ?ad_debug=1 overlay: a line across every gap the page was searched for, colored by what became of it, and a panel with how the ad count was worked out. Nothing in
// it takes clicks.
export function drawDebug(info: DebugInfo): () => void {
  const layer = element("div", "position:absolute;left:0;top:0;width:100%;height:0;pointer-events:none;z-index:2147483000");
  const page = document.documentElement.scrollHeight;
  const viewport = window.innerHeight;
  const load = info.rules.load + info.step;

  // Each line stays on its gap as the page moves under it (ads going in, images loading); a line left where the gap was measured ends up across the wrong content.
  const lines = info.explained.map(({ gap, verdict, score }) => {
    const color = COLORS[verdict];
    const line = element("div", `position:absolute;border-top:2px dashed ${color}`);
    const notes = `${gap.nearMedia ? ", near media" : ""}${gap.between ? ", between boxes" : ""}`;

    line.append(
      element(
        "span",
        `position:absolute;top:2px;left:4px;font:600 11px/1.3 monospace;color:#fff;background:${color};padding:1px 5px;border-radius:3px;white-space:nowrap`,
        `${verdict}${score === null ? "" : ` ${score.toFixed(2)}`}${notes} · ${gap.key}`
      )
    );
    layer.append(line);

    return { gap, line };
  });

  const layout = () => {
    for (const { gap, line } of lines) {
      const box = gap.parent.getBoundingClientRect();
      // On the ad when the gap got one, else on the top of the block under the gap.
      const ad = gap.below ? gap.below.previousElementSibling : gap.above.nextElementSibling;
      const anchor = ad?.matches(AUTO_SELECTOR) ? ad : gap.below?.isConnected ? gap.below : null;
      const top = anchor ? anchor.getBoundingClientRect().top : gap.above.isConnected ? gap.above.getBoundingClientRect().bottom : null;

      line.style.display = top === null || box.width === 0 ? "none" : "";
      line.style.top = `${Math.round((top ?? 0) + window.scrollY)}px`;
      line.style.left = `${Math.round(box.left + window.scrollX)}px`;
      line.style.width = `${Math.round(gap.width)}px`;
    }
  };
  const watch = typeof ResizeObserver === "function" ? new ResizeObserver(layout) : null;
  const timer = setInterval(layout, 500);

  layout();
  watch?.observe(document.body);

  const counts = info.explained.reduce<Record<string, number>>((all, { verdict }) => ({ ...all, [verdict]: (all[verdict] ?? 0) + 1 }), {});
  const panel = element(
    "pre",
    "position:fixed;top:8px;right:8px;margin:0;max-width:320px;font:12px/1.45 monospace;color:#fff;background:rgba(15,23,42,.92);padding:10px 12px;border-radius:8px;pointer-events:none;z-index:2147483001;white-space:pre-wrap",
    [
      "Auto ads debug",
      `${info.device}, ${(page / viewport).toFixed(1)} screens`,
      `by length ${adQuota(page, planScreen(viewport), { ...info.rules, cap: 0 }, 0)}, load ${load >= 0 ? "+" : ""}${load} (site ${info.rules.load}, test ${info.step})`,
      `density cap ${densityCap(page, info.rules)}, site cap ${info.rules.cap || "none"}`,
      `placed ${info.placed}, nothing above ${Math.round(info.minTop)}px`,
      ...Object.entries(counts).map(([verdict, count]) => `${verdict}: ${count}`)
    ].join("\n")
  );

  document.body.append(layer, panel);

  return () => {
    clearInterval(timer);
    watch?.disconnect();
    layer.remove();
    panel.remove();
  };
}
