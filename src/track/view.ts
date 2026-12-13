const CHECK_MS = 250;
const VIEWABLE_MS = 1000;
const MIN_AD_HEIGHT = 40;

// The IAB and MRC rule for a display ad: half of it on the screen for a second, or 30% of it for an ad of 242,500 square pixels or more.
const LARGE_AD_AREA = 242_500;

export function inViewEnough(rect: DOMRect): boolean {
  const shownHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
  const shownWidth = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
  const area = rect.width * rect.height;

  if (area <= 0) {
    return false;
  }

  return (shownHeight * shownWidth) / area >= (area >= LARGE_AD_AREA ? 0.3 : 0.5);
}

export interface ViewWatch {
  isShowing: () => boolean;
  // Once, when the element first comes on the screen.
  onReach?: () => void;
  // Once, when an ad in it has been in view long enough to count as seen.
  onViewable?: () => void;
  // Every check while it's in view enough and showing, with the time since the last one, for refreshing ads.
  onInView?: (elapsedMs: number) => void;
}

// Watches an element with an intersection observer and only checks it closely while it's on the screen, so a page of spots costs nothing while they're out of view.
export function watchView(element: HTMLElement, watch: ViewWatch): () => void {
  let reached = false;
  let viewable = false;
  let since: number | null = null;
  let last = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  const check = () => {
    const rect = element.getBoundingClientRect();
    const seen = watch.isShowing() && rect.height >= MIN_AD_HEIGHT && document.visibilityState === "visible" && inViewEnough(rect);
    const now = Date.now();

    if (!seen) {
      since = null;
      last = now;

      return;
    }

    watch.onInView?.(now - last);
    last = now;
    since ??= now;

    if (!viewable && now - since >= VIEWABLE_MS) {
      viewable = true;
      watch.onViewable?.();
    }
  };

  const stopChecking = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }

    since = null;
  };

  const observer = new IntersectionObserver((entries) => {
    const onScreen = entries.some((entry) => entry.isIntersecting);

    if (onScreen && !reached) {
      reached = true;
      watch.onReach?.();
    }

    if (onScreen && !timer && (!viewable || watch.onInView)) {
      last = Date.now();
      timer = setInterval(check, CHECK_MS);
    } else if (!onScreen) {
      stopChecking();
    }
  });

  observer.observe(element);

  return () => {
    observer.disconnect();
    stopChecking();
  };
}
