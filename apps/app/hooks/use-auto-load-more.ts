import { useCallback, useEffect, useRef, useState } from "react";

export type LoadMoreStatus = "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";

// Requests in a row that bring no new items before we stop asking on our own.
export const MAX_EMPTY_AUTO_LOADS = 5;

type Progress = { key: string; emptyLoads: number; lastLoadEmpty: boolean };

const initialProgress = (key: string): Progress => ({ key, emptyLoads: 0, lastLoadEmpty: false });

/**
 * Listing pages can come back short or empty when the server drops items
 * after paginating (e.g. listings from users the viewer blocked). Without a
 * full page the list may not scroll, so infinite scroll never asks for more.
 *
 * This asks for the next page on its own while fewer than `pageSize` items are
 * shown, or while the last page added nothing, and stops after
 * MAX_EMPTY_AUTO_LOADS requests in a row with no new items. When every page is
 * full (the usual case) it never fires.
 *
 * Use the returned `loadMore` for manual loads too (scroll, buttons), so an
 * empty page coming back from them also keeps loading.
 */
export function useAutoLoadMore({
  status,
  count,
  pageSize,
  loadMore,
  resetKey,
}: {
  status: LoadMoreStatus;
  count: number;
  pageSize: number;
  loadMore: (numItems: number) => void;
  resetKey: string;
}) {
  const loadMoreRef = useRef(loadMore);
  const requestRef = useRef({ key: resetKey, inFlight: false, countBefore: 0 });
  const [progress, setProgress] = useState<Progress>(() => initialProgress(resetKey));
  const [requestId, setRequestId] = useState(0);

  useEffect(() => {
    loadMoreRef.current = loadMore;
  }, [loadMore]);

  const current = progress.key === resetKey ? progress : initialProgress(resetKey);
  const shouldAutoLoad =
    status === "CanLoadMore" &&
    current.emptyLoads < MAX_EMPTY_AUTO_LOADS &&
    (count < pageSize || current.lastLoadEmpty);

  const request = useCallback(() => {
    requestRef.current.inFlight = true;
    requestRef.current.countBefore = count;
    setRequestId((id) => id + 1);
    loadMoreRef.current(pageSize);
  }, [count, pageSize]);

  useEffect(() => {
    const pending = requestRef.current;
    if (pending.key !== resetKey || status === "LoadingFirstPage") {
      pending.key = resetKey;
      pending.inFlight = false;
    }
    if (status !== "CanLoadMore") {
      return;
    }

    if (pending.inFlight) {
      pending.inFlight = false;
      const wasEmpty = count <= pending.countBefore;
      setProgress((previous) => {
        const base = previous.key === resetKey ? previous : initialProgress(resetKey);
        return {
          key: resetKey,
          emptyLoads: wasEmpty ? base.emptyLoads + 1 : 0,
          lastLoadEmpty: wasEmpty,
        };
      });
      // The next render recomputes shouldAutoLoad and runs this effect again.
      return;
    }

    if (shouldAutoLoad) {
      request();
    }
  }, [status, count, resetKey, shouldAutoLoad, progress, requestId, request]);

  // Manual load (scroll or button): also restarts the automatic attempts.
  const loadMoreNow = useCallback(() => {
    if (status !== "CanLoadMore" || requestRef.current.inFlight) {
      return;
    }
    setProgress(initialProgress(resetKey));
    request();
  }, [request, resetKey, status]);

  return {
    // True while the hook is about to ask, or is asking, for another page.
    isAutoLoading: shouldAutoLoad || (status === "LoadingMore" && current.emptyLoads < MAX_EMPTY_AUTO_LOADS),
    loadMore: loadMoreNow,
  };
}
