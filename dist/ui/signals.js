let activeComputation = null;
let batchDepth = 0;
const pendingEffects = new Set();
function cleanupComputation(comp) {
    for (const fn of comp.cleanups) {
        fn();
    }
    comp.cleanups.length = 0;
    for (const depSet of comp.deps) {
        depSet.delete(comp);
    }
    comp.deps.clear();
}
function scheduleComputation(comp) {
    if (batchDepth > 0) {
        pendingEffects.add(comp);
    }
    else {
        comp.execute();
    }
}
export function batch(fn) {
    batchDepth++;
    try {
        return fn();
    }
    finally {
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
export function untrack(fn) {
    const prev = activeComputation;
    activeComputation = null;
    try {
        return fn();
    }
    finally {
        activeComputation = prev;
    }
}
export function signal(initialValue, equals = Object.is) {
    let current = initialValue;
    const subscribers = new Set();
    const track = () => {
        if (activeComputation) {
            subscribers.add(activeComputation);
            activeComputation.deps.add(subscribers);
        }
    };
    const notify = () => {
        if (subscribers.size === 0)
            return;
        const snapshot = Array.from(subscribers);
        for (const sub of snapshot) {
            scheduleComputation(sub);
        }
    };
    return {
        get value() {
            track();
            return current;
        },
        set value(next) {
            if (!equals(current, next)) {
                current = next;
                notify();
            }
        },
        get() {
            track();
            return current;
        },
        peek() {
            return current;
        },
        set(next) {
            if (!equals(current, next)) {
                current = next;
                notify();
            }
        },
        update(updater) {
            const next = updater(current);
            if (!equals(current, next)) {
                current = next;
                notify();
            }
        },
    };
}
export function computed(derive, equals = Object.is) {
    const out = signal(undefined, equals);
    let initialized = false;
    const comp = {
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
            }
            finally {
                activeComputation = prev;
            }
        },
    };
    comp.execute();
    return out;
}
export function effect(fn) {
    let disposed = false;
    const comp = {
        deps: new Set(),
        cleanups: [],
        execute: () => {
            if (disposed)
                return;
            cleanupComputation(comp);
            const prev = activeComputation;
            activeComputation = comp;
            try {
                const cleanup = fn();
                if (typeof cleanup === "function") {
                    comp.cleanups.push(cleanup);
                }
            }
            finally {
                activeComputation = prev;
            }
        },
    };
    comp.execute();
    return () => {
        if (disposed)
            return;
        disposed = true;
        pendingEffects.delete(comp);
        cleanupComputation(comp);
    };
}
export function isReactiveSignal(val) {
    return (typeof val === "object" &&
        val !== null &&
        "peek" in val &&
        typeof val.peek === "function");
}
/**
 * Binds either a static value, a Signal, or a reactive getter function to a sink.
 * Returns a DisposeFn if a reactive subscription was created.
 */
export function bindProp(source, apply) {
    if (source === undefined)
        return null;
    if (isReactiveSignal(source)) {
        return effect(() => {
            apply(source.get());
        });
    }
    if (typeof source === "function") {
        return effect(() => {
            apply(source());
        });
    }
    apply(source);
    return null;
}
