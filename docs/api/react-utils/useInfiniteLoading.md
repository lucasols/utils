[@ls-stack/react-utils](modules.md) / useInfiniteLoading

# useInfiniteLoading

## Functions

### useInfiniteLoading()

```ts
function useInfiniteLoading(__namedParameters): void;
```

Defined in: [react-utils/src/useInfiniteLoading.ts:72](https://github.com/lucasols/utils/blob/main/packages/react-utils/src/useInfiniteLoading.ts#L72)

Calls `loadMore` when the container is scrolled near its end, or when the
loaded content doesn't fill the container yet. The fill check runs again
whenever the container or its direct children change size, or elements are
added or removed anywhere inside the container, so content that changes
without filling the container keeps loading.

Set `isLoaded` to false while a load is in flight: the fill is checked again
when it turns true, even if the load added nothing to the container. Keeping
it true works only when every load changes the container's content (e.g. adds
a loading row), and `loadMore` must then ignore the calls made while a load
is in flight. Set `hasMore` to false or `disable` after a failed load,
otherwise a list that doesn't fill the container retries it.

`containerRef` can be a ref or the element itself. A ref is read again after
every commit of the component that uses the hook, pass the element (e.g. from
a `useState` callback ref) when it can be attached, replaced or removed by a
child component without this one re-rendering.

#### Parameters

##### \_\_namedParameters

###### containerRef

[`ElementTarget`](internalUtils/useCommittedElement.md#elementtarget)

###### disable?

`boolean`

###### hasMore

`boolean`

###### isLoaded

`boolean`

###### loadMore

() => `void`

###### triggerMargin?

`number` = `0`

#### Returns

`void`
