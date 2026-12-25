/**
 * Sync with the artifact database. The page is local first: progress lives in this browser and
 * the page works without a connection. When it runs as a published artifact with a `db`
 * capability, a second copy lives in the database. On load the two merge key by key (local.ts,
 * the newer write wins), so progress made offline on one device is not lost to a newer copy from
 * another; then every save is pushed. Without the database, or when it fails, nothing is lost:
 * the page says so in the top bar and keeps saving here.
 */
import { KEY } from './data';
import { apply, differs, merge, snapshot, type Copy } from './local';
import { setStatus } from './backup';

/** The part of an artifact's `db` capability this page uses. */
interface SyncError {
  code?: string;
  message?: string;
}
interface Saved {
  kit?: string;
  stamps?: string;
  updated?: string;
  // the older page's copy
  status?: unknown;
  activity?: unknown;
  startDate?: string;
}
interface DocRef {
  set(data: Saved): Promise<void>;
  onSnapshot(next: (snap: { exists: boolean; data(): Saved }) => void, fail: (e: SyncError) => void): void;
}
declare global {
  interface Window {
    claude?: { use?: (cap: 'db') => Promise<{ doc(path: string): DocRef } | null> };
  }
}

const RELOAD = `${KEY}:sync-reload`;
const remoteCopy = (d: Saved): Copy | null => {
  if (!d.kit) return null;
  try {
    return {
      data: JSON.parse(d.kit) as Record<string, string>,
      stamps: d.stamps ? (JSON.parse(d.stamps) as Record<string, string>) : {},
      updated: d.updated ?? '',
    };
  } catch {
    return null;
  }
};

export async function startSync() {
  try {
    const db = window.claude?.use ? await window.claude.use('db') : null;
    if (!db) return setStatus('local');
    const ref = db.doc('progress/main');
    let first = true,
      timer = 0,
      chain: Promise<unknown> = Promise.resolve();
    const push = () => {
      setStatus('saving');
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const c = snapshot();
        chain = chain
          .then(() =>
            ref.set({
              kit: JSON.stringify(c.data),
              stamps: JSON.stringify(c.stamps),
              updated: c.updated || new Date().toISOString(),
            }),
          )
          .then(
            () => setStatus('synced'),
            (e: SyncError) => setStatus('error', e?.code ?? e?.message),
          );
      }, 600);
    };
    ref.onSnapshot(
      (snap) => {
        if (!first) return;
        first = false;
        const d = snap.exists ? snap.data() : null;
        const reloaded = sessionStorage.getItem(RELOAD);
        const remote = d ? remoteCopy(d) : null;
        if (remote && !reloaded) {
          // Merge, and reload only when the database had something this device did not.
          const merged = merge(snapshot(), remote);
          if (differs(merged)) {
            apply(merged);
            sessionStorage.setItem(RELOAD, '1');
            location.reload();
            return;
          }
        }
        if (!d?.kit && d?.status && !localStorage.getItem(`${KEY}:migrated`) && !reloaded) {
          // A database copy from the old page: hand it to the migration and reload.
          localStorage.setItem(`${KEY}.v1`, JSON.stringify(d.status));
          if (d.activity) localStorage.setItem(`${KEY}.activity`, JSON.stringify(d.activity));
          if (d.startDate) localStorage.setItem(`${KEY}.start`, d.startDate);
          sessionStorage.setItem(RELOAD, '1');
          location.reload();
          return;
        }
        sessionStorage.removeItem(RELOAD);
        push();
      },
      (e) => setStatus('error', e?.code ?? 'no connection'),
    );
    document.addEventListener('rm:store', push);
  } catch {
    setStatus('local');
  }
}
