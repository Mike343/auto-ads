export interface NearWatcher {
  watch: (element: Element, changed: (near: boolean) => void) => () => void;
  stop: () => void;
}

// One observer for every spot on the page. Spots that come near in the same moment are told in the same task, which lets a provider ask for all of them in one request.
export function createNearWatcher(margin: number): NearWatcher {
  const listeners = new Map<Element, (near: boolean) => void>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        listeners.get(entry.target)?.(entry.isIntersecting);
      }
    },
    { rootMargin: `${margin}px 0px` }
  );

  return {
    watch(element, changed) {
      listeners.set(element, changed);
      observer.observe(element);

      return () => {
        listeners.delete(element);
        observer.unobserve(element);
      };
    },
    stop() {
      listeners.clear();
      observer.disconnect();
    }
  };
}
