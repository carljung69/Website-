/** Today: the day's sessions with the next step of each, or why nothing is planned. */
import { fmtHours as fmtH } from '../scope';
import { dateOf, dayOf, longDate, today } from '../dates';
import { activity, breakOn, roadmap, startDate, weekScale } from './data';
import { $, $$, esc, glyph } from './dom';
import { nextStepIndex } from './progress';
import { sessionsFor } from './sessions';

export function paintToday() {
  const card = $('.rm-today');
  if (!card) return;
  const day = today();
  const ss = sessionsFor(day);
  $('h3', card)!.textContent = dateOf(day).toLocaleDateString('en', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const total = ss.reduce((s, x) => s + x.hours, 0);
  const head = $('.rm-today__head', card)!;
  head.querySelector(':scope > .rm-badge')?.remove();
  if (total)
    head.insertAdjacentHTML(
      'beforeend',
      `<span class="rm-badge" data-tone="accent">${glyph('clock')} ${fmtH(total)}</span>`,
    );
  $$('.rm-today__list, :scope > .rm-muted, [data-rm-start], .rm-today__plan', card).forEach((e) =>
    e.remove(),
  );
  const br = breakOn(day),
    start = startDate();
  if (br || (start && day < start)) {
    head.querySelector(':scope > .rm-badge')?.remove();
    const msg = br
      ? `${br.label ? esc(br.label) : 'A planned break'}: nothing is planned until ${longDate(br.to)}. The schedule already counts this time.`
      : `Your plan starts on ${longDate(start)}. Nothing is planned before then.`;
    card.insertAdjacentHTML('beforeend', `<p class="rm-muted">${msg}</p>`);
    return;
  }
  if (!ss.length) {
    card.insertAdjacentHTML('beforeend', '<p class="rm-muted">Rest day. No study sessions planned.</p>');
    return;
  }
  const logged = activity()[day] ?? 0;
  const met = logged >= total;
  const plan = [
    met ? 'You’ve logged today’s planned hours.' : logged > 0 && `${fmtH(logged)} logged today.`,
    roadmap.when[dayOf(day)],
    weekScale(day) < 1 && 'Your sessions are shorter this week.',
  ].filter(Boolean) as string[];
  head.insertAdjacentHTML('afterend', plan.map((t) => `<p class="rm-today__plan">${esc(t)}</p>`).join(''));
  const items = ss
    .map((s) => {
      const t = s.topic;
      if (!t)
        return `<li class="rm-today__item" style="--_c:${s.color}"><span class="rm-today__lane">${esc(s.label)} · ${fmtH(s.hours)}</span><span class="rm-today__topic">${esc(s.lane === 'write' && roadmap.writeUp ? roadmap.writeUp : 'Nothing open in this lane')}</span></li>`;
      const n = nextStepIndex(t);
      const step = t.steps[n];
      return (
        `<li class="rm-today__item" style="--_c:${s.color}"><span class="rm-today__lane">${esc(s.label)} · ${fmtH(s.hours)}</span>` +
        `<button class="rm-today__topic" type="button" data-rm-open-topic="${t.id}">${esc(t.title)}</button>` +
        (step
          ? `<p class="rm-today__step"><span class="rm-today__count rm-num">Step ${n + 1}/${t.steps.length}</span>${esc(step)}</p>`
          : '') +
        '</li>'
      );
    })
    .join('');
  card.insertAdjacentHTML('beforeend', `<ol class="rm-today__list">${items}</ol>`);
  const first = ss.find((s) => s.topic)?.topic;
  if (first) {
    const action = met
      ? 'Keep studying'
      : logged || nextStepIndex(first) > 0
        ? 'Continue session'
        : 'Start session';
    card.insertAdjacentHTML(
      'beforeend',
      `<button type="button" class="rm-btn" data-rm-foot data-variant="${met ? 'outline' : 'primary'}" data-rm-start data-rm-open-topic="${first.id}">${glyph('play')} ${action}</button>`,
    );
  }
}
