import { useEffect, useRef } from "react";

/**
 * Sequential live poller that never piles up overlapping HTTP requests.
 * Runs immediately on dependency change, then waits `delayMs` after completion.
 */
export function useLivePoll(
  task: (signal: AbortSignal, isFirst: boolean) => Promise<void>,
  deps: unknown[],
  enabled: boolean,
  delayMs = 1000
) {
  const taskRef = useRef(task);
  taskRef.current = task;

  useEffect(() => {
    let cancelled = false;
    let timerId: number | undefined;
    let controller = new AbortController();
    let isFirst = true;

    async function cycle() {
      if (cancelled) return;
      if (document.hidden && !isFirst) {
        timerId = window.setTimeout(cycle, delayMs);
        return;
      }
      controller.abort();
      controller = new AbortController();
      const first = isFirst;
      isFirst = false;
      try {
        await taskRef.current(controller.signal, first);
      } catch {
        // swallow abort / transient error inside individual fetcher
      }
      if (!cancelled && enabled) {
        timerId = window.setTimeout(cycle, delayMs);
      }
    }

    cycle();

    return () => {
      cancelled = true;
      controller.abort();
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [...deps, enabled, delayMs]);
}
