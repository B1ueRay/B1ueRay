/**
 * Reference-counted cache for GPU resources shared between car instances
 * (atlases, body kits of the same model). Traffic spawns many copies of the
 * same model, so they share geometry and textures; when the last user
 * releases a key the resource is disposed.
 */
interface Entry {
  value: unknown;
  refs: number;
  dispose: () => void;
}

const store = new Map<string, Entry>();

export function acquire<T>(key: string, make: () => T, dispose: (v: T) => void): T {
  let e = store.get(key);
  if (!e) {
    const value = make();
    e = { value, refs: 0, dispose: () => dispose(value) };
    store.set(key, e);
  }
  e.refs++;
  return e.value as T;
}

export function release(key: string): void {
  const e = store.get(key);
  if (!e) return;
  e.refs--;
  if (e.refs <= 0) {
    store.delete(key);
    e.dispose();
  }
}

/** Debug: number of live shared entries. */
export function cacheSize(): number {
  return store.size;
}

/** Tracks the keys one car holds so `dispose()` can release them all. */
export class Holder {
  private keys: string[] = [];
  get<T>(key: string, make: () => T, dispose: (v: T) => void): T {
    this.keys.push(key);
    return acquire(key, make, dispose);
  }
  releaseAll(): void {
    for (const k of this.keys) release(k);
    this.keys = [];
  }
}
