// Voltas fixas: criam as cargas dos próximos dias, uma vez cada.
import type {Routine} from './types';

const DAY = 864e5, at = (d: string) => Date.parse(d + 'T12:00:00Z'), iso = (t: number) => new Date(t).toISOString().slice(0,10);
export const addDays = (d: string, n: number) => iso(at(d) + n * DAY);
export const weekday = (d: string) => (new Date(at(d)).getUTCDay() + 6) % 7 + 1;
export const DAY_NAMES = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return `${y}-${String(Math.floor(n / 31)).padStart(2,'0')}-${String(n % 31 + 1).padStart(2,'0')}`;
}
// Feriados nacionais. Os municipais e o Carnaval variam: saltam-se à mão.
export function isHoliday(d: string) {
  const y = Number(d.slice(0,4)), e = easter(y);
  return ['01-01','04-25','05-01','06-10','08-15','10-05','11-01','12-01','12-08','12-25'].includes(d.slice(5)) || [addDays(e,-2),e,addDays(e,60)].includes(d);
}
export const AHEAD = 7;
export function runsOn(r: Routine, d: string) {
  if (!r.on || !r.days.includes(weekday(d)) || d < r.since || r.until && d > r.until || r.holidays && isHoliday(d)) return false;
  if (r.every === 1) return true;
  const monday = (x: string) => at(x) - (weekday(x) - 1) * DAY;
  return Math.round((monday(d) - monday(r.since)) / DAY / 7) % 2 === 0;
}
// Dias por criar. O que já passou não se cria, e um dia já tratado não volta, mesmo que alguém tenha apagado a carga.
export function dueDays(r: Routine, today: string, ahead = AHEAD) {
  const out: string[] = [];
  for (let i = 0; i <= ahead; i++) { const d = addDays(today,i); if (d > (r.last || '') && runsOn(r,d)) out.push(d); }
  return out;
}
export const routineLoadId = (r: Pick<Routine,'id'>, d: string) => `rot-${r.id}-${d}`;
