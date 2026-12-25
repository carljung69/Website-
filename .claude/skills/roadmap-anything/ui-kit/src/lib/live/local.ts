/**
 * The progress on this device, as one copy that can leave it and come back: a backup file
 * (backup.ts) or the artifact database (sync.ts). Progress is every `<key>:` entry but the
 * device-only ones; `<key>:stamps` holds when each entry was last written or removed (LiveBoot).
 *
 * Two copies merge key by key, the newer write winning, so a session logged offline on one device
 * survives a newer copy from another device. A key removed later than it was written elsewhere
 * stays removed.
 */
import { KEY } from './data';

const LS = localStorage;
const DEVICE = [':mode', ':updated', ':stamps', ':backed-up'];
const isProgress = (k: string) => k.startsWith(`${KEY}:`) && !DEVICE.some((d) => k.endsWith(d));

export interface Copy {
  /** key → stored string */
  data: Record<string, string>;
  /** key → ISO time of its last write or removal */
  stamps: Record<string, string>;
  /** newest stamp */
  updated: string;
}

const readStamps = (): Record<string, string> => {
  try {
    return JSON.parse(LS.getItem(`${KEY}:stamps`) ?? '{}') ?? {};
  } catch {
    return {};
  }
};

/** This device's copy. Entries written before stamps existed take the last-change time. */
export function snapshot(): Copy {
  const data: Record<string, string> = {};
  for (let i = 0; i < LS.length; i++) {
    const k = LS.key(i)!;
    if (isProgress(k)) data[k] = LS.getItem(k)!;
  }
  const updated = LS.getItem(`${KEY}:updated`) ?? '';
  const stamps = readStamps();
  for (const k of Object.keys(data)) stamps[k] ??= updated;
  return { data, stamps, updated };
}

/** True when the copy has any progress in it. */
export const hasProgress = (c: Copy) => Object.keys(c.data).length > 0;

/** Key by key, the newer side wins; a missing stamp counts as the copy's `updated`. */
export function merge(a: Copy, b: Copy): Copy {
  const data: Record<string, string> = {},
    stamps: Record<string, string> = {};
  const keys = new Set([
    ...Object.keys(a.stamps),
    ...Object.keys(b.stamps),
    ...Object.keys(a.data),
    ...Object.keys(b.data),
  ]);
  for (const k of keys) {
    if (!isProgress(k)) continue;
    const ta = a.stamps[k] ?? (k in a.data ? a.updated : ''),
      tb = b.stamps[k] ?? (k in b.data ? b.updated : '');
    const win = tb > ta ? b : a;
    stamps[k] = tb > ta ? tb : ta;
    if (k in win.data) data[k] = win.data[k];
  }
  const updated = [a.updated, b.updated].sort().pop() ?? '';
  return { data, stamps, updated };
}

/** True when applying `c` would change what this device has. */
export function differs(c: Copy): boolean {
  const mine = snapshot().data;
  const ks = new Set([...Object.keys(mine), ...Object.keys(c.data)]);
  for (const k of ks) if (mine[k] !== c.data[k]) return true;
  return false;
}

/**
 * Makes `c` this device's progress, without the storage hook (no stamps, no events), then the
 * caller reloads so every widget reads it.
 */
export function apply(c: Copy) {
  type Raw = { raw?: (this: Storage, ...a: string[]) => void };
  const set = (Storage.prototype.setItem as unknown as Raw).raw ?? Storage.prototype.setItem,
    del = (Storage.prototype.removeItem as unknown as Raw).raw ?? Storage.prototype.removeItem;
  for (const k of Object.keys(snapshot().data)) if (!(k in c.data)) del.call(LS, k);
  for (const [k, v] of Object.entries(c.data)) set.call(LS, k, v);
  set.call(LS, `${KEY}:stamps`, JSON.stringify(c.stamps));
  set.call(LS, `${KEY}:updated`, c.updated);
}
