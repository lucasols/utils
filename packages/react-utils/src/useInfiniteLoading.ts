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

function measureChildrenHeight(container: HTMLElement): number {
  let childrenHeight = 0;

  for (const child of container.children) {
    if (child instanceof HTMLElement) childrenHeight += child.offsetHeight;
  }

  return childrenHeight;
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
 * removed: it loads more when the container stops being filled, or when the
 * content grew since the last load and still doesn't fill it. Content that
 * changes without growing, like a loading row swapped for an error row, does
 * not load again.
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
  // the children height when the last fill check loaded more, or null when
  // the content filled the container
  const heightAtUnderfilledLoad = useRef<number | null>(null);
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

      if (!isUnderfilled(element)) {
        heightAtUnderfilledLoad.current = null;
        return;
      }

      heightAtUnderfilledLoad.current = measureChildrenHeight(element);
      loadMoreToFill();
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

    function checkFill(element: HTMLElement) {
      if (!canLoadMore()) return;

      if (!isUnderfilled(element)) {
        heightAtUnderfilledLoad.current = null;
        return;
      }

      const childrenHeight = measureChildrenHeight(element);
      const lastLoadHeight = heightAtUnderfilledLoad.current;

      // already underfilled at the last load: load again only for new content,
      // so a loading or error row that comes and goes doesn't load in a loop
      if (lastLoadHeight !== null && childrenHeight <= lastLoadHeight) return;

      heightAtUnderfilledLoad.current = childrenHeight;
      loadMoreToFill();
    }

    // the border box also catches a child's padding or border changing, which
    // `offsetHeight` measures
    const childBox: ResizeObserverOptions = { box: 'border-box' };

    const resizeObserver = new ResizeObserver(() => {
      checkFill(container);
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

        for (const node of record.removedNodes) {
          if (node instanceof Element) resizeObserver.unobserve(node);
        }
      }

      // a removed child is not observed anymore, so its removal is checked here
      checkFill(container);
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
