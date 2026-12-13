import type { RenderCallbacks } from "./types.js";

export type FillState = "filled" | "empty" | "waiting" | undefined;

const CHECK_MS = 400;
const MIN_AD_HEIGHT = 40;

interface Creative {
  frame: HTMLIFrameElement | null;
  height: number;
  offset: number;
}

// The ad among the things drawn inside a frame: the largest one big enough to be an ad. Its height is what the box shrinks to, and offset is how far down it sits.
export function largestCreative(rects: readonly { top: number; width: number; height: number }[], minSize: number): { height: number; offset: number } | null {
  const best = rects.filter((r) => r.width >= minSize && r.height >= minSize).sort((a, b) => b.width * b.height - a.width * a.height)[0];

  return best ? { height: Math.ceil(best.height), offset: Math.max(0, Math.round(best.top)) } : null;
}

// Watches a box a network script draws into. It tells filled each time an ad is there at a new height, empty when the network says it has none, and lost when an ad goes
// away (networks take the frame out between refreshes). Networks often leave an empty frame in a box they couldn't fill, so a frame only counts as an ad when the network
// agrees or an ad can be seen in it. How long to wait before giving up is the spot's call, not this one's.
export function watchFill(box: HTMLElement, done: RenderCallbacks, state: () => FillState = () => undefined): () => void {
  let wasFilled = false;
  let saidEmpty = false;
  let shownHeight = -1;

  const adNow = (needCreative: boolean, trustFrame: boolean): Creative | null => {
    let found: Creative | null = null;

    for (const frame of box.querySelectorAll("iframe")) {
      const outer = frame.getBoundingClientRect().height;

      if (outer < MIN_AD_HEIGHT) {
        continue;
      }

      let inner: { height: number; offset: number } | null = null;

      try {
        const content = frame.contentDocument;

        if (content) {
          inner = largestCreative([...content.querySelectorAll("iframe, img, video, canvas")].map((e) => e.getBoundingClientRect()), MIN_AD_HEIGHT);

          if (!inner && !trustFrame) {
            continue;
          }
        }
      } catch {
        // A frame from another origin can't be looked into, so its own height counts.
      }

      if (!inner && needCreative) {
        continue;
      }

      const ad = inner ? { frame, height: Math.min(inner.height, Math.ceil(outer) - inner.offset), offset: inner.offset } : { frame, height: Math.ceil(outer), offset: 0 };

      if (!found || ad.height > found.height) {
        found = ad;
      }
    }

    if (!found) {
      const image = [...box.querySelectorAll("img")].find((img) => img.getBoundingClientRect().height >= MIN_AD_HEIGHT);

      if (image) {
        found = { frame: null, height: Math.ceil(image.getBoundingClientRect().height), offset: 0 };
      }
    }

    return found;
  };

  // A box without an ad is never shrunk, clipped or hidden, so nothing about it can tell the network or a bidder the ad wouldn't be seen. It gives its room back with a
  // negative bottom margin instead, so the page below moves up over it, and it lets clicks through.
  const giveRoomBack = () => {
    const pull = `-${box.offsetHeight}px`;

    if (box.style.marginBottom !== pull) {
      box.style.marginBottom = pull;
    }

    box.style.pointerEvents = "none";
  };

  const takeRoom = () => {
    box.style.marginBottom = "";
    box.style.pointerEvents = "";
  };

  giveRoomBack();

  // Networks size the box a moment after the ad is asked for. The room goes back in the same frame, so the page never shows the empty box's height.
  const sizeWatch = typeof ResizeObserver === "function" ? new ResizeObserver(() => !wasFilled && giveRoomBack()) : null;

  sizeWatch?.observe(box);

  const poll = setInterval(() => {
    const now = state();
    const ad = adNow(now === "empty" || now === "waiting", now === "filled");

    if (ad !== null) {
      wasFilled = true;
      saidEmpty = false;
      takeRoom();

      if (ad.frame) {
        // The box takes the height of the ad and cuts off the rest of a taller frame, which would otherwise lie over the page below. An ad lower down in its frame is
        // lifted to the top. Networks can set the frame's style again with the next ad, so this is checked every time.
        const lift = ad.offset > 0 ? `-${ad.offset}px` : "";

        if (ad.frame.style.marginTop !== lift) {
          ad.frame.style.marginTop = lift;
        }

        if (ad.frame.style.maxWidth !== "100%") {
          ad.frame.style.maxWidth = "100%";
        }

        const style = getComputedStyle(box);
        const adTop = ad.frame.getBoundingClientRect().top - box.getBoundingClientRect().top + ad.offset;
        const height = Math.ceil(adTop + ad.height + parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth));

        if (height !== shownHeight) {
          shownHeight = height;
          box.style.minHeight = "0px";
          box.style.overflow = "hidden";
          box.style.height = `${height}px`;
          done.filled(height);
        }
      } else if (ad.height !== shownHeight) {
        shownHeight = ad.height;
        done.filled(ad.height);
      }

      return;
    }

    giveRoomBack();

    if (wasFilled) {
      wasFilled = false;
      shownHeight = -1;
      box.style.height = "";
      done.lost();

      return;
    }

    if (!saidEmpty && now === "empty") {
      saidEmpty = true;
      done.empty();
    }
  }, CHECK_MS);

  return () => {
    takeRoom();
    sizeWatch?.disconnect();
    clearInterval(poll);
  };
}

// The frames networks put in a box often have no title, so a screen reader announces an unnamed frame. Each one gets a title as it arrives.
export function titleFrames(box: Element): () => void {
  const label = () => {
    box.querySelectorAll("iframe:not([title])").forEach((frame) => frame.setAttribute("title", "Advertisement"));
  };

  label();

  const observer = new MutationObserver(label);

  observer.observe(box, { childList: true, subtree: true });

  return () => observer.disconnect();
}
