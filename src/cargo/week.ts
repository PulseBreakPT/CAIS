// A semana: espalha as entregas que podem mudar de dia, para sair menos vezes e com os veículos mais cheios.
import {planDay, type DayInput, type DayPlan} from './day';
import {volume} from './pack';
import {bestRoute, readSpot, routeKm, type Spot} from './route';
import {addDays} from './routines';
import type {Order, Vehicle} from './types';

export interface WeekInput extends Omit<DayInput,'orders' | 'vehicles'> { orders: Order[]; days: {date: string; vehicles: Vehicle[]}[]; slack: number; budget?: number } // slack = dias que se podem adiar quando a entrega não diz até quando serve
export interface WeekDay { date: string; orders: string[]; plan: DayPlan }
export interface WeekSum { km: number; cost: number; trips: number; full: number; out: number }
export interface WeekPlan { before: WeekSum; after: WeekSum; days: WeekDay[]; was: WeekDay[]; moved: {orderId: string; from: string; to: string}[] }
export const lastDay = (o: Order, slack: number) => o.last && o.last >= o.date ? o.last : addDays(o.date,slack);
export function planWeek(x: WeekInput): WeekPlan {
  const dates = x.days.map(d => d.date), first = dates[0], goods = new Map(x.goods.map(g => [g.id,g])), fleet = new Map(x.days.map(d => [d.date,d.vehicles])), budget = x.budget ?? 1800;
  const size = new Map(x.orders.map(o => [o.id,o.lines.reduce((s,l) => { const g = goods.get(l.goodsId); return g && !l.pick ? {vol:s.vol + volume(g) * l.qty,kg:s.kg + g.weight * l.qty} : s; },{vol:0,kg:0})])), spot = new Map(x.orders.map(o => [o.id,readSpot(o.address)]));
  // Uma entrega atrasada conta para o primeiro dia. Nunca se antecipa: a mercadoria pode ainda não estar pronta.
  const home = (o: Order) => dates.find(d => d >= o.date) ?? dates.at(-1)!, may = (o: Order) => dates.filter(d => d >= home(o) && (d === home(o) || d <= lastDay({...o,date:o.date < first ? first : o.date},x.slack)));
  const at = new Map(x.orders.map(o => [o.id,home(o)])), known = new Map<string,number>();
  // Conta rápida de um dia: quilómetros da volta, saídas precisas e o que passa da frota.
  const guess = (d: string, list: Order[]) => {
    if (!list.length) return 0;
    const key = d + list.map(o => o.id).sort().join(); if (known.has(key)) return known.get(key)!;
    const cars = [...fleet.get(d)!].sort((a,b) => volume(b) - volume(a)), pts = list.map(o => spot.get(o.id)).filter((s): s is Spot => Boolean(s)), start = x.depot ?? pts[0], vol = list.reduce((s,o) => s + size.get(o.id)!.vol,0), kg = list.reduce((s,o) => s + size.get(o.id)!.kg,0);
    let km = (list.length - pts.length) * 12; if (start && pts.length) km += routeKm(start,bestRoute(start,pts));
    let trips = 0, v = vol / .82, w = kg; for (let n = 0; n < x.trips && (v > 0 || w > 0); n++) for (const c of cars) { if (v <= 0 && w <= 0) break; v -= volume(c); w -= c.payload; trips++; }
    const cost = !cars.length ? 1e6 * list.length : km * (1 + .35 * Math.max(0,trips - 1)) * .75 + trips * 55 + Math.max(0,v) / 1e6 * 400 + Math.max(0,w) * 2; known.set(key,cost); return cost;
  };
  const on = (d: string) => x.orders.filter(o => at.get(o.id) === d), free = x.orders.filter(o => may(o).length > 1);
  for (let turn = 0, moved = true; moved && turn < 8; turn++) {
    moved = false;
    for (const o of free) { const now = at.get(o.id)!, here = on(now), stay = guess(now,here) - guess(now,here.filter(y => y !== o)), best = may(o).filter(d => d !== now).map(d => ({d,c:guess(d,[...on(d),o]) - guess(d,on(d)) + 2 * (dates.indexOf(d) - dates.indexOf(home(o)))})).sort((a,b) => a.c - b.c)[0]; if (best && best.c < stay + 2 * (dates.indexOf(now) - dates.indexOf(home(o))) - 1) { at.set(o.id,best.d); moved = true; } }
    // Fechar um dia inteiro só se vê mudando tudo de uma vez.
    for (const d of dates) { const list = on(d); if (!list.length || list.some(o => may(o).length < 2)) continue; const was = new Map(at), sum = () => dates.reduce((s,y) => s + guess(y,on(y)),0), before = sum(); for (const o of list) { const to = may(o).filter(y => y !== d).sort((a,b) => guess(a,[...on(a),o]) - guess(a,on(a)) - guess(b,[...on(b),o]) + guess(b,on(b)))[0]; at.set(o.id,to); } if (sum() < before - 1) moved = true; else was.forEach((v,k) => at.set(k,v)); }
  }
  const {orders:_,days:__,slack:___,...rest} = x, plans = new Map<string,DayPlan>();
  const plan = (d: string, list: Order[]) => { const key = d + '|' + list.map(o => o.id).sort().join(); if (!plans.has(key)) plans.set(key,planDay({...rest,orders:list,vehicles:fleet.get(d)!},budget)); return plans.get(key)!; };
  const full = (of: (o: Order) => string): WeekDay[] => dates.map(date => { const list = x.orders.filter(o => of(o) === date); return {date,orders:list.map(o => o.id),plan:plan(date,list)}; });
  const total = (days: WeekDay[]): WeekSum => { const trips = days.flatMap(d => d.plan.trips); return {km:days.reduce((s,d) => s + d.plan.km,0),cost:days.reduce((s,d) => s + d.plan.cost,0),trips:trips.length,full:trips.length ? trips.reduce((s,t) => s + t.volumePct,0) / trips.length : 0,out:days.reduce((s,d) => s + d.plan.out.length,0)}; };
  const was = full(home); let days = full(o => at.get(o.id)!);
  // O que não coube no dia tenta outro dia em que ainda sirva.
  for (const o of days.flatMap(d => d.plan.out).map(y => x.orders.find(o => o.id === y.orderId)!)) for (const d of may(o)) { if (d === at.get(o.id)) continue; const list = [...on(d),o], p = plan(d,list), had = days.find(y => y.date === d)!.plan.out.length; if (p.out.length <= had) { at.set(o.id,d); days = full(y => at.get(y.id)!); break; } }
  const before = total(was), after = total(days);
  // Se a conta certa não confirma a poupança, fica tudo como estava.
  if (after.out > before.out || after.out === before.out && after.cost >= before.cost - 1) return {before,after:before,days:was,was,moved:[]};
  return {before,after,days,was,moved:x.orders.filter(o => at.get(o.id) !== home(o)).map(o => ({orderId:o.id,from:home(o),to:at.get(o.id)!}))};
}
