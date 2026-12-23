// Horas e tempos previstos. São estimativas sem trânsito, afinadas pelo que já aconteceu.
import type {Load} from './types';

export const toMin = (t: string | undefined) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const toTime = (n: number) => { const m = Math.max(0,Math.round(n)) % 1440; return `${String(Math.floor(m / 60)).padStart(2,'0')}:${String(m % 60).padStart(2,'0')}`; };
// Os primeiros quilómetros são de cidade, os seguintes de estrada e o resto de autoestrada.
export const roadMinutes = (km: number) => km <= 0 ? 0 : 2 + Math.min(km,5) / 25 * 60 + Math.max(0,Math.min(km,30) - 5) / 50 * 60 + Math.max(0,km - 30) / 80 * 60;
export const stopMinutes = (units: number) => 6 + units * .8;
// road e stop valem para tudo; byHour e bySize afinam-nos quando já há amostras que cheguem dessa hora ou desse tamanho.
export type Part = 'am' | 'mid' | 'pm'; export type Size = 's' | 'm' | 'l';
export interface Pace { road: number; stop: number; km: number; roads: number; stops: number; trips: number; byHour?: Partial<Record<Part,number>>; bySize?: Partial<Record<Size,number>> }
export const partOf = (min: number): Part => { const m = (min % 1440 + 1440) % 1440; return m < 600 ? 'am' : m < 990 ? 'mid' : 'pm'; }, sizeOf = (units: number): Size => units < 8 ? 's' : units < 25 ? 'm' : 'l';
export const roadRate = (p: Pace, at: number) => p.byHour?.[partOf(at)] ?? p.road, stopRate = (p: Pace, units: number) => p.bySize?.[sizeOf(units)] ?? p.stop;
const middle = (list: number[]) => { const s = [...list].sort((a,b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const between = (a?: string, b?: string) => a && b ? (Date.parse(b) - Date.parse(a)) / 6e4 : NaN;
const lisbon = new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const minuteAt = (iso: string) => { const [h,m] = lisbon.format(new Date(iso)).split(':').map(Number); return h * 60 + m; };
export const ENOUGH = 5;
interface Sample { kind: 'road' | 'stop'; said: number; took: number; at: number; units: number }
// Pares «previsto, aconteceu» de cada troço e de cada paragem. A pausa obrigatória não é estrada.
export function samples(loads: Load[]): Sample[] {
  const out: Sample[] = [];
  for (const l of loads) {
    let from = l.left;
    for (const s of l.stops) {
      const drove = between(from,s.arrived), stayed = between(s.arrived,s.left), units = l.lines.filter(x => x.stopId === s.id).reduce((n,x) => n + x.qty,0);
      if (s.drive && s.drive >= 5 && drove > 1 && drove < 600) out.push({kind:'road',said:s.drive,took:drove,at:minuteAt(from!),units});
      if (s.service && stayed > .5 && stayed < 300) out.push({kind:'stop',said:s.service,took:stayed,at:minuteAt(s.arrived!),units});
      from = s.left ?? s.arrived;
    }
  }
  return out;
}
// Compara o previsto com o real. Só corrige com amostras que cheguem, e pela mediana, para um dia mau não estragar tudo.
export function learn(loads: Load[]): Pace {
  const all = samples(loads), road = all.filter(x => x.kind === 'road'), stop = all.filter(x => x.kind === 'stop'), km = loads.filter(l => l.km > 0 && l.realKm && l.realKm > 0).map(l => l.realKm! / l.km);
  const rate = (list: number[]) => list.length >= ENOUGH ? Math.round(Math.max(.5,Math.min(2.5,middle(list))) * 100) / 100 : 1, of = (list: Sample[]) => rate(list.map(x => x.took / x.said));
  const split = <K extends string>(list: Sample[], key: (x: Sample) => K) => { const out: Partial<Record<K,number>> = {}; for (const k of new Set(list.map(key))) { const mine = list.filter(x => key(x) === k); if (mine.length >= ENOUGH) out[k] = of(mine); } return Object.keys(out).length ? out : undefined; };
  const byHour = split(road,x => partOf(x.at)), bySize = split(stop,x => sizeOf(x.units));
  return {road:of(road),stop:of(stop),km:rate(km),roads:road.length,stops:stop.length,trips:km.length,...(byHour ? {byHour} : {}),...(bySize ? {bySize} : {})};
}
// Quanto se falha em média, em minutos, sem e com o que se aprendeu. Cada dia é medido só com o que se sabia antes dele.
export function accuracy(loads: Load[]): {n: number; raw: number; learned: number} | null {
  const done = loads.filter(l => l.left).sort((a,b) => a.left!.localeCompare(b.left!)), days = [...new Set(done.map(l => l.date))].slice(-20); let n = 0, raw = 0, learned = 0;
  for (const d of days) { const p = learn(done.filter(l => l.date < d)); if (p.roads < ENOUGH && p.stops < ENOUGH) continue; for (const x of samples(done.filter(l => l.date === d))) { n++; raw += Math.abs(x.took - x.said); learned += Math.abs(x.took - x.said * (x.kind === 'road' ? roadRate(p,x.at) : stopRate(p,x.units))); } }
  return n >= ENOUGH ? {n,raw:raw / n,learned:learned / n} : null;
}
