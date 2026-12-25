/**
 * Shared client events.
 *
 * - Any element with data-rm-open-topic="<id>" dispatches `rm:open-topic` on document. Import this
 *   module from any widget that renders such elements.
 * - onMount() runs a widget's set-up on every matching element now and in content mounted later
 *   (`rm:mount`, fired by ./sheet when a panel is first opened).
 */
declare global {
  interface Window {
    __rmOpenTopic?: boolean;
  }
}
if (typeof window !== 'undefined' && !window.__rmOpenTopic) {
  window.__rmOpenTopic = true;
  document.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-rm-open-topic]');
    const id = el?.dataset.rmOpenTopic;
    if (!id) return;
    e.preventDefault();
    document.dispatchEvent(new CustomEvent('rm:open-topic', { detail: { id } }));
  });
}

/** Calls `init` once for each element matching `selector`, now and whenever content is mounted. */
export function onMount<T extends HTMLElement = HTMLElement>(selector: string, init: (el: T) => void) {
  const done = new WeakSet<Element>();
  const run = (root: ParentNode) => {
    const els = [...root.querySelectorAll<T>(selector)];
    if (root instanceof Element && root.matches(selector)) els.unshift(root as T);
    els.forEach((el) => {
      if (done.has(el)) return;
      done.add(el);
      init(el);
    });
  };
  run(document);
  document.addEventListener('rm:mount', (e) => run((e as CustomEvent<{ root: Element }>).detail.root));
}
