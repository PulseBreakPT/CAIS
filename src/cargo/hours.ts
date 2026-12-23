// Horas de condução e descansos por motorista, pelo Regulamento (CE) 561/2006. Ajuda a planear; o tacógrafo é que manda.
import {minuteAt, toMin} from './clock';
import {isHeavy, type DayTrip} from './day';
import {chain, type World} from './live';
import {addDays, weekday} from './routines';
import {readSpot} from './route';
import type {Load, Vehicle} from './types';

export const RULES = {day:540, longDay:600, longDays:2, week:3360, fortnight:5400, rest:660, shortRest:540, weekRest:1440, block:6 * 1440} as const; // minutos
const DAY = 1440, dayNo = (d: string) => Math.round(Date.parse(d + 'T12:00:00Z') / 864e5), dateAt = (iso: string) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon'}).format(new Date(iso)), abs = (iso: string) => dayNo(dateAt(iso)) * DAY + minuteAt(iso);
export const monday = (d: string) => addDays(d,1 - weekday(d));
export interface Shift { loadId: string; date: string; from: number; to: number; drive: number; heavy: boolean; real: boolean } // from e to em minutos corridos
// Uma volta: o que já se conduziu, pelo que o motorista marcou, mais o que falta, estimado. As pausas não contam como condução.
export function shiftOf(w: World, l: Load, v: Vehicle): Shift | null {
  if (!l.stops.length) return null;
  const heavy = isHeavy(v), wheel = (m: number) => m > 0 && m < 900 ? m - Math.floor(m / 315) * 45 : 0;
  if (!l.left) { const start = toMin(l.start) ?? 540, r = chain(w,l,v,l.stops,{spot:w.depot,at:start}), base = dayNo(l.date) * DAY; return {loadId:l.id,date:l.date,from:base + start,to:base + r.back,drive:r.drive,heavy,real:false}; }
  let at = l.left, drive = 0, spot = w.depot;
  for (const s of l.stops) if (s.arrived) { drive += wheel(abs(s.arrived) - abs(at)); at = s.left ?? s.arrived; spot = readSpot(s.address); }
  if (l.back) return {loadId:l.id,date:dateAt(l.left),from:abs(l.left),to:abs(l.back),drive:drive + (l.stops.some(s => s.arrived) ? wheel(abs(l.back) - abs(at)) : 0),heavy,real:true};
  const left = l.stops.filter(s => !s.arrived), r = chain(w,l,v,left,{spot,at:minuteAt(at)});
  return {loadId:l.id,date:dateAt(l.left),from:abs(l.left),to:abs(at) + r.back - minuteAt(at),drive:drive + r.drive,heavy,real:false};
}
// O mesmo para uma volta acabada de planear, que ainda não é uma carga.
export const tripShift = (date: string, t: DayTrip, v: Vehicle): Shift => ({loadId:'',date,from:dayNo(date) * DAY + t.start,to:dayNo(date) * DAY + t.back,drive:Math.max(0,t.back - t.start - t.pause - t.stops.reduce((s,x) => s + x.leave - x.eta + x.wait,0)),heavy:isHeavy(v),real:false});
export interface Hours { days: {date: string; drive: number; from: number | null; to: number | null; heavy: boolean}[]; week: number; fortnight: number; long: number; alerts: {level: 'over' | 'near'; date: string; text: string}[]; heavy: boolean }
export const span = (m: number) => { const n = Math.round(m); return `${Math.floor(n / 60)} h${n % 60 ? ' ' + String(n % 60).padStart(2,'0') : ''}`; };
// A semana vai de segunda a domingo. Só a condução de pesados conta para os limites; o resto aparece à mesma.
export function hoursOf(shifts: Shift[], day: string): Hours {
  const start = monday(day), all = [...shifts].sort((a,b) => a.from - b.from), heavy = all.filter(s => s.heavy), sum = (from: string, n: number) => heavy.filter(s => s.date >= from && s.date < addDays(from,n)).reduce((t,s) => t + s.drive,0), alerts: Hours['alerts'] = [], add = (level: 'over' | 'near', date: string, text: string) => alerts.push({level,date,text});
  const days = Array.from({length:7},(_,i) => { const date = addDays(start,i), mine = all.filter(s => s.date === date), base = dayNo(date) * DAY; return {date,drive:mine.reduce((t,s) => t + s.drive,0),from:mine.length ? mine[0].from - base : null,to:mine.length ? Math.max(...mine.map(s => s.to)) - base : null,heavy:mine.some(s => s.heavy)}; });
  const inWeek = (d: string) => d >= start && d < addDays(start,7), week = sum(start,7), fortnight = week + sum(addDays(start,-7),7);
  let long = 0;
  for (const d of days) { const drive = heavy.filter(s => s.date === d.date).reduce((t,s) => t + s.drive,0); if (drive > RULES.longDay + .5) add('over',d.date,`${span(drive)} ao volante num dia. O máximo é 9 h, ou 10 h duas vezes por semana`); else if (drive > RULES.day + .5) { long++; add(long > RULES.longDays ? 'over' : 'near',d.date,long > RULES.longDays ? 'Já é o terceiro dia da semana acima de 9 h ao volante. Só pode haver dois' : `${span(drive)} ao volante: gasta um dos dois dias de 10 h desta semana`); } }
  if (week > RULES.week + .5) add('over',start,`${span(week)} ao volante na semana. O máximo é 56 h`); else if (week > RULES.week - 360) add('near',start,`Restam ${span(RULES.week - week)} de condução nesta semana`);
  if (fortnight > RULES.fortnight + .5) add('over',start,`${span(fortnight)} em duas semanas seguidas. O máximo é 90 h`); else if (fortnight > RULES.fortnight - 480) add('near',start,`Restam ${span(RULES.fortnight - fortnight)} até às 90 h em duas semanas`);
  // Descansos: entre um dia e o seguinte, e o da semana, que não pode ficar para depois de seis dias. O trabalho em ligeiros também não é descanso.
  if (heavy.length) {
    let block = all[0].from, short = 0, end = all[0].to;
    all.forEach((s,i) => {
      if (i) { const gap = s.from - end; if (gap >= RULES.weekRest) { block = s.from; short = 0; } else if (s.date !== all[i - 1].date) { if (gap < RULES.shortRest) { if (inWeek(s.date)) add('over',s.date,`Só ${span(Math.max(0,gap))} de descanso antes deste dia. O mínimo é 11 h, ou 9 h em três dias entre descansos semanais`); } else if (gap < RULES.rest) { short++; if (inWeek(s.date)) add(short > 3 ? 'over' : 'near',s.date,short > 3 ? 'Já é o quarto descanso reduzido seguido. Só pode haver três' : `Descanso reduzido, de ${span(gap)}`); } } }
      if (s.to - block > RULES.block && inWeek(s.date) && !alerts.some(a => a.text.startsWith('Mais de seis'))) add('over',s.date,'Mais de seis dias sem o descanso semanal');
      end = Math.max(end,s.to);
    });
  }
  return {days,week,fortnight,long,heavy:heavy.some(s => inWeek(s.date)),alerts:alerts.sort((a,b) => Number(b.level === 'over') - Number(a.level === 'over') || a.date.localeCompare(b.date))};
}
// O que esta volta acrescentaria: só os limites que ela própria faz passar.
export function wouldBreak(shifts: Shift[], more: Shift[]) {
  const day = more[0]?.date; if (!day) return [];
  const had = new Set(hoursOf(shifts,day).alerts.filter(a => a.level === 'over').map(a => a.date + a.text.slice(0,12)));
  return hoursOf([...shifts,...more],day).alerts.filter(a => a.level === 'over' && !had.has(a.date + a.text.slice(0,12)));
}
