import { AUTO_SELECTOR } from "./shared.js";

// Calls back once the content under root has stopped changing for quietMs, or after longestMs, whichever comes first. Streamed sections and late images move the gaps,
// so the gaps are read after them. The returned function cancels the wait.
export function whenSettled(root: Element, quietMs: number, longestMs: number, run: () => void): () => void {
  let quiet: ReturnType<typeof setTimeout> | null = null;
  let done = false;

  const stop = () => {
    done = true;
    observer.disconnect();
    clearTimeout(longest);

    if (quiet) {
      clearTimeout(quiet);
    }
  };

  const fire = () => {
    if (done) {
      return;
    }

    stop();
    run();
  };

  const ours = (node: Node) => node instanceof Element && node.closest(AUTO_SELECTOR) !== null;

  const observer = new MutationObserver((records) => {
    if (records.every((record) => ours(record.target) || [...record.addedNodes, ...record.removedNodes].every(ours))) {
      return;
    }

    if (quiet) {
      clearTimeout(quiet);
    }

    quiet = setTimeout(fire, quietMs);
  });

  observer.observe(root, { childList: true, subtree: true });
  quiet = setTimeout(fire, quietMs);

  const longest = setTimeout(fire, longestMs);

  return stop;
}
