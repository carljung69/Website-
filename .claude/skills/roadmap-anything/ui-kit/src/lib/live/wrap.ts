/** Keep the topic and duration the learner opened, even if ticking the last step advances Today. */
import { today } from '../dates';
import { byId, ordered, roadmap, type CTopic } from './data';
import { $, $$ } from './dom';
import { nextStepIndex, prog } from './progress';
import { sessionsFor, type Sess } from './sessions';
import { go } from './views';

export function startWrap() {
  const log = $<HTMLDetailsElement>('.lv-log');
  const form = $<HTMLFormElement>('form[data-rm-wrap]');
  if (!log || !form) return;
  const recall = $<HTMLTextAreaElement>('[name=recall]', form)!;
  const hours = $<HTMLInputElement>('[name=hours]', form)!;
  const next = $<HTMLInputElement>('[name=next]', form)!;
  const drafts = new Map<string, FormData>();
  let opened: Sess | undefined;
  form.addEventListener('input', (e) => {
    const draft = drafts.get(form.dataset.topic!) ?? new FormData();
    const field = e.target as HTMLInputElement;
    draft.set(field.name, field.value);
    drafts.set(form.dataset.topic!, draft);
  });

  const fill = (t: CTopic, session?: Sess) => {
    const draft = drafts.get(t.id);
    // SessionWrap uses today's date at submission time.
    form.dataset.topic = t.id;
    form.style.setProperty('--_c', session?.color ?? roadmap.laneColor.main);
    $('h3', form)!.textContent = t.title;
    recall.value = String(draft?.get('recall') ?? '');
    hours.value = String(draft?.get('hours') ?? session?.hours ?? 1);
    next.value = String(draft?.get('next') ?? t.steps[nextStepIndex(t)] ?? '');
    const feel = draft?.get('feel') ?? 'right';
    for (const radio of $$<HTMLInputElement>('[name=feel]', form)) radio.checked = radio.value === feel;
    for (const tip of $$('[data-tip]', form)) tip.hidden = tip.dataset.tip !== feel;
    $('[data-tip] [data-rm-open-topic]', form)?.setAttribute('data-rm-open-topic', t.id);
    form.removeAttribute('data-saved');
    $('[data-rm-wrap-saved]', form)!.textContent = '';
    $('[data-rm-wrap-undo]', form)!.hidden = true;
  };

  const first = sessionsFor(today()).find((s) => s.topic);
  const initial = first?.topic ?? ordered.find((t) => prog(t) < 1) ?? ordered[0];
  if (initial) fill(initial, first);

  document.addEventListener('rm:open-topic', (e) => {
    const id = (e as CustomEvent).detail.id;
    opened = sessionsFor(today()).find((s) => s.topic?.id === id);
  });
  document.addEventListener('rm:session', () => drafts.delete(form.dataset.topic!));
  document.addEventListener('rm:steps', (e) => {
    const id = (e as CustomEvent).detail.topic;
    const topic = byId.get(id);
    if (!topic || form.hasAttribute('data-saved')) return;
    if (!log.open) fill(topic, opened);
    else if (form.dataset.topic === id && !drafts.get(id)?.has('next'))
      next.value = topic.steps[nextStepIndex(topic)] ?? '';
  });
  document.addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLElement>('[data-lv-log]');
    const topic = byId.get(button?.dataset.lvLog ?? '');
    if (!topic) return;
    button?.closest('dialog')?.close();
    go('today');
    fill(topic, opened);
    log.open = true;
    recall.focus({ preventScroll: true });
    log.scrollIntoView({ block: 'center' });
  });
}
