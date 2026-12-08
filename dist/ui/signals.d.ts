export type DisposeFn = () => void;
export type EffectFn = () => void | DisposeFn;
export declare function batch<T>(fn: () => T): T;
export declare function untrack<T>(fn: () => T): T;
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
export declare function signal<T>(initialValue: T, equals?: (a: T, b: T) => boolean): Signal<T>;
export declare function computed<T>(derive: () => T, equals?: (a: T, b: T) => boolean): ReadonlySignal<T>;
export declare function effect(fn: EffectFn): DisposeFn;
export type ReactiveProp<T> = T | ReadonlySignal<T> | (() => T);
export declare function isReactiveSignal<T>(val: unknown): val is ReadonlySignal<T>;
/**
 * Binds either a static value, a Signal, or a reactive getter function to a sink.
 * Returns a DisposeFn if a reactive subscription was created.
 */
export declare function bindProp<T>(source: ReactiveProp<T> | undefined, apply: (value: T) => void): DisposeFn | null;
