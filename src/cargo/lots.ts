// Lotes e validades: sai primeiro o que acaba primeiro, e fica escrito que lote foi para que cliente.
import {contentOf} from './pallets';
import type {Goods, Load, Lot, LotUse} from './types';

const by = (a: Lot, b: Lot) => (a.until || '9999').localeCompare(b.until || '9999') || a.at.localeCompare(b.at);
export const expired = (l: Pick<Lot,'until'>, day: string) => l.until !== '' && l.until < day;
export const daysLeft = (l: Pick<Lot,'until'>, day: string) => l.until ? Math.round((Date.parse(l.until) - Date.parse(day)) / 864e5) : null;
export const lotsOf = (lots: Lot[], goodsId: string) => lots.filter(l => l.goodsId === goodsId && l.qty > 0).sort(by);
// Quanto se entrega de cada artigo em cada paragem, já com as paletes abertas.
function wanted(load: Pick<Load,'lines' | 'stops' | 'plan'>, goods: Map<string,Goods>) {
  const out: {goodsId: string; stopId: string; qty: number}[] = [], add = (goodsId: string, stopId: string, qty: number) => { const r = out.find(x => x.goodsId === goodsId && x.stopId === stopId); if (r) r.qty += qty; else out.push({goodsId,stopId,qty}); };
  const placed = load.plan?.placed;
  for (const s of load.stops) {
    const n = new Map<string,number>();
    if (placed) for (const b of placed) { if (b.stopId === s.id) n.set(b.goodsId,(n.get(b.goodsId) ?? 0) + 1); }
    else for (const l of load.lines) if (l.stopId === s.id && !l.pick) n.set(l.goodsId,(n.get(l.goodsId) ?? 0) + l.qty);
    n.forEach((qty,id) => { const g = goods.get(id); if (g?.build) contentOf(g.build).forEach((k,inner) => add(inner,s.id,k * qty)); else add(id,s.id,qty); });
  }
  return out;
}
// Reparte pelos lotes. O que passou do prazo não sai; o que não tem lote fica dito em `loose`.
export function allocate(load: Pick<Load,'lines' | 'stops' | 'plan'>, lots: Lot[], goods: Map<string,Goods>, day: string): {uses: LotUse[]; loose: {goodsId: string; stopId: string; qty: number; expired: number}[]} {
  const rest = new Map(lots.map(l => [l.id,l.qty])), uses: LotUse[] = [], loose: ReturnType<typeof allocate>['loose'] = [];
  for (const w of wanted(load,goods)) {
    const mine = lotsOf(lots,w.goodsId); if (!mine.length) continue;
    let need = w.qty;
    for (const l of mine) { const take = expired(l,day) ? 0 : Math.min(need,rest.get(l.id)!); if (take > 0) { uses.push({lotId:l.id,code:l.code,goodsId:w.goodsId,stopId:w.stopId,qty:take}); rest.set(l.id,rest.get(l.id)! - take); need -= take; } }
    if (need > 0) loose.push({goodsId:w.goodsId,stopId:w.stopId,qty:need,expired:mine.filter(l => expired(l,day)).reduce((s,l) => s + l.qty,0)});
  }
  return {uses,loose};
}
// O que cada carga vai levar, contando com as que saem antes dela.
export function reserve(load: Load, loads: Load[], lots: Lot[], goods: Map<string,Goods>, day: string) {
  const key = (l: Load) => l.date + (l.start ?? '99') + l.number; let left = lots;
  for (const l of loads.filter(x => x.id !== load.id && (x.state === 'prep' || x.state === 'ready') && key(x) < key(load)).sort((a,b) => key(a).localeCompare(key(b)))) {
    const taken = new Map<string,number>(); allocate(l,left,goods,day).uses.forEach(u => taken.set(u.lotId,(taken.get(u.lotId) ?? 0) + u.qty));
    left = left.map(x => taken.has(x.id) ? {...x,qty:x.qty - taken.get(x.id)!} : x);
  }
  return allocate(load,left,goods,day > load.date ? day : load.date);
}
export interface Trail { load: Load; stop: Load['stops'][number]; qty: number }
export const trail = (lotId: string, loads: Load[]): Trail[] => loads.flatMap(load => (load.lots ?? []).filter(u => u.lotId === lotId).flatMap(u => { const stop = load.stops.find(s => s.id === u.stopId); return stop ? [{load,stop,qty:u.qty}] : []; })).sort((a,b) => b.load.date.localeCompare(a.load.date));
