import {inspect, pack} from './pack';
import {planDay, type DayInput, type DayPlan} from './day';
import {buildPallets, type Base, type Built} from './pallets';
import {fitted, signature, stagesOf, unitsOf} from './plan';
import type {Goods, Load, Placed, Plan, Temp, Unit, Vehicle, Zone} from './types';

export type Job =
  | {type: 'plan'; load: Load; vehicle: Vehicle; goods: Goods[]; keep: 'all' | 'loaded' | 'none'}
  | {type: 'split'; load: Load; vehicles: Vehicle[]; goods: Goods[]}
  | {type: 'compare'; load: Load; vehicles: Vehicle[]; goods: Goods[]}
  | {type: 'capacity'; goods: Goods; vehicles: Vehicle[]}
  | {type: 'day'; input: DayInput}
  | {type: 'pallets'; units: Unit[]; base: Base; height: number; max: number}
  | {type: 'wall'; load: Load; vehicle: Vehicle; goods: Goods[]};
export interface Fit { vehicleId: string; placed: number; left: number; volumePct: number }
export interface Split { trips: {vehicleId: string; keys: string[]; volumePct: number; weight: number}[]; left: number }
export type Answer<J extends Job> = J['type'] extends 'plan' ? Plan : J['type'] extends 'split' ? Split : J['type'] extends 'day' ? DayPlan : J['type'] extends 'pallets' ? {pallets: Built[]; left: Unit[]} : J['type'] extends 'wall' ? Zone[] | null : Fit[];

// Onde pôr as divisórias móveis: o frio fica com o comprimento de que precisa e o resto é seco.
function wall({load,vehicle,goods}: Extract<Job,{type: 'wall'}>): Zone[] | null {
  const units = unitsOf(load,new Map(goods.map(g => [g.id,g]))), temps = (['congelado','fresco','seco'] as Temp[]).filter(t => units.some(u => (u.temp ?? 'seco') === t));
  if (temps.length < 2) return temps[0] && temps[0] !== 'seco' ? [{to:vehicle.l,temp:temps[0]}] : null;
  const need = temps.map(temp => { const {placed,left} = pack({vehicle:{...vehicle,zones:undefined,temp},units:units.filter(u => (u.temp ?? 'seco') === temp),respect:load.respect,budget:500,tries:20}); return left.length ? vehicle.l : placed.reduce((m,b) => Math.max(m,b.x + b.l),0) + 6; });
  const spare = vehicle.l - need.reduce((a,b) => a + b,0);
  let at = 0;
  // Sobra comprimento: reparte-se, para se poder trabalhar. Falta: fica proporcional e o plano diz o que não cabe.
  return temps.map((temp,i) => { at += spare >= 0 ? need[i] + spare / temps.length : vehicle.l * need[i] / (vehicle.l - spare); return {to:i === temps.length - 1 ? vehicle.l : Math.round(at),temp}; });
}
function plan({load,vehicle:raw,goods,keep}: Extract<Job,{type: 'plan'}>): Plan {
  const vehicle = fitted(raw,load), map = new Map(goods.map(g => [g.id,g])), all = unitsOf(load,map), aside = new Set(load.aside), units = all.filter(u => !aside.has(u.key));
  // O que foi posto à mão fica onde está, desde que continue a cumprir as regras.
  const fixed: Placed[] = [];
  if (keep !== 'none' && load.plan) {
    const loaded = new Set(load.loaded);
    const byKey = new Map<string,Unit>(units.map(u => [u.key,u]));
    for (const b of [...load.plan.placed].sort((a,c) => a.z - c.z)) {
      const u = byKey.get(b.key);
      if (!u || keep === 'loaded' && !loaded.has(b.key)) continue;
      const size = [u.l,u.w,u.h], next = {...u,axes:b.axes,...(b.spin === undefined ? {} : {spin:b.spin}),x:b.x,y:b.y,z:b.z,l:size[b.axes[0]],w:size[b.axes[1]],h:size[b.axes[2]]};
      if (inspect(next,fixed,vehicle).ok && fixed.reduce((s,f) => s + f.weight,u.weight) <= vehicle.payload) fixed.push(next);
    }
  }
  const done = new Set(fixed.map(b => b.key)), rest = units.filter(u => !done.has(u.key));
  const best = pack({vehicle,units:rest,fixed,respect:load.respect});
  // Se a ordem de entrega estiver a deixar carga de fora, a pessoa tem de saber quanto.
  const free = best.left.length && load.respect && load.stops.length > 1
    ? Math.max(0,best.left.length - pack({vehicle,units:rest,fixed,respect:false,budget:800}).left.length) : 0;
  const stages = stagesOf(load,vehicle,map,best.placed);
  return {...(stages.length ? {stages} : {}),placed:best.placed,left:[...best.left,...all.filter(u => aside.has(u.key)).map(u => ({key:u.key,goodsId:u.goodsId,stopId:u.stopId,reason:'manual' as const}))],
    signature:signature(load,vehicle,map),manual:keep === 'all',tries:best.tries,ms:best.ms,free};
}
const share = (placed: Placed[], v: Vehicle) => placed.reduce((s,b) => s + b.l * b.w * b.h,0) / (v.l * v.w * v.h) * 100;
// Menor número de viagens: enche primeiro o veículo que leva mais e, no fim, desce para o mais pequeno que chega.
function split({load,vehicles,goods}: Extract<Job,{type: 'split'}>): Split {
  let rest = unitsOf(load,new Map(goods.map(g => [g.id,g])));
  const trips: Split['trips'] = [], bySize = [...vehicles].sort((a,b) => a.l * a.w * a.h - b.l * b.w * b.h), started = performance.now();
  const room = (b: Placed[]) => b.reduce((s,p) => s + p.l * p.w * p.h,0), run = (vehicle: Vehicle) => pack({vehicle,units:rest,respect:load.respect,budget:600,tries:6});
  while (rest.length && trips.length < 12 && performance.now() - started < 20000) {
    let best: {vehicle: Vehicle; placed: Placed[]} | null = null;
    for (const vehicle of bySize) {
      const {placed,left} = run(vehicle);
      if (!placed.length) continue;
      if (!best || room(placed) > room(best.placed) * 1.001) best = {vehicle,placed};
      if (!left.length) break;
    }
    if (!best) break;
    const keys = new Set(best.placed.map(b => b.key));
    trips.push({vehicleId:best.vehicle.id,keys:[...keys],volumePct:share(best.placed,best.vehicle),weight:best.placed.reduce((s,b) => s + b.weight,0)});
    rest = rest.filter(u => !keys.has(u.key));
  }
  return {trips,left:rest.length};
}
export function solve<J extends Job>(job: J): Answer<J> {
  if (job.type === 'plan') return plan(job) as Answer<J>;
  if (job.type === 'day') return planDay(job.input) as Answer<J>;
  if (job.type === 'pallets') return buildPallets(job.units,job.base,job.height,job.max) as Answer<J>;
  if (job.type === 'wall') return wall(job) as Answer<J>;
  if (job.type === 'split') return split(job) as Answer<J>;
  if (job.type === 'compare') {
    // Cada veículo é comparado com as suas próprias zonas.
    const units = unitsOf(job.load,new Map(job.goods.map(g => [g.id,g])));
    return job.vehicles.map(v => {
      const {placed,left} = pack({vehicle:v,units,respect:job.load.respect,budget:500,tries:8});
      return {vehicleId:v.id,placed:placed.length,left:left.length,volumePct:share(placed,v)};
    }) as Answer<J>;
  }
  if (job.type !== 'capacity') throw new Error('Cálculo desconhecido.');
  const g = job.goods;
  return job.vehicles.map(raw => {
    // Para saber quantos cabem, conta-se o veículo todo à temperatura certa.
    const v = {...raw,zones:undefined,temp:g.temp};
    const n = Math.min(500,Math.floor(v.l * v.w * v.h / (g.l * g.w * g.h)),g.weight ? Math.floor(v.payload / g.weight) : 500);
    const units = unitsOf({stops:[{id:'s',name:'',address:''}],lines:[{id:'n',goodsId:g.id,qty:n,stopId:'s'}]},new Map([[g.id,g]]));
    const {placed} = pack({vehicle:v,units,budget:400,tries:3});
    return {vehicleId:v.id,placed:placed.length,left:0,volumePct:share(placed,v)};
  }) as Answer<J>;
}
