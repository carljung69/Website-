/**
 * Every widget accepts `theme` to restyle just that widget (a dark board inside a light page),
 * plus `class` and `style` that land on its root element.
 */
export interface ThemeScope {
  preset?: 'precision' | 'board' | 'community' | 'playful';
  mode?: 'light' | 'dark';
  accent?: 'blue' | 'teal' | 'green' | 'amber' | 'coral' | 'ink';
  radius?: 'sharp' | 'soft' | 'round';
  density?: 'compact' | 'comfortable' | 'spacious';
  font?: 'inter' | 'nunito' | 'system' | 'mono';
  depth?: 'flat' | 'press';
}

export interface WidgetBase {
  theme?: ThemeScope;
  class?: string;
  style?: string;
}

/** A theme config as `data-rm-*` attributes: `preset` goes on data-rm-theme, every other key on data-rm-<key>. */
export function scopeAttrs(theme?: ThemeScope): Record<string, string> {
  if (!theme) return {};
  const a: Record<string, string> = {};
  // A preset or mode makes this element a full theme scope; neutrals are re-set from the preset.
  if (theme.preset || theme.mode) a['data-rm-theme'] = theme.preset ?? 'board';
  for (const [k, v] of Object.entries(theme)) if (v && k !== 'preset') a[`data-rm-${k}`] = v;
  return a;
}

/** Inline style from CSS variables (skipping empty ones), then the widget's own `style`. */
export function vars(values: Record<string, string | number | undefined | null>, style?: string): string {
  const own = Object.entries(values)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}:${v};`);
  return own.join('') + (style ?? '');
}

export const fmtHours = (h: number) => (Number.isInteger(h) ? `${h} h` : `${h.toFixed(1)} h`);

/** Keep plain text inside a JSON script element, including literal HTML examples. */
export const scriptJson = (data: object) => JSON.stringify(data).replaceAll('<', '\\u003c');
