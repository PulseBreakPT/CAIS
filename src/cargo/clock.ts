// Horas e tempos previstos. São estimativas sem trânsito, afinadas pelo que já aconteceu.
import type {Load} from './types';

export const toMin = (t: string | undefined) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const toTime = (n: number) => { const m = Math.max(0,Math.round(n)) % 1440; return `${String(Math.floor(m / 60)).padStart(2,'0')}:${String(m % 60).padStart(2,'0')}`; };
// Os primeiros quilómetros são de cidade, os seguintes de estrada e o resto de autoestrada.
export const roadMinutes = (km: number) => km <= 0 ? 0 : 2 + Math.min(km,5) / 25 * 60 + Math.max(0,Math.min(km,30) - 5) / 50 * 60 + Math.max(0,km - 30) / 80 * 60;
export const stopMinutes = (units: number) => 6 + units * .8;
export interface Pace { road: number; stop: number; km: number; roads: number; stops: number; trips: number }
const middle = (list: number[]) => { const s = [...list].sort((a,b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const between = (a?: string, b?: string) => a && b ? (Date.parse(b) - Date.parse(a)) / 6e4 : NaN;
export const ENOUGH = 5;
// Compara o previsto com o real. Só corrige com amostras que cheguem, e pela mediana, para um dia mau não estragar tudo.
export function learn(loads: Load[]): Pace {
  const road: number[] = [], stop: number[] = [], km: number[] = [];
  for (const l of loads) {
    let from = l.left;
    for (const s of l.stops) {
      const drove = between(from,s.arrived), stayed = between(s.arrived,s.left);
      if (s.drive && s.drive >= 5 && drove > 1 && drove < 600) road.push(drove / s.drive);
      if (s.service && stayed > .5 && stayed < 300) stop.push(stayed / s.service);
      from = s.left ?? s.arrived;
    }
    if (l.km > 0 && l.realKm && l.realKm > 0) km.push(l.realKm / l.km);
  }
  const rate = (list: number[]) => list.length >= ENOUGH ? Math.round(Math.max(.5,Math.min(2.5,middle(list))) * 100) / 100 : 1;
  return {road:rate(road),stop:rate(stop),km:rate(km),roads:road.length,stops:stop.length,trips:km.length};
}
