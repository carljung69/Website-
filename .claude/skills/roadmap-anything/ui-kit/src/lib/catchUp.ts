import type { ClientData } from './livePage';
import type { Status } from './roadmap';
import { dateOf } from './dates';

export interface CatchUpItem {
  id: string;
  title: string;
  track: string;
  color: string;
  planned: string;
  done: number;
  steps: number;
  needs?: string;
}

type Topic = ClientData['topics'][number];

export function catchUpItemsFor(
  roadmap: ClientData,
  finishes: Map<string, string>,
  status: (t: Topic) => Status,
  stepsDone: (t: Topic) => number,
): CatchUpItem[] {
  const byId = new Map(roadmap.topics.map((t) => [t.id, t]));
  const tracks = new Map(roadmap.tracks.map((t) => [t.id, t]));
  const phaseTracks = new Map(roadmap.phases.map((p) => [p.id, tracks.get(p.track)!]));
  const items = [...finishes].flatMap(([id, planned]) => {
    const t = byId.get(id)!;
    const state = status(t);
    if (state === 'done') return [];
    const needs =
      state === 'locked'
        ? t.prerequisites.map((id) => byId.get(id)).find((pre) => pre && status(pre) !== 'done')
        : undefined;
    const track = phaseTracks.get(t.phase)!;
    return [
      {
        id,
        title: t.title,
        planned,
        track: track.name,
        color: track.color,
        done: stepsDone(t),
        steps: t.steps.length,
        needs: needs?.title,
      },
    ];
  });
  return items.sort((a, b) => Number(!!a.needs) - Number(!!b.needs));
}

export function renderCatchUp(card: HTMLElement, items: CatchUpItem[]) {
  const template = card.querySelector('template')!;
  const list = card.querySelector('ol')!;
  const more = card.querySelector<HTMLButtonElement>('.rm-catch__more')!;
  card.hidden = !items.length;
  more.hidden = items.length <= 3;
  if (more.hidden) more.setAttribute('aria-expanded', 'false');
  const label = more.querySelector('span')!;
  const update = () => {
    label.textContent =
      more.getAttribute('aria-expanded') === 'true' ? 'Show fewer topics' : `Show all ${items.length} topics`;
  };
  update();
  more.onclick = () => {
    const expanded = more.getAttribute('aria-expanded') === 'true';
    more.setAttribute('aria-expanded', String(!expanded));
    update();
    if (expanded) more.scrollIntoView({ block: 'nearest' });
    else list.querySelector<HTMLButtonElement>('li:nth-child(4) button')?.focus();
  };
  list.replaceChildren(
    ...items.map((item) => {
      const row = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
      const button = row.querySelector('button')!;
      button.toggleAttribute('data-locked', !!item.needs);
      button.dataset.rmOpenTopic = item.id;
      button.style.setProperty('--_c', item.color);
      button.style.setProperty('--_progress', `${(100 * item.done) / item.steps}%`);
      row.querySelector('strong')!.textContent = item.title;
      row.querySelector('.rm-catch__meta')!.textContent = item.needs
        ? `${item.track} · Needs ${item.needs} first`
        : `${item.track} · ${item.done} of ${item.steps} ${item.steps === 1 ? 'step' : 'steps'} done`;
      const date = row.querySelector('time')!;
      date.dateTime = item.planned;
      date.textContent = dateOf(item.planned).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      row.querySelector('.rm-catch__action span')!.textContent = item.needs
        ? 'View'
        : item.done
          ? 'Resume'
          : 'Start';
      return row;
    }),
  );
}
