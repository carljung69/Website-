/** Weekly review and finish forecast on Plan. */
import { fmtHours as fmtH } from '../scope';
import { DAYS } from '../roadmap';
import { addDays, dateOf, mondayOf, today } from '../dates';
import { activity, breakDaysFrom, studyDays, weekScale, weekly } from './data';
import { $, $$ } from './dom';
import { totals } from './progress';

export function paintWeekly() {
  const f = $('form[data-rm-wkrev]');
  if (!f) return;
  const a = activity(),
    day = today(),
    monday = mondayOf(day),
    lastMon = addDays(monday, -7);
  const dn = Math.round(DAYS.reduce((s, _, i) => s + (a[addDays(lastMon, i)] ?? 0), 0) * 4) / 4;
  const kept = DAYS.filter((d, i) => studyDays.includes(d) && (a[addDays(lastMon, i)] ?? 0) > 0).length;
  let four = 0;
  for (let i = 1; i <= 28; i++) four += a[addDays(monday, -i)] ?? 0;
  const pace = Math.round((four / 4) * 10) / 10;
  const t = totals(),
    remaining = t.total - t.done;
  const month = (iso: string) => dateOf(iso).toLocaleDateString('en', { month: 'long', year: 'numeric' });
  const gaps = breakDaysFrom(day);
  const plannedEnd = month(addDays(day, Math.round((remaining / Math.max(0.5, weekly)) * 7) + gaps));
  // last week's plan, shorter if it was a lighter week
  const plannedLast = Math.round(weekly * weekScale(lastMon) * 4) / 4;
  const behind = dn < plannedLast * 0.85,
    logged = Object.keys(a).length > 0;
  $('.rm-wkrev__head .rm-eyebrow', f)!.textContent =
    `Weekly review · week of ${dateOf(lastMon).toLocaleDateString('en', { day: 'numeric', month: 'long' })}`;
  $('.rm-wkrev__head .rm-muted', f)!.textContent = !logged
    ? 'No sessions logged yet. Log each one with the wrap-up, and this review fills in by itself.'
    : behind
      ? 'Last week ran short. That happens in every plan; one week does not undo the progress.'
      : 'Last week went to plan. Five minutes here keeps the next one on track.';
  const keep = $('input[value="keep"] + span small', f);
  if (keep)
    keep.textContent =
      logged && behind ? 'Last week was a dip. Same plan, new week.' : 'It is working. Change nothing.';
  const dds = $$('.rm-wkrev__stats dd', f);
  if (dds[0]) dds[0].innerHTML = `<b>${fmtH(dn)}</b> / ${fmtH(plannedLast)}`;
  const bar = $('.rm-wkrev__stats .rm-bar', f);
  bar?.style.setProperty('--_v', String(Math.min(100, Math.round((dn / plannedLast) * 100))));
  bar?.style.setProperty('--_c', behind ? 'var(--rm-doing)' : 'var(--rm-done)');
  if (dds[1]) dds[1].innerHTML = `<b>${kept}</b> / ${studyDays.length}`;
  const atPace = pace ? month(addDays(day, Math.round((remaining / pace) * 7) + gaps)) : '';
  // the choice's note goes into the request for Claude, so it names a real date
  const later = $('input[value="later"] + span small', f);
  if (later)
    later.textContent = atPace
      ? `Plan for ${atPace}, the date your pace points to.`
      : 'Plan for a later date. Log a few weeks of sessions to see the one your pace points to.';
  const fc = $('.rm-wkrev__forecast', f);
  if (fc) {
    const p = $$('p', fc)[1];
    if (!pace) {
      fc.removeAttribute('data-late');
      p.innerHTML = `At ${fmtH(weekly)} a week the plan ends in <b>${plannedEnd}</b>. <span data-hint>Log sessions to see the date your real pace points to.</span>`;
    } else {
      fc.toggleAttribute('data-late', atPace !== plannedEnd);
      p.innerHTML = `At your pace of the last 4 weeks (${fmtH(pace)} a week) you finish in <b>${atPace}</b>.${atPace !== plannedEnd ? ` The plan says <b>${plannedEnd}</b>.` : ' That matches the plan.'}`;
    }
  }
}
