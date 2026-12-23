// O dia inteiro: que entregas vão em cada veículo, por que ordem e a que horas.
import {roadMinutes, stopMinutes, toMin, type Pace} from './clock';
import {tripCost} from './costs';
import {pack, volume, zonesOf} from './pack';
import {stagesOf, unitsOf} from './plan';
import {distance, readSpot, ROAD, type Spot} from './route';
import type {Goods, Order, Unit, Vehicle} from './types';

export interface DayInput { orders: Order[]; vehicles: Vehicle[]; goods: Goods[]; depot: Spot | null; start: string; end: string; pace: Pace; fuelPrice: number; kmCost: number; hour: number; trips: number }
export interface DayStop { orderId: string; km: number; drive: number; service: number; eta: number; leave: number; wait: number }
export interface DayTrip { vehicleId: string; stops: DayStop[]; km: number; start: number; back: number; pause: number; volumePct: number; weight: number; cost: number }
export interface DayPlan { trips: DayTrip[]; out: {orderId: string; reason: string}[]; guessed: string[]; km: number; cost: number }
const GUESS = 12, RELOAD = 30, STEER = 270, REST = 45; // sem coordenadas contam-se 12 km; 45 min de pausa a cada 4 h 30 nos pesados
interface Job { o: Order; spot: Spot | null; out: number; back: number; outVol: number; backVol: number; units: number; from: number; to: number }
interface Trip { v: Vehicle; jobs: Job[] }
export const isHeavy = (v: Vehicle) => v.front.max + v.rear.max > 3700 || v.payload > 1600;

export function planDay(x: DayInput, budget = Math.min(15000,3000 + x.orders.length * 200)): DayPlan {
  const started = performance.now(), map = new Map(x.goods.map(g => [g.id,g])), day0 = toMin(x.start) ?? 480, day1 = toMin(x.end) ?? 1080;
  const jobs = x.orders.map((o): Job => {
    let out = 0, back = 0, outVol = 0, backVol = 0, units = 0;
    for (const l of o.lines) { const g = map.get(l.goodsId); if (!g) continue; units += l.qty; if (l.pick) { back += g.weight * l.qty; backVol += volume(g) * l.qty; } else { out += g.weight * l.qty; outVol += volume(g) * l.qty; } }
    return {o,spot:readSpot(o.address),out,back,outVol,backVol,units,from:toMin(o.from) ?? 0,to:toMin(o.to) ?? 1440};
  });
  const km = (a: Spot | null, b: Spot | null) => a && b ? distance(a,b) * ROAD * x.pace.km : a === b ? 0 : GUESS;
  const service = (j: Job) => j.o.service ?? stopMinutes(j.units);
  // Horas de uma viagem a partir de uma hora de saída. Devolve null se alguma janela falhar.
  function run(t: Trip, ready: number) {
    const stops: DayStop[] = [], heavy = isHeavy(t.v);
    let at: Spot | null = x.depot, total = 0, wheel = 0, pause = 0;
    const first = km(at,t.jobs[0].spot), start = Math.max(ready,Math.min(t.jobs[0].from - roadMinutes(first) * x.pace.road,day1));
    let now = start;
    const drive = (d: number) => { const m = roadMinutes(d) * x.pace.road; if (heavy && wheel + m > STEER) { now += REST; pause += REST; wheel = 0; } wheel += m; now += m; total += d; return roadMinutes(d); };
    for (const j of t.jobs) {
      const d = km(at,j.spot), base = drive(d), eta = Math.max(now,j.from);
      if (now > j.to + .5) return null;
      stops.push({orderId:j.o.id,km:d,drive:Math.round(base),service:Math.round(service(j)),eta,wait:eta - now,leave:eta + service(j) * x.pace.stop});
      now = stops.at(-1)!.leave; at = j.spot;
    }
    drive(km(at,x.depot));
    return now > day1 + .5 ? null : {stops,km:total,start,back:now,pause};
  }
  // As viagens de um mesmo veículo seguem-se umas às outras.
  function line(trips: Trip[]) {
    let ready = day0; const out: NonNullable<ReturnType<typeof run>>[] = [];
    for (const t of trips) { const r = run(t,ready); if (!r) return null; out.push(r); ready = r.back + RELOAD; }
    return out;
  }
  const room = new Map(x.vehicles.map(v => [v.id,volume(v)])), asked = new Map<string,Unit[]>(), known = new Map<string,boolean>();
  const unitsFor = (js: Job[]) => {
    const stops = js.map(j => ({id:j.o.id,name:'',address:''})), lines = js.flatMap(j => j.o.lines.map(l => ({...l,id:j.o.id + '_' + l.id,stopId:j.o.id})));
    const key = js.map(j => j.o.id).join('|'); if (!asked.has(key)) asked.set(key,unitsOf({stops,lines},map));
    return {units:asked.get(key)!,load:{stops,lines}};
  };
  function light(t: Trip) {
    let w = t.jobs.reduce((s,j) => s + j.out,0), vol = t.jobs.reduce((s,j) => s + j.outVol,0);
    if (w > t.v.payload || vol > room.get(t.v.id)! * .97) return false;
    for (const j of t.jobs) { w += j.back - j.out; vol += j.backVol - j.outVol; if (w > t.v.payload || vol > room.get(t.v.id)! * .97) return false; }
    return true;
  }
  // A arrumação confirma: tem de caber tudo, pela ordem das entregas, e as recolhas também.
  function fits(t: Trip) {
    const key = t.v.id + ':' + t.jobs.map(j => j.o.id).join('|'), seen = known.get(key);
    if (seen !== undefined) return seen;
    const {units,load} = unitsFor(t.jobs), full = t.jobs.reduce((s,j) => s + j.outVol,0) / room.get(t.v.id)!, result = pack({vehicle:t.v,units,budget:260,tries:full < .45 ? 4 : 16});
    const ok = !result.left.length && stagesOf(load,t.v,map,result.placed,6).every(s => !s.left.length);
    known.set(key,ok); return ok;
  }
  const price = (t: Trip, r: {km: number; start: number; back: number}) => tripCost(r.km,t.v,x).total + (r.back - r.start) / 60 * x.hour;
  const total = (all: Trip[]) => { let sum = 0; for (const v of x.vehicles) { const mine = all.filter(t => t.v === v); if (!mine.length) continue; const r = line(mine); if (!r) return Infinity; mine.forEach((t,i) => { sum += price(t,r[i]); }); } return sum; };
  type Put = {cost: number; next: Trip[]; trip: Trip};
  // Todos os sítios onde uma entrega pode entrar, do mais barato para o mais caro.
  function places(all: Trip[], j: Job, open: number): Put[] {
    const out: Put[] = [];
    for (const v of x.vehicles) {
      const mine = all.filter(t => t.v === v), others = all.filter(t => t.v !== v), before = line(mine), was = before ? mine.reduce((s,t,i) => s + price(t,before[i]),0) : 0;
      const attempt = (next: Trip[], trip: Trip, extra: number) => { if (!light(trip)) return; const r = line(next); if (r) out.push({cost:next.reduce((s,t,i) => s + price(t,r[i]),0) - was + extra,next:[...others,...next],trip}); };
      mine.forEach((t,i) => { for (let at = 0; at <= t.jobs.length; at++) { const trip = {v,jobs:[...t.jobs.slice(0,at),j,...t.jobs.slice(at)]}; attempt(mine.map((o,k) => k === i ? trip : o),trip,0); } });
      if (mine.length < x.trips) { const trip = {v,jobs:[j]}; attempt([...mine,trip],trip,mine.length ? open / 3 : open); }
    }
    return out.sort((a,b) => a.cost - b.cost);
  }
  const best1 = (all: Trip[], j: Job, open: number, checks = 8): Put | null => { for (const p of places(all,j,open).slice(0,checks)) if (fits(p.trip)) return p; return null; };
  function build(open: number) {
    let all: Trip[] = [], rest = [...jobs]; const out: Job[] = [];
    while (rest.length && performance.now() - started < budget) {
      // Primeiro quem perde mais se tiver de ir para a segunda escolha: janelas apertadas e cargas grandes.
      const ranked = rest.map(j => { const p = places(all,j,open); return {j,none:!p.length,value:p.length < 2 ? 1e6 + j.outVol / 1e6 : p[1].cost - p[0].cost + j.outVol / 1e6}; }).sort((a,b) => b.value - a.value), {j} = ranked[0], put = best1(all,j,open,14);
      if (put) all = put.next; else out.push(j);
      rest = rest.filter(o => o !== j);
    }
    return {all,out:[...out,...rest]};
  }
  function polish(s: {all: Trip[]; out: Job[]}, until: number) {
    let cost = total(s.all);
    for (let moved = true; moved && performance.now() - started < until;) {
      moved = false;
      for (const j of s.all.flatMap(t => t.jobs)) {
        if (performance.now() - started > until) break;
        const without = s.all.map(t => t.jobs.includes(j) ? {v:t.v,jobs:t.jobs.filter(o => o !== j)} : t).filter(t => t.jobs.length), left = total(without);
        if (left >= cost - .01) continue;
        for (const p of places(without,j,0).slice(0,4)) { const now = left + p.cost; if (now >= cost - .05) break; const changed = p.next.filter(t => !s.all.includes(t)); if (changed.every(fits)) { s.all = p.next; cost = total(s.all); moved = true; break; } }
      }
      // Tenta acabar com viagens inteiras, a começar pelas mais vazias, e passar as entregas para as outras.
      for (const t of [...s.all].sort((a,b) => a.jobs.length - b.jobs.length)) {
        if (performance.now() - started > until) break;
        if (!s.all.includes(t)) continue;
        let next: Trip[] | null = s.all.filter(o => o !== t);
        for (const j of [...t.jobs].sort((a,b) => b.outVol - a.outVol)) { const p: Put | null = next && best1(next,j,1e4,4); next = p && p.cost < 1e4 / 3 ? p.next : null; if (!next) break; }
        const now: number = next ? total(next) : Infinity;
        if (next && now < cost - .05) { s.all = next; cost = now; moved = true; }
      }
      // O que ficou de fora volta a tentar entrar.
      for (const j of [...s.out]) { const p = best1(s.all,j,0); if (p) { s.all = p.next; s.out = s.out.filter(o => o !== j); cost = total(s.all); moved = true; } }
    }
    return {...s,cost};
  }
  let best: ReturnType<typeof polish> | null = null;
  for (const open of [18,50,5]) {
    if (best && performance.now() - started > budget * .7) break;
    const s = polish(build(open),performance.now() - started + budget * .22);
    if (!best || s.out.length < best.out.length || s.out.length === best.out.length && s.cost < best.cost - .01) best = s;
  }
  const why = (j: Job) => {
    const zones = x.vehicles.filter(v => { const {units} = unitsFor([j]); return !pack({vehicle:v,units,budget:200,tries:8}).left.length; });
    if (!x.vehicles.length) return 'Não há veículos disponíveis';
    if (!zones.length) return j.o.lines.some(l => { const t = map.get(l.goodsId)?.temp; return t && t !== 'seco'; }) && !x.vehicles.some(v => zonesOf(v).some(z => z.temp !== 'seco')) ? 'Precisa de frio e nenhum veículo tem' : 'Não cabe numa só viagem em nenhum veículo';
    return zones.some(v => line([{v,jobs:[j]}])) ? 'Já não há tempo nem espaço neste dia' : 'A hora pedida não dá tempo para lá chegar';
  };
  const trips: DayTrip[] = [];
  for (const v of x.vehicles) {
    const mine = best!.all.filter(t => t.v === v), r = line(mine);
    r?.forEach((run,i) => trips.push({vehicleId:v.id,stops:run.stops,km:Math.round(run.km),start:run.start,back:run.back,pause:run.pause,weight:mine[i].jobs.reduce((s,j) => s + j.out,0),volumePct:mine[i].jobs.reduce((s,j) => s + j.outVol,0) / room.get(v.id)! * 100,cost:price(mine[i],run)}));
  }
  return {trips:trips.sort((a,b) => a.start - b.start),out:best!.out.map(j => ({orderId:j.o.id,reason:why(j)})),guessed:jobs.filter(j => !j.spot).map(j => j.o.id),km:trips.reduce((s,t) => s + t.km,0),cost:trips.reduce((s,t) => s + t.cost,0)};
}
