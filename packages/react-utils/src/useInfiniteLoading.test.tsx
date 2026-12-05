import { act, render, renderHook } from '@testing-library/react';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  afterEach,
  assert,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import { useInfiniteLoading } from './useInfiniteLoading';

function createContainer({
  scrollHeight,
  clientHeight,
}: {
  scrollHeight: number;
  clientHeight: number;
}) {
  const element = document.createElement('div');
  Object.defineProperty(element, 'scrollHeight', { value: scrollHeight });
  Object.defineProperty(element, 'clientHeight', { value: clientHeight });
  document.body.appendChild(element);
  return element;
}

function scrollTo(element: HTMLElement, scrollTop: number) {
  element.scrollTop = scrollTop;
  element.dispatchEvent(new Event('scroll'));
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

test('calls the new loadMore when it changes', () => {
  const container = createContainer({ scrollHeight: 1000, clientHeight: 100 });
  const first = vi.fn();
  const second = vi.fn();

  const { rerender } = renderHook(
    ({ loadMore }) =>
      useInfiniteLoading({
        containerRef: container,
        loadMore,
        hasMore: true,
        isLoaded: true,
      }),
    { initialProps: { loadMore: first } },
  );

  rerender({ loadMore: second });
  scrollTo(container, 899);

  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledTimes(1);
});

test('keeps a pending throttled scroll when an inline loadMore changes', () => {
  const container = createContainer({ scrollHeight: 1000, clientHeight: 100 });
  const addEventListener = vi.spyOn(container, 'addEventListener');
  const first = vi.fn();
  const second = vi.fn();

  const { rerender } = renderHook(
    ({ onLoadMore }) =>
      useInfiniteLoading({
        containerRef: container,
        loadMore: () => onLoadMore(),
        hasMore: true,
        isLoaded: true,
      }),
    { initialProps: { onLoadMore: first } },
  );

  scrollTo(container, 500);
  scrollTo(container, 899);

  rerender({ onLoadMore: second });
  vi.advanceTimersByTime(500);

  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledTimes(1);
  expect(addEventListener).toHaveBeenCalledTimes(1);
});

test('loads more when scrolling near the end', () => {
  const container = createContainer({ scrollHeight: 1000, clientHeight: 100 });
  const loadMore = vi.fn();

  renderHook(() =>
    useInfiniteLoading({
      containerRef: container,
      loadMore,
      hasMore: true,
      isLoaded: true,
    }),
  );

  scrollTo(container, 500);
  expect(loadMore).not.toHaveBeenCalled();

  vi.advanceTimersByTime(500);
  scrollTo(container, 899);
  expect(loadMore).toHaveBeenCalledTimes(1);
});

test('respects the trigger margin', () => {
  const container = createContainer({ scrollHeight: 1000, clientHeight: 100 });
  const loadMore = vi.fn();

  renderHook(() =>
    useInfiniteLoading({
      containerRef: container,
      loadMore,
      hasMore: true,
      isLoaded: true,
      triggerMargin: 100,
    }),
  );

  scrollTo(container, 800);
  expect(loadMore).toHaveBeenCalledTimes(1);
});

test('loads more on mount when the content overflows by less than the trigger margin', () => {
  const container = createContainer({ scrollHeight: 150, clientHeight: 100 });
  const loadMore = vi.fn();

  renderHook(() =>
    useInfiniteLoading({
      containerRef: container,
      loadMore,
      hasMore: true,
      isLoaded: true,
      triggerMargin: 100,
    }),
  );

  expect(loadMore).toHaveBeenCalledTimes(1);
});

test('does not load more on mount when the content overflows past the trigger margin', () => {
  const container = createContainer({ scrollHeight: 250, clientHeight: 100 });
  const loadMore = vi.fn();

  renderHook(() =>
    useInfiniteLoading({
      containerRef: container,
      loadMore,
      hasMore: true,
      isLoaded: true,
      triggerMargin: 100,
    }),
  );

  expect(loadMore).not.toHaveBeenCalled();
});

test('does not load more when there is nothing more, it is loading or disabled', () => {
  const container = createContainer({ scrollHeight: 1000, clientHeight: 100 });
  const loadMore = vi.fn();

  const { rerender } = renderHook(
    (props: { hasMore: boolean; isLoaded: boolean; disable: boolean }) =>
      useInfiniteLoading({ containerRef: container, loadMore, ...props }),
    { initialProps: { hasMore: false, isLoaded: true, disable: false } },
  );

  scrollTo(container, 900);

  rerender({ hasMore: true, isLoaded: false, disable: false });
  vi.advanceTimersByTime(500);
  scrollTo(container, 900);

  rerender({ hasMore: true, isLoaded: true, disable: true });
  vi.advanceTimersByTime(500);
  scrollTo(container, 900);

  expect(loadMore).not.toHaveBeenCalled();
});

test('loads more on mount when the content does not fill the container', () => {
  const container = createContainer({ scrollHeight: 100, clientHeight: 100 });
  const loadMore = vi.fn();

  renderHook(() =>
    useInfiniteLoading({
      containerRef: container,
      loadMore,
      hasMore: true,
      isLoaded: true,
    }),
  );

  expect(loadMore).toHaveBeenCalledTimes(1);
});

test('attaches to a ref container that is set when loading ends', () => {
  const container = createContainer({ scrollHeight: 1000, clientHeight: 100 });
  const containerRef: { current: HTMLElement | null } = { current: null };
  const loadMore = vi.fn();

  const { rerender } = renderHook(
    ({ isLoaded }) =>
      useInfiniteLoading({ containerRef, loadMore, hasMore: true, isLoaded }),
    { initialProps: { isLoaded: false } },
  );

  containerRef.current = container;
  rerender({ isLoaded: true });

  scrollTo(container, 900);
  expect(loadMore).toHaveBeenCalledTimes(1);
});

test('removes the scroll listener on unmount', () => {
  const container = createContainer({ scrollHeight: 1000, clientHeight: 100 });
  const loadMore = vi.fn();

  const { unmount } = renderHook(() =>
    useInfiniteLoading({
      containerRef: container,
      loadMore,
      hasMore: true,
      isLoaded: true,
    }),
  );

  unmount();
  scrollTo(container, 900);

  expect(loadMore).not.toHaveBeenCalled();
});

test('does not call a pending throttled scroll after unmount', () => {
  const container = createContainer({ scrollHeight: 1000, clientHeight: 100 });
  const loadMore = vi.fn();

  const { unmount } = renderHook(() =>
    useInfiniteLoading({
      containerRef: container,
      loadMore,
      hasMore: true,
      isLoaded: true,
    }),
  );

  scrollTo(container, 500);
  scrollTo(container, 899);
  unmount();
  vi.advanceTimersByTime(600);

  expect(loadMore).not.toHaveBeenCalled();
});

test('loads more when enabled with content that does not fill the container', () => {
  const container = createContainer({ scrollHeight: 100, clientHeight: 100 });
  const loadMore = vi.fn();

  const { rerender } = renderHook(
    ({ disable }) =>
      useInfiniteLoading({
        containerRef: container,
        loadMore,
        hasMore: true,
        isLoaded: true,
        disable,
      }),
    { initialProps: { disable: true } },
  );

  expect(loadMore).not.toHaveBeenCalled();

  rerender({ disable: false });

  expect(loadMore).toHaveBeenCalledTimes(1);
});

test('checks the content size again when the container is replaced', () => {
  const firstContainer = createContainer({
    scrollHeight: 100,
    clientHeight: 100,
  });
  const loadMore = vi.fn();

  const { rerender } = renderHook(
    ({ container }) =>
      useInfiniteLoading({
        containerRef: container,
        loadMore,
        hasMore: true,
        isLoaded: true,
      }),
    { initialProps: { container: firstContainer } },
  );

  expect(loadMore).toHaveBeenCalledTimes(1);

  rerender({
    container: createContainer({ scrollHeight: 100, clientHeight: 100 }),
  });

  expect(loadMore).toHaveBeenCalledTimes(2);
});

test('follows a ref container replaced in a later commit', () => {
  const loadMore = vi.fn();
  const controls: { setKey: (key: string) => void } = { setKey: () => {} };

  function Component() {
    const [key, setKey] = useState('a');
    controls.setKey = setKey;
    const containerRef = useRef<HTMLDivElement>(null);
    useInfiniteLoading({
      containerRef,
      loadMore,
      hasMore: true,
      isLoaded: true,
    });
    return (
      <div
        key={key}
        ref={containerRef}
        data-testid={key}
      />
    );
  }

  const { getByTestId } = render(<Component />);
  const first = getByTestId('a');

  act(() => {
    controls.setKey('b');
  });
  const second = getByTestId('b');

  for (const element of [first, second]) {
    Object.defineProperty(element, 'scrollHeight', { value: 1000 });
    Object.defineProperty(element, 'clientHeight', { value: 100 });
  }

  scrollTo(first, 900);
  expect(loadMore).not.toHaveBeenCalled();

  scrollTo(second, 900);
  expect(loadMore).toHaveBeenCalledTimes(1);
});

test('does not measure the previous container when switching refs as loading ends', () => {
  const previous = createContainer({ scrollHeight: 100, clientHeight: 100 });
  const next = createContainer({ scrollHeight: 1000, clientHeight: 100 });
  const previousRef = { current: previous };
  const nextRef = { current: next };
  const loadMore = vi.fn();

  const { rerender } = renderHook(
    ({ containerRef, isLoaded }) =>
      useInfiniteLoading({ containerRef, loadMore, hasMore: true, isLoaded }),
    { initialProps: { containerRef: previousRef, isLoaded: false } },
  );

  rerender({ containerRef: nextRef, isLoaded: true });

  expect(loadMore).not.toHaveBeenCalled();
});

test('measures only the attached container when a ref moves as loading ends', () => {
  const previous = createContainer({ scrollHeight: 100, clientHeight: 100 });
  const next = createContainer({ scrollHeight: 100, clientHeight: 100 });
  const containerRef: { current: HTMLElement | null } = { current: previous };
  const loadMore = vi.fn();

  const { rerender } = renderHook(
    ({ isLoaded }) =>
      useInfiniteLoading({ containerRef, loadMore, hasMore: true, isLoaded }),
    { initialProps: { isLoaded: false } },
  );

  containerRef.current = next;
  rerender({ isLoaded: true });

  expect(loadMore).toHaveBeenCalledTimes(1);
});

describe('re-checks the fill when the content changes', () => {
  const resizeCallbacks = new Set<() => void>();
  const observed = new Map<Element, string | undefined>();

  class FakeResizeObserver {
    callback: () => void;

    constructor(callback: () => void) {
      this.callback = callback;
      resizeCallbacks.add(callback);
    }

    observe(element: Element, options?: { box?: string }) {
      observed.set(element, options?.box);
    }

    unobserve(element: Element) {
      observed.delete(element);
    }

    disconnect() {
      resizeCallbacks.delete(this.callback);
      observed.clear();
    }
  }

  function triggerResize() {
    for (const callback of resizeCallbacks) callback();
  }

  type FakeMutationRecord = {
    target: Node;
    addedNodes: Node[];
    removedNodes: Node[];
  };

  const mutationCallbacks = new Map<
    object,
    {
      target: Node;
      subtree: boolean;
      callback: (records: FakeMutationRecord[]) => void;
    }
  >();

  // happy-dom delivers mutation records with a timer that can fire after the
  // test awaits it, so records are delivered by `mutate` like a browser would
  class FakeMutationObserver {
    callback: (records: FakeMutationRecord[]) => void;

    constructor(callback: (records: FakeMutationRecord[]) => void) {
      this.callback = callback;
    }

    observe(target: Node, options?: { subtree?: boolean }) {
      mutationCallbacks.set(this, {
        target,
        subtree: options?.subtree ?? false,
        callback: this.callback,
      });
    }

    disconnect() {
      mutationCallbacks.delete(this);
    }
  }

  function deliverMutation(
    target: Node,
    record: { addedNodes: Node[]; removedNodes: Node[] },
  ) {
    for (const observer of [...mutationCallbacks.values()]) {
      const isObserved =
        observer.target === target
        || (observer.subtree && observer.target.contains(target));

      if (isObserved) observer.callback([{ target, ...record }]);
    }
  }

  // `parent` is the element whose children `change` adds or removes
  function mutate(parent: Element, change: () => void) {
    const before = [...parent.children];
    change();
    const after = [...parent.children];

    deliverMutation(parent, {
      addedNodes: after.filter((child) => !before.includes(child)),
      removedNodes: before.filter((child) => !after.includes(child)),
    });
  }

  beforeEach(() => {
    resizeCallbacks.clear();
    observed.clear();
    mutationCallbacks.clear();
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.stubGlobal('MutationObserver', FakeMutationObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function createSizedElement(height: number) {
    const element = document.createElement('div');
    let currentHeight = height;
    Object.defineProperty(element, 'offsetHeight', {
      get: () => currentHeight,
    });
    return {
      element,
      setHeight: (newHeight: number) => {
        currentHeight = newHeight;
      },
    };
  }

  function createContainerWithContent(contentHeights: number[]) {
    const element = document.createElement('div');
    const viewHeight = 100;
    let laidOutHeight: number | null = null;
    Object.defineProperty(element, 'clientHeight', { value: viewHeight });
    Object.defineProperty(element, 'scrollHeight', {
      get: () => {
        if (laidOutHeight !== null) return Math.max(laidOutHeight, viewHeight);
        let total = 0;
        for (const child of element.children) {
          total +=
            child instanceof HTMLElement
              ? child.offsetHeight
              : child.getBoundingClientRect().height;
        }
        return Math.max(total, viewHeight);
      },
    });
    const children = contentHeights.map((height) => {
      const child = createSizedElement(height);
      element.appendChild(child.element);
      return child;
    });
    document.body.appendChild(element);
    return {
      container: element,
      children,
      // lays the children out in a layout other than a single column
      setLaidOutHeight: (height: number) => {
        laidOutHeight = height;
      },
    };
  }

  function renderInfiniteLoading(container: HTMLElement, loadMore: () => void) {
    return renderHook(
      ({ hasMore }) =>
        useInfiniteLoading({
          containerRef: container,
          loadMore,
          hasMore,
          isLoaded: true,
        }),
      { initialProps: { hasMore: true } },
    );
  }

  test('loads more when the content grows without filling the container', () => {
    const { container, children } = createContainerWithContent([40]);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    expect(loadMore).toHaveBeenCalledTimes(1);

    children[0]?.setHeight(70);
    triggerResize();

    expect(loadMore).toHaveBeenCalledTimes(2);
  });

  test('does not load again when a resize reports the same content size', () => {
    const { container } = createContainerWithContent([40]);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    triggerResize();
    triggerResize();

    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  test('stops loading once the content fills the container', () => {
    const { container, children } = createContainerWithContent([40]);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);

    children[0]?.setHeight(200);
    triggerResize();

    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  test('loads more when children are added without filling the container', () => {
    const { container } = createContainerWithContent([20, 20]);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    expect(loadMore).toHaveBeenCalledTimes(1);

    const added = createSizedElement(20);
    mutate(container, () => container.appendChild(added.element));

    expect(observed.get(added.element)).toBe('border-box');
    expect(loadMore).toHaveBeenCalledTimes(2);

    // the first notification for the added child reports the size already checked
    triggerResize();
    expect(loadMore).toHaveBeenCalledTimes(2);
  });

  test('loads more when removing children stops the content filling the container', () => {
    const { container, children } = createContainerWithContent([60, 60]);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    expect(loadMore).not.toHaveBeenCalled();

    const removed = children[1]?.element;
    assert(removed);
    mutate(container, () => removed.remove());

    expect(observed.has(removed)).toBe(false);
    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  test('loads more when the list is replaced by a shorter one that does not fill the container', () => {
    const { container } = createContainerWithContent([30, 30, 30]);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    expect(loadMore).toHaveBeenCalledTimes(1);

    // e.g. a filter served from the cache
    mutate(container, () =>
      container.replaceChildren(createSizedElement(30).element),
    );

    expect(loadMore).toHaveBeenCalledTimes(2);
  });

  test('keeps loading when a loading row is replaced by a shorter page', () => {
    const { container } = createContainerWithContent([40]);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    expect(loadMore).toHaveBeenCalledTimes(1);

    const loadingRow = createSizedElement(40).element;
    mutate(container, () => container.appendChild(loadingRow));
    expect(loadMore).toHaveBeenCalledTimes(2);

    mutate(container, () =>
      loadingRow.replaceWith(createSizedElement(20).element),
    );

    expect(loadMore).toHaveBeenCalledTimes(3);
  });

  test('keeps loading when a loading row is replaced by a page of the same height', () => {
    const { container } = createContainerWithContent([40]);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    expect(loadMore).toHaveBeenCalledTimes(1);

    const loadingRow = createSizedElement(40).element;
    mutate(container, () => container.appendChild(loadingRow));
    expect(loadMore).toHaveBeenCalledTimes(2);

    const page = createSizedElement(40).element;
    mutate(container, () => loadingRow.replaceWith(page));
    expect(loadMore).toHaveBeenCalledTimes(3);

    // the first notification for the new page reports the size already checked
    triggerResize();
    expect(loadMore).toHaveBeenCalledTimes(3);
  });

  test('loads more when one child grows as much as another shrinks', () => {
    const { container, children } = createContainerWithContent([40, 40]);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    expect(loadMore).toHaveBeenCalledTimes(1);

    // the items wrapper grows with a new page while the footer shrinks
    children[0]?.setHeight(70);
    children[1]?.setHeight(10);
    triggerResize();

    expect(loadMore).toHaveBeenCalledTimes(2);
  });

  test('loads more when an svg child grows without filling the container', () => {
    const { container } = createContainerWithContent([40]);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    let svgHeight = 20;
    Object.defineProperty(svg, 'getBoundingClientRect', {
      value: () => new DOMRect(0, 0, 100, svgHeight),
    });
    container.appendChild(svg);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    expect(loadMore).toHaveBeenCalledTimes(1);

    svgHeight = 50;
    triggerResize();

    expect(loadMore).toHaveBeenCalledTimes(2);
  });

  test('loads more when items are added inside a wrapper stretched to fill the container', () => {
    // a wrapper with `min-height: 100%` keeps the container height while the
    // items inside it are shorter
    const { container } = createContainerWithContent([100]);
    const wrapper = container.firstElementChild;
    assert(wrapper);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    expect(loadMore).toHaveBeenCalledTimes(1);

    mutate(wrapper, () => wrapper.appendChild(createSizedElement(20).element));

    expect(observed.size).toBe(2);
    expect(loadMore).toHaveBeenCalledTimes(2);
  });

  test('keeps observing a child that is removed and added back in one mutation', () => {
    const { container, children } = createContainerWithContent([40]);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    expect(loadMore).toHaveBeenCalledTimes(1);

    const kept = children[0];
    assert(kept);

    // `replaceChildren` with a current child can report it in both lists
    container.replaceChildren(kept.element);
    deliverMutation(container, {
      addedNodes: [kept.element],
      removedNodes: [kept.element],
    });
    expect(observed.has(kept.element)).toBe(true);
    const callsBeforeResize = loadMore.mock.calls.length;

    kept.setHeight(70);
    triggerResize();
    expect(loadMore).toHaveBeenCalledTimes(callsBeforeResize + 1);
  });

  test('loads more when a reflow stops the content filling the container', () => {
    const { container, setLaidOutHeight } = createContainerWithContent([
      60, 60,
    ]);
    const loadMore = vi.fn();

    renderInfiniteLoading(container, loadMore);
    expect(loadMore).not.toHaveBeenCalled();

    // the container gets wider and the two cards move to a single row
    setLaidOutHeight(60);
    triggerResize();

    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  test('does not load from a notification delivered after loading ends', () => {
    const { container, children } = createContainerWithContent([40]);
    const loadMore = vi.fn();

    const { rerender } = renderHook(
      ({ hasMore }) => {
        useInfiniteLoading({
          containerRef: container,
          loadMore,
          hasMore,
          isLoaded: true,
        });
        // a notification for the last page, delivered after the commit and
        // before the observers are disconnected
        useLayoutEffect(() => {
          if (hasMore) return;
          children[0]?.setHeight(70);
          triggerResize();
        }, [hasMore]);
      },
      { initialProps: { hasMore: true } },
    );
    expect(loadMore).toHaveBeenCalledTimes(1);

    rerender({ hasMore: false });

    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  test('stops observing when there is nothing more to load', () => {
    const { container, children } = createContainerWithContent([40]);
    const loadMore = vi.fn();

    const { rerender } = renderInfiniteLoading(container, loadMore);
    rerender({ hasMore: false });

    children[0]?.setHeight(70);
    triggerResize();
    mutate(container, () =>
      container.appendChild(createSizedElement(20).element),
    );

    expect(resizeCallbacks.size).toBe(0);
    expect(mutationCallbacks.size).toBe(0);
    expect(loadMore).toHaveBeenCalledTimes(1);
  });
});
