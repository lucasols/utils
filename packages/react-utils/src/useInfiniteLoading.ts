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

type ContentSize = { viewHeight: number; childrenHeight: number };

function measureContent(container: HTMLElement): ContentSize {
  let childrenHeight = 0;

  for (const child of container.children) {
    if (child instanceof HTMLElement) childrenHeight += child.offsetHeight;
  }

  return { viewHeight: container.clientHeight, childrenHeight };
}

function isUnderfilled(container: HTMLElement): boolean {
  const contentHeight = container.scrollHeight;
  const viewHeight = container.clientHeight;

  if (!contentHeight || !viewHeight) return false;

  if (contentHeight > viewHeight) return false;

  if (process.env.NODE_ENV === 'development') {
    console.warn(
      'useInfiniteLoading: content is smaller than container height and hasMore is true, which will trigger unoptimized refetching, prefer increasing the load size to prevent this',
    );
  }

  return true;
}

/**
 * Calls `loadMore` when the container is scrolled near its end, or when the
 * loaded content doesn't fill the container yet. The fill check runs again
 * whenever the container or its children change size, or children are added or
 * removed, so content that grows without filling the container keeps loading.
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
  // the content size of the last fill check, a resize notification that
  // reports the same size must not load again
  const lastCheckedSize = useRef<ContentSize | null>(null);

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

      if (isUnderfilled(element)) latestLoadMore();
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

    function checkIfContentChanged(element: HTMLElement) {
      const size = measureContent(element);

      if (shallowEqual(size, lastCheckedSize.current)) return;

      lastCheckedSize.current = size;

      if (isUnderfilled(element)) latestLoadMore();
    }

    const resizeObserver = new ResizeObserver(() => {
      checkIfContentChanged(container);
    });

    resizeObserver.observe(container);

    for (const child of container.children) resizeObserver.observe(child);

    const mutationObserver = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element) resizeObserver.observe(node);
        }

        for (const node of record.removedNodes) {
          if (node instanceof Element) resizeObserver.unobserve(node);
        }
      }

      // a removed child is not observed anymore, so its removal is checked here
      checkIfContentChanged(container);
    });

    mutationObserver.observe(container, { childList: true });

    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [
    containerElement,
    containerRef,
    disable,
    hasMore,
    isLoaded,
    latestLoadMore,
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
