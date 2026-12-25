/** DOM helpers of the live layer. */
import { ICON_VIEWBOX, iconId, type IconName } from '../icons';

export const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) =>
  r.querySelector<T>(s);
export const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [
  ...r.querySelectorAll<T>(s),
];
export const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** A small icon from the page's sprite (Base.astro), as markup. */
export const glyph = (name: IconName) =>
  `<svg class="rm-icon" width="12" height="12" viewBox="${ICON_VIEWBOX}" fill="currentColor" data-weight="bold" aria-hidden="true"><use href="#${iconId(name, 'bold')}"/></svg>`;
