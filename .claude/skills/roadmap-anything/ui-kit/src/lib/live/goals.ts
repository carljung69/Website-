/** Goal cards: readiness per requirement, from the progress of its topics. */
import { byId, roadmap, type CTopic } from './data';
import { $, $$ } from './dom';
import { prog } from './progress';

export function paintGoals() {
  $$('.rm-goal').forEach((card, gi) => {
    const reqs = roadmap.goals[gi] ?? [];
    const pcts = reqs.map((ids) => {
      const ts = ids.map((id) => byId.get(id)).filter(Boolean) as CTopic[];
      const tot = ts.reduce((s, t) => s + Math.max(1, t.hours), 0),
        dn = ts.reduce((s, t) => s + Math.max(1, t.hours) * prog(t), 0);
      return tot ? Math.round((dn / tot) * 100) : 0;
    });
    $$('.rm-goal__reqs li', card).forEach((li, i) => {
      li.querySelector('.rm-goal__rv')!.textContent = `${pcts[i]}%`;
      const bar = li.querySelector<HTMLElement>('.rm-bar')!;
      bar.style.setProperty('--_v', String(pcts[i]));
      bar.style.setProperty('--_c', pcts[i] >= 100 ? 'var(--rm-done)' : 'var(--rm-accent)');
    });
    const b = $('.rm-goal__score b', card);
    if (b) b.textContent = `${pcts.length ? Math.round(pcts.reduce((s, x) => s + x, 0) / pcts.length) : 0}%`;
  });
}
