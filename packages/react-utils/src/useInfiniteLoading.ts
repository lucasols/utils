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

type ContentSize = { viewHeight: number; childHeights: number[] };

// uses the same threshold as the scroll listener, content that overflows by
// less than `triggerMargin` would load at any scroll position
function isUnderfilled(container: HTMLElement, triggerMargin: number): boolean {
  const contentHeight = container.scrollHeight;
  const viewHeight = container.clientHeight;

  if (!contentHeight || !viewHeight) return false;

  return contentHeight - viewHeight < 2 + triggerMargin;
}

// the height of each child, not their sum, so a child growing while another
// shrinks by the same amount is still a change
function measureContent(container: HTMLElement): ContentSize {
  const childHeights: number[] = [];

  for (const child of container.children) {
    childHeights.push(
      child instanceof HTMLElement
        ? child.offsetHeight
        : child.getBoundingClientRect().height,
    );
  }

  return { viewHeight: container.clientHeight, childHeights };
}

function isSameSize(a: ContentSize, b: ContentSize | null): boolean {
  if (!b) return false;

  if (a.viewHeight !== b.viewHeight) return false;

  if (a.childHeights.length !== b.childHeights.length) return false;

  return a.childHeights.every(
    (height, index) => height === b.childHeights[index],
  );
}

/**
 * Calls `loadMore` when the container is scrolled near its end, or when the
 * loaded content doesn't fill the container yet. The fill check runs again
 * whenever the container or its direct children change size, or elements are
 * added or removed anywhere inside the container, so content that changes
 * without filling the container keeps loading.
 *
 * Set `isLoaded` to false while a load is in flight: the fill is checked again
 * when it turns true, even if the load added nothing to the container. Keeping
 * it true works only when every load changes the container's content (e.g. adds
 * a loading row), and `loadMore` must then ignore the calls made while a load
 * is in flight. Set `hasMore` to false or `disable` after a failed load,
 * otherwise a list that doesn't fill the container retries it.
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
  // the content size of the last fill check that found the content underfilled,
  // a notification that reports the same size must not load again
  const lastCheckedSize = useRef<ContentSize | null>(null);
  const warnedUnderfilled = useRef(false);
  // read the props committed last, observers can notify before the effect
  // that disconnects them is cleaned up
  const canLoadMore = useLatestCb(() => !disable && isLoaded && hasMore);

  const loadMoreToFill = useLatestCb(() => {
    if (process.env.NODE_ENV === 'development' && !warnedUnderfilled.current) {
      warnedUnderfilled.current = true;
      console.warn(
        'useInfiniteLoading: content does not fill the container (plus triggerMargin) and hasMore is true, which will trigger unoptimized refetching, prefer increasing the load size to prevent this',
      );
    }

    latestLoadMore();
  });

  useOnChange(
    [isLoaded, hasMore, containerElement, disable, triggerMargin],
    () => {
      if (disable) return;

      // measure the container attached in this commit, the update to it is
      // already scheduled and calls this again
      if (isCommittedElementOutdated(containerRef, containerElement)) return;

      const element = containerElement;

      if (!element || !isLoaded) return;

      if (!hasMore) return;

      if (!isUnderfilled(element, triggerMargin)) {
        lastCheckedSize.current = null;
        return;
      }

      lastCheckedSize.current = measureContent(element);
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

    // `childrenChanged` skips the size comparison: a loading row replaced by a
    // page of the same height keeps every measurement but still needs a check
    function checkFill(element: HTMLElement, childrenChanged: boolean) {
      if (!canLoadMore()) return;

      // a filled container loads from the scroll listener, and skipping the
      // children walk keeps the check cheap for long lists
      if (!isUnderfilled(element, triggerMargin)) {
        lastCheckedSize.current = null;
        return;
      }

      const size = measureContent(element);

      if (!childrenChanged && isSameSize(size, lastCheckedSize.current)) return;

      lastCheckedSize.current = size;
      loadMoreToFill();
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
        // only direct children are observed, nested changes are caught by the
        // subtree mutations and the size of the child that contains them
        if (record.target !== container) continue;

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

      // removed elements are not observed anymore and nested ones never were,
      // so the change is checked here, even if it kept every measured size
      checkFill(container, true);
    });

    // the subtree catches items added inside a wrapper stretched to fill the
    // container, which doesn't change size while the content is shorter
    mutationObserver.observe(container, { childList: true, subtree: true });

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
    triggerMargin,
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
