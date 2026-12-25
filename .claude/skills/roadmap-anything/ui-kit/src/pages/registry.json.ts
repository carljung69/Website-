import type { APIRoute } from 'astro';
import { widgets, themeAxes, presets, pageRecipe } from '../registry';

/** Machine-readable catalogue for the roadmap skill: widgets (with role, evidence and what each saves locally), the default page recipe, theme axes, presets. */
export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({ version: 2, widgets, pageRecipe, theme: { axes: themeAxes, presets } }, null, 2),
    {
      headers: { 'content-type': 'application/json' },
    },
  );
