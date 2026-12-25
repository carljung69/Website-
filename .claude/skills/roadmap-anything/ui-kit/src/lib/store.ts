/**
 * Progress in localStorage, as JSON under `<storageKey>:<name>` (README, Events). Reads never
 * throw: a missing or damaged value gives the fallback, so one bad entry cannot break a page.
 */
export function load<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the page still works */
  }
}
