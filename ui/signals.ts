export type DisposeFn = () => void;
export type EffectFn = () => void | DisposeFn;

interface Computation {
  execute: () => void;
  deps: Set<Set<Computation>>;
  cleanups: DisposeFn[];
}

let activeComputation: Computation | null = null;
let batchDepth = 0;
const pendingEffects = new Set<Computation>();

function cleanupComputation(comp: Computation): void {
  for (const fn of comp.cleanups) {
    fn();
  }
  comp.cleanups.length = 0;

  for (const depSet of comp.deps) {
    depSet.delete(comp);
  }
  comp.deps.clear();
}

function scheduleComputation(comp: Computation): void {
  if (batchDepth > 0) {
    pendingEffects.add(comp);
  } else {
    comp.execute();
  }
}

export function batch<T>(fn: () => T): T {
  batchDepth++;
  try {
    return fn();
  } finally {
    batchDepth--;
    if (batchDepth === 0 && pendingEffects.size > 0) {
      const queue = Array.from(pendingEffects);
      pendingEffects.clear();
      for (const comp of queue) {
        comp.execute();
      }
    }
  }
}

export function untrack<T>(fn: () => T): T {
  const prev = activeComputation;
  activeComputation = null;
  try {
    return fn();
  } finally {
    activeComputation = prev;
  }
}

export interface ReadonlySignal<T> {
  readonly value: T;
  get(): T;
  peek(): T;
}

export interface Signal<T> extends ReadonlySignal<T> {
  value: T;
  set(next: T): void;
  update(updater: (prev: T) => T): void;
}

export function signal<T>(
  initialValue: T,
  equals: (a: T, b: T) => boolean = Object.is
): Signal<T> {
  let current = initialValue;
  const subscribers = new Set<Computation>();

  const track = () => {
    if (activeComputation) {
      subscribers.add(activeComputation);
      activeComputation.deps.add(subscribers);
    }
  };

  const notify = () => {
    if (subscribers.size === 0) return;
    const snapshot = Array.from(subscribers);
    for (const sub of snapshot) {
      scheduleComputation(sub);
    }
  };

  return {
    get value(): T {
      track();
      return current;
    },
    set value(next: T) {
      if (!equals(current, next)) {
        current = next;
        notify();
      }
    },
    get(): T {
      track();
      return current;
    },
    peek(): T {
      return current;
    },
    set(next: T): void {
      if (!equals(current, next)) {
        current = next;
        notify();
      }
    },
    update(updater: (prev: T) => T): void {
      const next = updater(current);
      if (!equals(current, next)) {
        current = next;
        notify();
      }
    },
  };
}

export function computed<T>(
  derive: () => T,
  equals: (a: T, b: T) => boolean = Object.is
): ReadonlySignal<T> {
  const out = signal<T>(undefined as unknown as T, equals);
  let initialized = false;

  const comp: Computation = {
    deps: new Set(),
    cleanups: [],
    execute: () => {
      cleanupComputation(comp);
      const prev = activeComputation;
      activeComputation = comp;
      try {
        const next = derive();
        if (!initialized || !equals(out.peek(), next)) {
          initialized = true;
          out.set(next);
        }
      } finally {
        activeComputation = prev;
      }
    },
  };

  comp.execute();
  return out;
}

export function effect(fn: EffectFn): DisposeFn {
  let disposed = false;

  const comp: Computation = {
    deps: new Set(),
    cleanups: [],
    execute: () => {
      if (disposed) return;
      cleanupComputation(comp);
      const prev = activeComputation;
      activeComputation = comp;
      try {
        const cleanup = fn();
        if (typeof cleanup === "function") {
          comp.cleanups.push(cleanup);
        }
      } finally {
        activeComputation = prev;
      }
    },
  };

  comp.execute();

  return () => {
    if (disposed) return;
    disposed = true;
    pendingEffects.delete(comp);
    cleanupComputation(comp);
  };
}

export type ReactiveProp<T> = T | ReadonlySignal<T> | (() => T);

export function isReactiveSignal<T>(
  val: unknown
): val is ReadonlySignal<T> {
  return (
    typeof val === "object" &&
    val !== null &&
    "peek" in val &&
    typeof (val as ReadonlySignal<T>).peek === "function"
  );
}

/**
 * Binds either a static value, a Signal, or a reactive getter function to a sink.
 * Returns a DisposeFn if a reactive subscription was created.
 */
export function bindProp<T>(
  source: ReactiveProp<T> | undefined,
  apply: (value: T) => void
): DisposeFn | null {
  if (source === undefined) return null;

  if (isReactiveSignal<T>(source)) {
    return effect(() => {
      apply(source.get());
    });
  }

  if (typeof source === "function") {
    return effect(() => {
      apply((source as () => T)());
    });
  }

  apply(source);
  return null;
}