/**
 * "Your data" in the top bar (live/LiveTopBar.astro). The page is local first, so this is where
 * the person sees where their progress is and keeps it safe:
 *   - the save status (this browser, synced, or not synced and why; sync.ts sets it),
 *   - whether the browser may clear it, with a request to keep it (navigator.storage.persist),
 *   - a backup file to download, and restoring one here or on another device (merged key by key,
 *     the newer write winning, so a restore never undoes newer progress).
 * The menu shows a dot when there is progress newer than the last backup and the last one is a
 * week old (or there is none) and nothing syncs it.
 */
import { addDays, isoOf, longDate, today } from '../dates';
import { KEY, roadmap } from './data';
import { $ } from './dom';
import { apply, differs, hasProgress, merge, snapshot, type Copy } from './local';

type Mode = 'local' | 'saving' | 'synced' | 'error';
let mode: Mode = 'local',
  why = '';

const FORMAT = 'roadmap-progress';
const backedKey = `${KEY}:backed-up`;

const STATUS: Record<Mode, () => [short: string, long: string]> = {
  local: () => [
    'Saved on this device',
    'Your progress is saved in this browser on this device, and the page works offline. It does not leave the device unless you download a backup.',
  ],
  saving: () => ['Saving…', 'Saving on this device and to your Claude account.'],
  synced: () => [
    'Saved · synced',
    'Saved on this device and in your Claude account, so it is the same on every device where you open this page.',
  ],
  error: () => [
    'Saved on this device',
    `Saved on this device, but not synced (${why || 'no connection'}). Keep going: it syncs the next time the page opens with a connection.`,
  ],
};

/** Sets the save status (sync.ts). */
export function setStatus(m: Mode, detail = '') {
  mode = m;
  why = detail;
  paint();
}

function paint() {
  const root = $<HTMLDetailsElement>('[data-lv-data]');
  if (!root) return;
  const [short, long] = STATUS[mode]();
  root.dataset.mode = mode;
  $('[data-lv-save]', root)!.textContent = short;
  $('[data-lv-data-status]', root)!.textContent = long;
  const last = localStorage.getItem(backedKey) ?? '';
  const c = snapshot();
  const changed = hasProgress(c) && c.updated > last;
  $('[data-lv-data-last]', root)!.textContent = last
    ? `Last backup ${longDate(isoOf(new Date(last)))}.${changed ? ' There is newer progress since.' : ''}`
    : hasProgress(c)
      ? 'No backup yet.'
      : 'Nothing to back up yet.';
  // a week since the last backup, or since the first progress when there is none
  const since = last || Object.values(c.stamps).sort()[0] || '';
  const stale = !!since && isoOf(new Date(since)) <= addDays(today(), -7);
  root.toggleAttribute('data-nudge', mode !== 'synced' && changed && stale);
}

async function paintPersist() {
  const el = $('[data-lv-data-persist]');
  if (!el) return;
  const persisted = (await navigator.storage?.persisted?.()) ?? false;
  el.textContent = persisted
    ? 'This browser will not clear it on its own.'
    : 'Browsers can clear saved pages when space runs low or a site goes unused for a while. A backup keeps it safe.';
}

/** Asks the browser to keep this page's storage; some grant it quietly, some ask. */
const askPersist = () => navigator.storage?.persist?.().then(paintPersist, () => {});

function download() {
  const c = snapshot();
  const file = {
    format: FORMAT,
    version: 1,
    key: KEY,
    title: roadmap.title,
    saved: new Date().toISOString(),
    ...c,
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' }));
  a.download = `${KEY}-progress-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  localStorage.setItem(backedKey, file.saved);
  askPersist();
  say('Backup downloaded. Keep the file somewhere other than this browser.');
  paint();
}

async function restore(f: File) {
  let file: Partial<Copy> & { format?: string; key?: string; title?: string; saved?: string };
  try {
    file = JSON.parse(await f.text());
  } catch {
    return say('That file is not a backup from this page.');
  }
  if (file.format !== FORMAT || !file.data) return say('That file is not a backup from this page.');
  if (file.key !== KEY)
    return say(`That backup is for another roadmap${file.title ? ` (“${file.title}”)` : ''}.`);
  const merged = merge(snapshot(), {
    data: file.data,
    stamps: file.stamps ?? {},
    updated: file.updated ?? '',
  });
  if (!differs(merged)) return say('Nothing in that backup is newer than what is here.');
  apply(merged);
  if (file.saved) localStorage.setItem(backedKey, file.saved);
  location.reload();
}

const say = (msg: string) => {
  const el = $('[data-lv-data-msg]');
  if (el) el.textContent = msg;
};

export function startBackup() {
  const root = $<HTMLDetailsElement>('[data-lv-data]');
  if (!root) return;
  $('[data-lv-backup]', root)?.addEventListener('click', download);
  const input = $<HTMLInputElement>('[data-lv-restore-file]', root);
  $('[data-lv-restore]', root)?.addEventListener('click', () => input?.click());
  input?.addEventListener('change', () => {
    if (input.files?.[0]) void restore(input.files[0]);
    input.value = '';
  });
  // Close on Escape or a click outside, like a menu.
  document.addEventListener('click', (e) => {
    if (root.open && !root.contains(e.target as Node)) root.open = false;
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && root.open) {
      root.open = false;
      root.querySelector('summary')?.focus();
    }
  });
  root.addEventListener('toggle', () => root.open && void paintPersist());
  // The first logged session is the moment progress becomes worth keeping.
  document.addEventListener('rm:session', askPersist, { once: true });
  document.addEventListener('rm:store', paint);
  paint();
}
