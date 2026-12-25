/** The views (Today, Roadmap, Plan, Goals): one tab each, one #hash each, with back and forward. */
import { $, $$ } from './dom';

const tabs = $$('.lv-views [data-rm-tab]');
const VIEWS = tabs.map((t) => t.dataset.rmTab!);
const ALIAS: Record<string, string> = {
  overview: 'today',
  check: 'today',
  review: 'today',
  week: 'plan',
  schedule: 'plan',
  roles: 'goals',
};
const viewOf = (hash: string) => {
  const h = hash.replace(/^#/, '');
  const v = ALIAS[h] ?? h;
  return VIEWS.includes(v) ? v : 'today';
};
let first = true;
export const go = (id: string) => {
  const t = tabs.find((x) => x.dataset.rmTab === id);
  if (t && t.getAttribute('aria-selected') !== 'true') t.click();
};
document.addEventListener('rm:tab', (e) => {
  const id = (e as CustomEvent).detail.id as string;
  if (!VIEWS.includes(id)) return;
  if (!first && location.hash.slice(1) !== id) history.pushState(null, '', `#${id}`);
  if (!first) window.scrollTo({ top: 0 });
  if (id === 'map') $('.rm-lanes')?.dispatchEvent(new Event('toggle')); // place the cards now that they have a size
});

/** Shows the view in the URL (or Today), then follows hash changes and back/forward. */
export function startViews() {
  const want = viewOf(location.hash);
  go(want);
  history.replaceState(null, '', `#${want}`);
  first = false;
  const route = () => go(viewOf(location.hash));
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
}
