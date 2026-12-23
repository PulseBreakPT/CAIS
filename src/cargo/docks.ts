// Portas do cais: quem carrega onde e a que horas, sem sobreposições.
import {toMin, toTime} from './clock';
import type {Load, Slot} from './types';

export const READY = 10; // minutos de folga entre fechar as portas do veículo e sair
export const loadMinutes = (units: number) => Math.max(15,Math.ceil((10 + units * .7) / 5) * 5);
const units = (l: Load) => l.lines.filter(x => !x.pick).reduce((s,x) => s + x.qty,0);
const meets = (a: {from: string; to: string}, b: {from: string; to: string}) => toMin(a.from)! < toMin(b.to)! && toMin(b.from)! < toMin(a.to)!;
// O que impede marcar esta hora.
export function slotClash(s: Slot, slots: Slot[], loads: Load[]): string {
  const from = toMin(s.from), to = toMin(s.to);
  if (from === null || to === null || to <= from) return 'A hora de fim tem de ser depois da de início.';
  const day = slots.filter(o => o.id !== s.id && o.date === s.date && meets(o,s)), same = day.find(o => o.doorId === s.doorId);
  if (same) return `A porta está ocupada das ${same.from} às ${same.to}.`;
  const v = (id: string) => loads.find(l => l.id === id)?.vehicleId, mine = s.loadId && v(s.loadId), twice = mine && day.find(o => o.loadId && v(o.loadId) === mine);
  if (twice) return `Este veículo já está noutra porta das ${twice.from} às ${twice.to}.`;
  const start = loads.find(l => l.id === s.loadId)?.start;
  return s.what === 'carga' && start && to > toMin(start)! ? `A carga sai às ${start}: tem de acabar antes.` : '';
}
// Marca o que falta: primeiro quem sai mais cedo, o mais tarde possível antes da saída, para a carga não ficar parada.
export function assignDoors(day: string, loads: Load[], doors: {id: string}[], slots: Slot[], open: string, make: () => string, by: string): {made: Slot[]; left: Load[]} {
  const made: Slot[] = [], left: Load[] = [], have = new Set(slots.filter(s => s.what === 'carga').map(s => s.loadId)), first = toMin(open) ?? 480;
  const list = loads.filter(l => l.date === day && (l.state === 'prep' || l.state === 'ready') && !have.has(l.id) && units(l)).sort((a,b) => (a.start || '99').localeCompare(b.start || '99'));
  for (const l of list) {
    const need = loadMinutes(units(l)), end = l.start ? toMin(l.start)! - READY : 1200;
    let best: Slot | null = null;
    // Sem hora de saída, serve a primeira livre; com ela, a mais próxima da saída. Pode começar antes de o cais abrir oficialmente, mas nunca antes das 5.
    const times: number[] = []; for (let t = Math.floor((end - need) / 5) * 5; t >= 300; t -= 5) times.push(t);
    if (!l.start) times.reverse(); const order = l.start ? times : times.filter(t => t >= first);
    for (const t of order) { for (const d of doors) { const s: Slot = {id:'',doorId:d.id,date:day,from:toTime(t),to:toTime(t + need),loadId:l.id,what:'carga',note:'',by}; if (!slotClash(s,[...slots,...made],loads)) { best = s; break; } } if (best) break; }
    if (best) made.push({...best,id:make()}); else left.push(l);
  }
  return {made,left};
}
