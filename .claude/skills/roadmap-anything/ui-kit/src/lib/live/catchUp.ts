import { catchUpItemsFor, renderCatchUp } from '../catchUp';
import { today } from '../dates';
import { plannedFinishes } from '../plannedFinishes';
import { lighterWeek, quarter, roadmap, startDate, weekScale } from './data';
import { $ } from './dom';
import { status, stepsDone } from './progress';

let finishes = new Map<string, string>();

export function paintCatchUp(scheduleChanged: boolean) {
  const card = $('#catch-up .rm-catch');
  if (!card) return;
  if (scheduleChanged) {
    const week = lighterWeek();
    finishes = plannedFinishes(roadmap, startDate(), today(), (day, hours) => {
      const scale = week ? weekScale(day, week) : 1;
      return scale === 1 ? hours : quarter(hours * scale);
    });
  }
  renderCatchUp(card, catchUpItemsFor(roadmap, finishes, status, stepsDone));
}
