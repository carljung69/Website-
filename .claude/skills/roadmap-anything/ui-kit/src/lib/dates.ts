/**
 * Calendar days as ISO strings (YYYY-MM-DD) in the person's own time zone. Every widget that
 * saves or reads a day uses these, so a session logged at 00:30 lands on the day it happened
 * (toISOString() would give the UTC day).
 */
import { DAYS, type Day } from './roadmap';

const pad = (n: number) => String(n).padStart(2, '0');

export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dateOf = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => isoOf(new Date());
export const addDays = (iso: string, n: number) => {
  const d = dateOf(iso);
  d.setDate(d.getDate() + n);
  return isoOf(d);
};
/** Whole days from a to b (b later is positive). */
export const daysBetween = (a: string, b: string) =>
  Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 864e5);
export const dayOf = (iso: string): Day => DAYS[(dateOf(iso).getDay() + 6) % 7];
/** The Monday of the week that holds this day. */
export const mondayOf = (iso: string) => addDays(iso, -DAYS.indexOf(dayOf(iso)));
export const longDate = (iso: string) =>
  dateOf(iso).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });
