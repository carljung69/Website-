/**
 * Icon markup, read at build time from the @phosphor-icons/core package (server only: Base.astro
 * and Icon.astro). Each SVG is unwrapped to its paths, and the duotone back layer gets a class so
 * a theme can set its strength (--rm-icon-duo).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { ICONS, ICON_VIEWBOX, iconId, type IconName, type IconWeight } from './icons';

const require = createRequire(import.meta.url);
const cache = new Map<string, string>();

/** The inner markup (paths) of one icon. */
export function iconPaths(name: IconName, weight: IconWeight): string {
  const file = `${ICONS[name]}-${weight}`;
  const hit = cache.get(file);
  if (hit !== undefined) return hit;
  const body = readFileSync(require.resolve(`@phosphor-icons/core/assets/${weight}/${file}.svg`), 'utf8')
    .replace(/^<svg[^>]*>|<\/svg>\s*$/g, '')
    .replace(/ opacity="0\.2"/g, ' class="rm-icon__duo" opacity="0.2"');
  cache.set(file, body);
  return body;
}

/** The symbols for a page's sprite: both weights of every icon. */
export const iconSprite = () =>
  (Object.keys(ICONS) as IconName[])
    .flatMap((n) =>
      (['duotone', 'bold'] as const).map(
        (w) => `<symbol id="${iconId(n, w)}" viewBox="${ICON_VIEWBOX}">${iconPaths(n, w)}</symbol>`,
      ),
    )
    .join('');
