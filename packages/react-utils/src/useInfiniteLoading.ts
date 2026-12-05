import { shallowEqual } from '@ls-stack/utils/shallowEqual';
import { throttle } from '@ls-stack/utils/throttle';
import { useEffect, useRef } from 'react';
import type { ElementTarget } from './internalUtils/useCommittedElement';
import {
  isCommittedElementOutdated,
  useCommittedElement,
} from './internalUtils/useCommittedElement';
import { useLatestCb } from './useLatestValue';
import { useOnChange } from './useOnChange';

type ContentSize = {
  viewHeight: number;
  scrollHeight: number;
  childrenHeight: number;
};

// `scrollHeight` catches a reflow that keeps the children's heights, like
// cards moving to fewer rows, and the children's heights catch content growing
// or shrinking while it's shorter than the container
function measureContent(container: HTMLElement): ContentSize {
  let childrenHeight = 0;

  for (const child of container.children) {
    if (child instanceof HTMLElement) childrenHeight += child.offsetHeight;
  }

  return {
    viewHeight: container.clientHeight,
    scrollHeight: container.scrollHeight,
    childrenHeight,
  };
}

function isUnderfilled(container: HTMLElement): boolean {
  const contentHeight = container.scrollHeight;
  const viewHeight = container.clientHeight;

  if (!contentHeight || !viewHeight) return false;

  return contentHeight <= viewHeight;
}

/**
 * Calls `loadMore` when the container is scrolled near its end, or when the
 * loaded content doesn't fill the container yet. The fill check runs again
 * whenever the container or its children change size, or children are added or
 * removed, so content that changes without filling the container keeps loading.
 * Only the container's direct children are watched: render the items as direct
 * children, or in a wrapper that grows with them (not one stretched to fill the
 * container, e.g. with `min-height: 100%`).
 *
 * `loadMore` can be called again while a load is in flight, e.g. when a loading
 * row is added to a list that doesn't fill the container: ignore those calls,
 * or set `isLoaded` to false while loading. Set `hasMore` to false or `disable`
 * after a failed load, otherwise a list that doesn't fill the container retries
 * it.
 *
 * `containerRef` can be a ref or the element itself. A ref is read again after
 * every commit of the component that uses the hook, pass the element (e.g. from
 * a `useState` callback ref) when it can be attached, replaced or removed by a
 * child component without this one re-rendering.
 */
export function useInfiniteLoading({
  containerRef,
  loadMore,
  hasMore,
  isLoaded,
  triggerMargin = 0,
  disable,
}: {
  loadMore: () => void;
  hasMore: boolean;
  isLoaded: boolean;
  containerRef: ElementTarget;
  triggerMargin?: number;
  disable?: boolean;
}) {
  const containerElement = useCommittedElement(containerRef);
  // a new loadMore must not attach the listener again, it would cancel a
  // pending throttled scroll check
  const latestLoadMore = useLatestCb(loadMore);
  // the content size of the last fill check, a notification that reports the
  // same size must not load again
  const lastCheckedSize = useRef<ContentSize | null>(null);
  const warnedUnderfilled = useRef(false);
  // read the props committed last, observers can notify before the effect
  // that disconnects them is cleaned up
  const canLoadMore = useLatestCb(() => !disable && isLoaded && hasMore);

  const loadMoreToFill = useLatestCb(() => {
    if (process.env.NODE_ENV === 'development' && !warnedUnderfilled.current) {
      warnedUnderfilled.current = true;
      console.warn(
        'useInfiniteLoading: content is smaller than container height and hasMore is true, which will trigger unoptimized refetching, prefer increasing the load size to prevent this',
      );
    }

    latestLoadMore();
  });

  useOnChange(
    [isLoaded, hasMore, containerElement, disable],
    () => {
      if (disable) return;

      // measure the container attached in this commit, the update to it is
      // already scheduled and calls this again
      if (isCommittedElementOutdated(containerRef, containerElement)) return;

      const element = containerElement;

      if (!element || !isLoaded) return;

      if (!hasMore) return;

      lastCheckedSize.current = measureContent(element);

      if (isUnderfilled(element)) loadMoreToFill();
    },
    // compare the container element by identity, deepEqual would walk its props
    { callOnMount: true, equalityFn: shallowEqual },
  );

  useEffect(() => {
    if (disable || !isLoaded || !hasMore) return;

    if (isCommittedElementOutdated(containerRef, containerElement)) return;

    const container = containerElement;

    if (!container) return;

    if (
      typeof ResizeObserver === 'undefined'
      || typeof MutationObserver === 'undefined'
    ) {
      return;
    }

    // `childrenChanged` skips the size comparison: a loading row replaced by a
    // page of the same height keeps every measurement but still needs a check
    function checkFill(element: HTMLElement, childrenChanged: boolean) {
      if (!canLoadMore()) return;

      const size = measureContent(element);

      if (!childrenChanged && shallowEqual(size, lastCheckedSize.current)) {
        return;
      }

      lastCheckedSize.current = size;

      if (isUnderfilled(element)) loadMoreToFill();
    }

    // the border box also catches a child's padding or border changing, which
    // `offsetHeight` measures
    const childBox: ResizeObserverOptions = { box: 'border-box' };

    const resizeObserver = new ResizeObserver(() => {
      checkFill(container, false);
    });

    resizeObserver.observe(container);

    for (const child of container.children) {
      resizeObserver.observe(child, childBox);
    }

    const mutationObserver = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element) resizeObserver.observe(node, childBox);
        }

        // a child moved within the container can be in both lists
        for (const node of record.removedNodes) {
          if (node instanceof Element && node.parentNode !== container) {
            resizeObserver.unobserve(node);
          }
        }
      }

      // a removed child is not observed anymore, so its removal is checked here
      checkFill(container, true);
    });

    mutationObserver.observe(container, { childList: true });

    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [
    canLoadMore,
    containerElement,
    containerRef,
    disable,
    hasMore,
    isLoaded,
    loadMoreToFill,
  ]);

  useEffect(() => {
    if (disable || !isLoaded || !hasMore) return;

    if (isCommittedElementOutdated(containerRef, containerElement)) return;

    const container = containerElement;

    if (!container) return;

    const onScrollThrottle = throttle(() => {
      const contentHeight = container.scrollHeight;
      const viewHeight = container.clientHeight;

      const scrollToStart = Math.abs(container.scrollTop);

      const scrollAvailableToEnd = contentHeight - viewHeight;

      const scrollToEnd = scrollAvailableToEnd - scrollToStart;

      if (scrollToEnd < 2 + triggerMargin) {
        latestLoadMore();
      }
    }, 500);

    container.addEventListener('scroll', onScrollThrottle);

    return () => {
      container.removeEventListener('scroll', onScrollThrottle);
      onScrollThrottle.cancel();
    };
  }, [
    containerElement,
    containerRef,
    disable,
    hasMore,
    isLoaded,
    latestLoadMore,
    triggerMargin,
  ]);
}
