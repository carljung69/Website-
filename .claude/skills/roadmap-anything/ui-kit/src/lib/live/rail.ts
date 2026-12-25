/** The track rail (live/TrackRail.astro): lane progress, the track in view and jumps to a track. */
import { $, $$ } from './dom';

const rail = $('[data-lv-rail]');
const tracks = rail ? $$<HTMLButtonElement>('[data-lv-track]', rail) : [];
const pill = rail ? $('.lv-rail__pill', rail) : null;
const scroller = rail ? $('.lv-rail__scroll', rail) : null;
const lanesEl = () => $('.rm-lanes');
let active = 0;

/** Each track's ring and count, from the rows the lane map has already painted. */
export function paintRail() {
  if (!rail) return;
  $$('.rm-lanes__lane').forEach((lane, i) => {
    const btn = tracks[i];
    if (!btn) return;
    const rows = $$('.rm-lanes__row', lane);
    const done = rows.filter((r) => r.dataset.status === 'done').length;
    $('[data-lv-done]', btn)!.textContent = String(done);
    $('.lv-rail__ring', btn)!.style.setProperty('--_p', String(rows.length ? done / rows.length : 0));
    btn.toggleAttribute('data-done-all', rows.length > 0 && done === rows.length);
  });
}

function place(i: number, follow: boolean) {
  const btn = tracks[i];
  if (!btn || !pill) return;
  tracks.forEach((t, k) =>
    k === i ? t.setAttribute('aria-current', 'true') : t.removeAttribute('aria-current'),
  );
  pill.style.translate = `${btn.offsetLeft}px 0`;
  pill.style.width = `${btn.offsetWidth}px`;
  pill.style.setProperty('--_c', getComputedStyle(btn).getPropertyValue('--_c'));
  if (follow && scroller) {
    const l = btn.offsetLeft - 16,
      r = btn.offsetLeft + btn.offsetWidth + 16 - scroller.clientWidth;
    if (scroller.scrollLeft > l) scroller.scrollTo({ left: l, behavior: 'smooth' });
    else if (scroller.scrollLeft < r) scroller.scrollTo({ left: r, behavior: 'smooth' });
  }
}

/**
 * The lane in view: the one nearest a probe that slides from the map's left edge to its right edge
 * as it scrolls, so the first and last tracks are reachable however many lanes fit on screen.
 */
function inView() {
  const el = lanesEl();
  if (!el) return 0;
  const box = el.getBoundingClientRect();
  const room = el.scrollWidth - el.clientWidth;
  const probe = box.left + box.width * (room > 0 ? el.scrollLeft / room : 0);
  let best = 0,
    near = Infinity;
  $$('.rm-lanes__head').forEach((h, i) => {
    const r = h.getBoundingClientRect();
    const d = probe < r.left ? r.left - probe : probe > r.right ? probe - r.right : 0;
    if (d < near) {
      near = d;
      best = i;
    }
  });
  return best;
}

let pinned = 0;
function sync() {
  if (performance.now() < pinned) return;
  const i = inView();
  if (i !== active || !rail?.hasAttribute('data-ready')) {
    active = i;
    place(i, true);
  }
}

/** Brings a track's first unfinished phase into view, even in a sparse column. */
function jump(i: number) {
  const lane = $$('.rm-lanes__lane')[i];
  const head = $$('.rm-lanes__head')[i];
  if (!lane) return;
  active = i;
  pinned = performance.now() + 1000; // the smooth scroll below must not move the pill elsewhere
  place(i, true);
  const card = $('.rm-lanes__card:not([data-state="done"])', lane) ?? $('.rm-lanes__card', lane);
  if (!card) return;
  card.tabIndex = -1;
  card.focus({ preventScroll: true });
  card.scrollIntoView({
    block: 'start',
    inline: 'center',
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
  if (head) {
    head.removeAttribute('data-lv-flash');
    void head.offsetWidth;
    head.setAttribute('data-lv-flash', '');
  }
}

export function startRail() {
  if (!rail) return;
  tracks.forEach((t, i) => t.addEventListener('click', () => jump(i)));
  rail.addEventListener('keydown', (e) => {
    const k = e.key;
    const i = tracks.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0 || (k !== 'ArrowRight' && k !== 'ArrowLeft')) return;
    e.preventDefault();
    tracks[(i + (k === 'ArrowRight' ? 1 : -1) + tracks.length) % tracks.length].focus();
  });
  let raf = 0;
  const later = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(sync);
  };
  lanesEl()?.addEventListener('scroll', later, { passive: true });
  window.addEventListener('resize', () => place(active, false));
  // The map view starts hidden: measure once it shows.
  new ResizeObserver(() => {
    if (!rail.offsetWidth) return;
    place((active = inView()), false);
    requestAnimationFrame(() => rail.setAttribute('data-ready', ''));
  }).observe(rail);
}
