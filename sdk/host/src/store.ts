/**
 * A read-only reactive value. It satisfies the Svelte store contract
 * (`subscribe` calls back immediately) and React's `useSyncExternalStore`
 * (`listen` + `get`, where `get` returns the same object until the value
 * changes). Methods are pre-bound, so they can be passed around detached.
 */
export interface Readable<T> {
  /** The current value. Stable identity until it changes. */
  get: () => T;
  /** Call `run` now and on every change. Returns an unsubscribe function. */
  subscribe: (run: (value: T) => void) => () => void;
  /** Call `fn` on every change (not now). Returns an unsubscribe function. */
  listen: (fn: (value: T) => void) => () => void;
}

export interface Writable<T> extends Readable<T> {
  set: (value: T) => void;
}

export function writable<T>(initial: T): Writable<T> {
  let value = initial;
  const listeners = new Set<(value: T) => void>();

  const listen = (fn: (value: T) => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };

  return {
    get: () => value,
    listen,
    subscribe: (run) => {
      run(value);
      return listen(run);
    },
    set: (next) => {
      if (Object.is(next, value)) return;
      value = next;
      // Iterate a copy: a listener may unsubscribe while we notify.
      for (const fn of Array.from(listeners)) fn(value);
    },
  };
}

/** A read-only view of a writable. */
export function readonly<T>(store: Writable<T>): Readable<T> {
  return { get: store.get, subscribe: store.subscribe, listen: store.listen };
}
