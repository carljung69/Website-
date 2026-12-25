/** The timeline: each phase bar's progress, real month names from the start date, the today line. */
import { dateOf, daysBetween, today } from '../dates';
import { coreByPhase, roadmap, startDate } from './data';
import { $, $$ } from './dom';
import { totals } from './progress';

export function paintTimeline() {
  for (const bar of $$('.rm-gantt__bar')) {
    const topics = coreByPhase.get(bar.dataset.phase!) ?? [];
    bar.style.setProperty('--_v', String(totals(topics).pct));
  }
  const start = startDate();
  const months = $$('.rm-gantt__month');
  const todayLine = $('.rm-gantt__today');
  if (!start) {
    months.forEach((m, i) => (m.textContent = `M${i + 1}`));
    if (todayLine) todayLine.hidden = true;
    return;
  }
  months.forEach((m, i) => {
    const d = dateOf(start);
    d.setMonth(d.getMonth() + i);
    m.textContent =
      d.getMonth() === 0 ? String(d.getFullYear()) : d.toLocaleDateString('en', { month: 'short' });
  });
  if (todayLine) {
    const at = 1 + daysBetween(start, today()) / 30.44;
    todayLine.hidden = at < 1 || at > roadmap.months + 1;
    todayLine.style.left = `${((at - 1) / roadmap.months) * 100}%`;
  }
}
