/** The lane map (PathMap layout="lanes"): each topic's status and glyph, phase cards and lane counts. */
import { fmtHours as fmtH } from '../scope';
import { laneIcon } from '../icons';
import { byId, ordered, phaseTopics } from './data';
import { $, $$, glyph } from './dom';
import { status } from './progress';
import { paintRail } from './rail';

export function paintLanes() {
  const root = $('.rm-lanes');
  if (!root) return;
  const changed = new Set<string>();
  const first = ordered.find((t) => status(t) === 'doing') ?? ordered.find((t) => status(t) === 'todo');
  $$<HTMLButtonElement>('.rm-lanes__row', root).forEach((row) => {
    const t = byId.get(row.dataset.topic!)!;
    const st = status(t);
    const here = first?.id === t.id;
    if (row.dataset.status === st && row.hasAttribute('data-current') === here) return;
    changed.add(t.phase);
    row.dataset.status = st;
    row.querySelector('.rm-lanes__glyph')!.innerHTML = glyph(laneIcon(st, t.kind));
    row.setAttribute('aria-label', `${t.title}, ${st}${t.hours ? `, ${t.hours} hours` : ''}`);
    row.querySelector('.rm-lanes__start, .rm-lanes__hours')?.remove();
    row.toggleAttribute('data-current', here);
    if (here) row.setAttribute('aria-current', 'step');
    else row.removeAttribute('aria-current');
    if (here)
      row.insertAdjacentHTML(
        'beforeend',
        `<b class="rm-lanes__start">${st === 'doing' ? 'Continue' : 'Start'}</b>`,
      );
    else if (t.hours && t.kind !== 'checkpoint')
      row.insertAdjacentHTML('beforeend', `<span class="rm-lanes__hours rm-mono">${t.hours}h</span>`);
  });
  const phaseDone = new Map<string, boolean>();
  $$('.rm-lanes__card', root).forEach((card) => {
    if (!changed.has(card.dataset.group!)) return;
    const ts = phaseTopics(card.dataset.group!);
    const n = ts.filter((t) => status(t) === 'done').length;
    const hrs = ts.reduce((s, t) => s + (t.kind === 'checkpoint' ? 0 : t.hours), 0);
    phaseDone.set(card.dataset.group!, n === ts.length);
    card.dataset.state =
      n === ts.length ? 'done' : ts.every((t) => status(t) === 'locked') ? 'locked' : 'open';
    const meta = $('.rm-lanes__meta span', card);
    if (meta) meta.textContent = `${n}/${ts.length}${hrs ? ` · ${fmtH(hrs)}` : ''}`;
    $('.rm-lanes__bar', card)?.style.setProperty('--_p', String(ts.length ? n / ts.length : 0));
    const title = $('h4', card)?.textContent ?? '';
    card.setAttribute('aria-label', `${card.dataset.group}: ${title}, ${n} of ${ts.length} done`);
  });
  const counts = $$('.rm-lanes__count', root);
  $$('.rm-lanes__lane', root).forEach((lane, i) => {
    const rows = $$('.rm-lanes__row', lane);
    const count = `${rows.filter((r) => r.dataset.status === 'done').length}/${rows.length}`;
    if (counts[i] && counts[i].textContent !== count) counts[i].textContent = count;
  });
  for (const link of $$<SVGPathElement>('.rm-lanes__phase-links path', root)) {
    const done = phaseDone.get(link.dataset.from!);
    if (done !== undefined) link.toggleAttribute('data-done', done);
  }
  paintRail();
  root.dispatchEvent(new Event('toggle')); // re-place cards: their heights may have changed
}
