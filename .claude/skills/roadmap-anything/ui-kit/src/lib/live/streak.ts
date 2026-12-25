/** The streak card: weeks on plan in a row, the best run, and this week's days. */
import { DAYS } from '../roadmap';
import { addDays, dayOf, today } from '../dates';
import { activity, breakOn, studyDays } from './data';
import { $, $$, glyph } from './dom';

export function paintStreak() {
  const card = $('.rm-streak');
  if (!card) return;
  const a = activity(),
    day = today(),
    ti = DAYS.indexOf(dayOf(day)),
    monday = addDays(day, -ti);
  // Scan completed weeks once, oldest first. All-break weeks preserve the run.
  let current = 0,
    best = 0,
    run = 0;
  if (Object.values(a).some((v) => v > 0)) {
    const offsets = studyDays.map((d) => DAYS.indexOf(d));
    for (let w = 104; w >= 1; w--) {
      const dates = offsets.map((offset) => addDays(monday, offset - 7 * w));
      if (dates.every(breakOn)) continue;
      const kept = dates.filter((date) => (a[date] ?? 0) > 0).length;
      const onPlan = kept >= studyDays.length - 1;
      run = onPlan ? run + 1 : 0;
      best = Math.max(best, run);
      if (w < 104) current = onPlan ? current + 1 : 0;
    }
  }
  const kept = DAYS.slice(0, ti + 1).filter(
    (d, i) => studyDays.includes(d) && (a[addDays(monday, i)] ?? 0) > 0,
  ).length;
  const needed = Math.max(1, studyDays.length - 1),
    left = Math.max(0, needed - kept);
  const noun = (n: number) => `week${n === 1 ? '' : 's'}`;
  card.toggleAttribute('data-lit', current > 0);
  const num = $('.rm-streak__num', card)!;
  num.firstChild!.nodeValue = String(current);
  num.querySelector('span')!.textContent = ` ${noun(current)} on plan`;
  $('.rm-streak__top .rm-muted', card)!.textContent =
    current === 0 && kept === 0
      ? 'A new run starts with this week.'
      : left === 0
        ? 'This week is on plan already.'
        : `${left} more session${left === 1 ? '' : 's'} keeps this week on plan.`;
  $$('.rm-streak__week li', card).forEach((li, i) => {
    const d = DAYS[i],
      iso = addDays(monday, i);
    const s =
      i > ti
        ? 'future'
        : (a[iso] ?? 0) > 0
          ? 'done'
          : i === ti
            ? 'today'
            : studyDays.includes(d) && !breakOn(iso)
              ? 'missed'
              : 'rest';
    li.dataset.s = s;
    li.querySelector('.rm-streak__dot')!.innerHTML = s === 'done' ? glyph('check') : '';
    li.querySelector('.rm-sr')!.textContent = s;
  });
  $('.rm-streak__goal .rm-bar', card)?.style.setProperty(
    '--_v',
    String(Math.min(100, (kept / needed) * 100)),
  );
  const g = $('.rm-streak__goal .rm-num', card);
  if (g) g.textContent = `${Math.min(kept, needed)}/${needed} sessions`;
  const b = $('.rm-streak__foot span', card);
  if (b?.lastChild) b.lastChild.nodeValue = ` Best ${best} ${noun(best)}`;
}
