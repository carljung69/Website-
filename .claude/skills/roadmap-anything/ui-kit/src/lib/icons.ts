/**
 * The kit's icons: Phosphor Icons (https://phosphoricons.com, MIT), from the @phosphor-icons/core
 * dependency. To add one, map a kit name to a Phosphor name below (browse them on the site).
 * Kit names are the public API; keep them when swapping a glyph.
 *
 * Two weights. Duotone is the default: an outline over a soft back layer whose strength each
 * preset sets with --rm-icon-duo (0 reads as a plain line icon). Bold is for small sizes and
 * inline glyphs, where a thin line would break up.
 *
 * Base.astro puts every icon once in a hidden sprite (<symbol id="rm-i-<name>[-bold]">) and
 * Icon.astro then only references it; the live page's glyph() does the same. The SVGs are read
 * at build time (iconSvg.ts), so this file stays safe to import in the browser.
 */
import type { Status, TopicKind } from './roadmap';

export const ICONS = {
  check: 'check',
  lock: 'lock-simple',
  play: 'play',
  learn: 'book-open',
  build: 'hammer',
  study: 'flask',
  checkpoint: 'flag-checkered',
  flame: 'fire',
  clock: 'clock',
  calendar: 'calendar-blank',
  target: 'target',
  'arrow-right': 'arrow-right',
  'chevron-up': 'caret-up',
  'chevron-right': 'caret-right',
  x: 'x',
  link: 'link-simple',
  star: 'star',
  flag: 'flag',
  layers: 'stack',
  sparkle: 'sparkle',
  trophy: 'trophy',
  message: 'chat-circle-text',
  circle: 'circle',
  half: 'circle-half',
  copy: 'copy',
  download: 'download-simple',
  upload: 'upload-simple',
  undo: 'arrow-counter-clockwise',
  device: 'hard-drives',
} as const;

export type IconName = keyof typeof ICONS;
export type IconWeight = 'duotone' | 'bold';

export const ICON_VIEWBOX = '0 0 256 256';

export const iconId = (name: IconName, weight: IconWeight = 'duotone') =>
  weight === 'duotone' ? `rm-i-${name}` : `rm-i-${name}-${weight}`;

/** Set by Base.astro on each page it renders: the sprite is there, icons may reference it. */
export const SPRITE_LOCAL = 'rmIconSprite';

/** Shared by the server-rendered lanes and subsequent progress updates. */
export function laneIcon(status: Status, kind?: TopicKind): IconName {
  if (status === 'done') return 'check';
  if (status === 'locked') return 'lock';
  if (kind === 'checkpoint') return 'trophy';
  return status === 'doing' ? 'half' : 'circle';
}
