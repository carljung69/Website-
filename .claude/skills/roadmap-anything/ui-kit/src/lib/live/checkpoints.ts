/**
 * Checkpoints: the due one on Today, and one button per phase card on the map. The quizzes
 * themselves are in live/CheckpointSheet.astro.
 */
import { load } from '../store';
import { KEY, coreByPhase, phaseOf, roadmap } from './data';
import { $, $$, glyph } from './dom';
import { prog } from './progress';

const quizN = new Map(roadmap.quizzes.map((q) => [q.id, q.questions]));
const passed = (id: string) => {
  const a = load<(string | boolean | null)[]>(`${KEY}:dod:${id}`, []),
    n = quizN.get(id) ?? 0;
  return n > 0 && a.length >= n && a.slice(0, n).every((v) => v === 'got' || v === true);
};
const phaseTopicsDone = (id: string) => {
  const ts = (coreByPhase.get(id) ?? []).filter((t) => t.kind !== 'checkpoint');
  return ts.length > 0 && ts.every((t) => prog(t) >= 1);
};
/** The earliest phase (by plan month) whose topics are all done but whose checkpoint is not passed. */
const quizPhases = roadmap.quizzes
  .map((q) => phaseOf(q.id))
  .sort((a, b) => (a.months?.[0] ?? 99) - (b.months?.[0] ?? 99));

export function paintCheck() {
  const due = quizPhases.find((p) => phaseTopicsDone(p.id) && !passed(p.id));
  $('#due-check')?.toggleAttribute('data-due', !!due);
  if (due) {
    $('[data-lv-check-label]')!.textContent = `Checkpoint · ${due.id}`;
    $('[data-lv-check-title]')!.textContent = due.title;
    const n = quizN.get(due.id) ?? 0;
    $('[data-lv-check-text]')!.textContent =
      `${n} question${n === 1 ? '' : 's'}, about ${Math.max(5, n * 3)} minutes. Answer each one before you look, then rate yourself. Shaky answers come back later.`;
    $('[data-lv-check-card] [data-lv-open-quiz]')!.setAttribute('data-lv-open-quiz', due.id);
  }
  // one button per phase card on the map
  $$('.rm-lanes__card').forEach((card) => {
    const id = card.dataset.group!;
    if (!quizN.has(id)) return;
    let b = $<HTMLButtonElement>('.lv-cp', card);
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'lv-cp';
      b.dataset.lvOpenQuiz = id;
      $('h4', card)!.after(b);
    }
    const ok = passed(id),
      isDue = due?.id === id;
    if (b.textContent && b.hasAttribute('data-passed') === ok && b.hasAttribute('data-due') === isDue) return;
    b.toggleAttribute('data-passed', ok);
    b.toggleAttribute('data-due', isDue);
    b.innerHTML = `${glyph(ok ? 'check' : 'trophy')} ${ok ? 'Checkpoint passed' : isDue ? 'Checkpoint due' : 'Checkpoint'}`;
  });
}
