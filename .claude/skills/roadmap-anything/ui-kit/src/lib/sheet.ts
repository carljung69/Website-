/**
 * Side sheets (components/primitives/Sheet.astro). A sheet shows one panel at a time. Panels wait
 * in `<template data-rm-sheet-tpl="id">` and are mounted the first time they are opened, so a
 * page with hundreds of topics does not build hundreds of hidden panels at load.
 *
 * Mounting fires `rm:mount` on document with `{ root }`; widgets that live inside panels
 * initialise through onMount() (./events) and so work in a sheet and on the page alike.
 */
declare global {
  interface Window {
    __rmSheets?: boolean;
  }
}

const panelOf = (dlg: HTMLDialogElement, id: string) =>
  [...dlg.querySelectorAll<HTMLElement>('[data-rm-sheet-panel]')].find((p) => p.dataset.rmSheetPanel === id);

function mount(dlg: HTMLDialogElement, id: string) {
  const tpl = [...dlg.querySelectorAll<HTMLTemplateElement>('template[data-rm-sheet-tpl]')].find(
    (t) => t.dataset.rmSheetTpl === id,
  );
  if (!tpl) return undefined;
  tpl.replaceWith(tpl.content.cloneNode(true));
  const panel = panelOf(dlg, id);
  if (panel) document.dispatchEvent(new CustomEvent('rm:mount', { detail: { root: panel } }));
  return panel;
}

/** Shows panel `id` of a sheet, mounting it first if needed. False when the sheet has no such panel. */
export function openPanel(dlg: HTMLDialogElement, id: string): boolean {
  const panel = panelOf(dlg, id) ?? mount(dlg, id);
  if (!panel) return false;
  dlg.querySelectorAll<HTMLElement>('[data-rm-sheet-panel]').forEach((p) => (p.hidden = p !== panel));
  dlg.querySelector('.rm-sheet__body')?.scrollTo(0, 0);
  if (!dlg.open) dlg.showModal();
  return true;
}

// Every sheet closes on Esc (native), its close button, or a click on the backdrop.
if (typeof window !== 'undefined' && !window.__rmSheets) {
  window.__rmSheets = true;
  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const dlg = t.closest<HTMLDialogElement>('dialog.rm-sheet');
    if (dlg && (t === dlg || t.closest('[data-rm-close]'))) dlg.close();
  });
}
