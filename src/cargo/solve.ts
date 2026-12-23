import {deckOf, onDeck, packBoth} from './decks';
import {lashings, TIE} from './lashing';
import {inspect, measure, pack, reachOf, spreadOf} from './pack';
import {planDay, type DayInput, type DayPlan} from './day';
import {planWeek, type WeekInput, type WeekPlan} from './week';
import {buildPallets, type Base, type Built} from './pallets';
import {fitted, signature, stagesOf, unitsOf} from './plan';
import type {Goods, Load, Placed, Plan, Style, Temp, Unit, Vehicle, Zone} from './types';

export type Job =
  | {type: 'plan'; load: Load; vehicle: Vehicle; goods: Goods[]; keep: 'all' | 'loaded' | 'none'}
  | {type: 'options'; load: Load; vehicle: Vehicle; goods: Goods[]}
  | {type: 'split'; load: Load; vehicles: Vehicle[]; goods: Goods[]}
  | {type: 'compare'; load: Load; vehicles: Vehicle[]; goods: Goods[]}
  | {type: 'capacity'; goods: Goods; vehicles: Vehicle[]}
  | {type: 'day'; input: DayInput}
  | {type: 'week'; input: WeekInput}
  | {type: 'pallets'; units: Unit[]; base: Base; height: number; max: number}
  | {type: 'wall'; load: Load; vehicle: Vehicle; goods: Goods[]};
// Um dos planos a comparar: metros livres à porta, altura do peso em %, desvio para o lado, cintas, volumes altos e entregas espalhadas.
export interface Option { style: Style; plan: Plan; left: number; free: number; high: number; off: number; straps: number; reach: number; spread: number; axle: number }
export interface Fit { vehicleId: string; placed: number; left: number; volumePct: number }
export interface Split { trips: {vehicleId: string; keys: string[]; volumePct: number; weight: number}[]; left: number }
export type Answer<J extends Job> = J['type'] extends 'plan' ? Plan : J['type'] extends 'options' ? Option[] : J['type'] extends 'split' ? Split : J['type'] extends 'day' ? DayPlan : J['type'] extends 'week' ? WeekPlan : J['type'] extends 'pallets' ? {pallets: Built[]; left: Unit[]} : J['type'] extends 'wall' ? Zone[] | null : Fit[];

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
      const deck = b.deck && vehicle.trailer ? 1 : 0, where = deckOf(vehicle,deck,[]), near = onDeck(fixed,deck);
      if (b.deck && !vehicle.trailer) continue;
      if (inspect(next,near,where).ok && near.reduce((s,f) => s + f.weight,u.weight) <= where.payload) fixed.push(deck ? {...next,deck:1} : next);
    }
  }
  const done = new Set(fixed.map(b => b.key)), rest = units.filter(u => !done.has(u.key));
  const best = packBoth({vehicle,units:rest,fixed,respect:load.respect,style:load.style});
  // Se a ordem de entrega estiver a deixar carga de fora, a pessoa tem de saber quanto.
  const free = best.left.length && load.respect && load.stops.length > 1
    ? Math.max(0,best.left.length - packBoth({vehicle,units:rest,fixed,respect:false,budget:800}).left.length) : 0;
  const stages = stagesOf(load,vehicle,map,best.placed);
  return {...(stages.length ? {stages} : {}),placed:best.placed,left:[...best.left,...all.filter(u => aside.has(u.key)).map(u => ({key:u.key,goodsId:u.goodsId,stopId:u.stopId,reason:'manual' as const}))],
    signature:signature(load,vehicle,map),manual:keep === 'all',tries:best.tries,ms:best.ms,free};
}
const share = (placed: Placed[], v: Vehicle) => placed.reduce((s,b) => s + b.l * b.w * b.h,0) / (v.l * v.w * v.h + (v.trailer ? v.trailer.l * v.trailer.w * v.trailer.h : 0)) * 100;
// Menor número de viagens: enche primeiro o veículo que leva mais e, no fim, desce para o mais pequeno que chega.
const STYLES: Style[] = ['cheio','facil','estavel'];
function options({load,vehicle:raw,goods}: Extract<Job,{type: 'options'}>): Option[] {
  const v = fitted(raw,load);
  return STYLES.map(style => {
    const p = plan({type:'plan',load:{...load,style},vehicle:raw,goods,keep:load.loaded.length ? 'loaded' : 'none'}), sides = ([0,1] as const).filter(d => !d || v.trailer).map(d => ({v:deckOf(v,d,p.placed),b:onDeck(p.placed,d)})), m = sides.map(s => measure(s.b,s.v)), weight = m.reduce((s,x) => s + x.weight,0) || 1;
    const straps = sides.reduce((s,x) => s + lashings(x.b,x.v,load.tie ?? TIE).reduce((n,y) => n + y.count,0),0);
    return {style,plan:p,left:p.left.length,free:sides.reduce((s,x,i) => s + x.v.l - m[i].length,0),high:sides.reduce((s,x) => s + x.b.reduce((n,b) => n + b.weight * (b.z + b.h / 2) / x.v.h,0),0) / weight * 100,off:Math.max(...sides.map((x,i) => m[i].y === null ? 0 : Math.abs(m[i].y! - x.v.w / 2))),straps,reach:Math.round(reachOf(p.placed) * p.placed.length),spread:sides.reduce((s,x) => s + spreadOf(x.b,x.v.l),0),axle:Math.max(...m.flatMap(x => [x.axles.front.pct,x.axles.rear.pct]))};
  });
}
function split({load,vehicles,goods}: Extract<Job,{type: 'split'}>): Split {
  let rest = unitsOf(load,new Map(goods.map(g => [g.id,g])));
  const trips: Split['trips'] = [], bySize = [...vehicles].sort((a,b) => a.l * a.w * a.h - b.l * b.w * b.h), started = performance.now();
  const room = (b: Placed[]) => b.reduce((s,p) => s + p.l * p.w * p.h,0), run = (vehicle: Vehicle) => packBoth({vehicle,units:rest,respect:load.respect,budget:600,tries:6});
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
  if (job.type === 'options') return options(job) as Answer<J>;
  if (job.type === 'week') return planWeek(job.input) as Answer<J>;
  if (job.type === 'day') return planDay(job.input) as Answer<J>;
  if (job.type === 'pallets') return buildPallets(job.units,job.base,job.height,job.max) as Answer<J>;
  if (job.type === 'wall') return wall(job) as Answer<J>;
  if (job.type === 'split') return split(job) as Answer<J>;
  if (job.type === 'compare') {
    // Cada veículo é comparado com as suas próprias zonas.
    const units = unitsOf(job.load,new Map(job.goods.map(g => [g.id,g])));
    return job.vehicles.map(v => {
      const {placed,left} = packBoth({vehicle:v,units,respect:job.load.respect,budget:500,tries:8});
      return {vehicleId:v.id,placed:placed.length,left:left.length,volumePct:share(placed,v)};
    }) as Answer<J>;
  }
  if (job.type !== 'capacity') throw new Error('Cálculo desconhecido.');
  const g = job.goods;
  return job.vehicles.map(raw => {
    // Para saber quantos cabem, conta-se o veículo todo à temperatura certa.
    const v = {...raw,zones:undefined,temp:g.temp};
    const n = Math.min(500,Math.floor((v.l * v.w * v.h + (v.trailer ? v.trailer.l * v.trailer.w * v.trailer.h : 0)) / (g.l * g.w * g.h)),g.weight ? Math.floor((v.payload + (v.trailer?.payload ?? 0)) / g.weight) : 500);
    const units = unitsOf({stops:[{id:'s',name:'',address:''}],lines:[{id:'n',goodsId:g.id,qty:n,stopId:'s'}]},new Map([[g.id,g]]));
    const {placed} = packBoth({vehicle:v,units,budget:400,tries:3});
    return {vehicleId:v.id,placed:placed.length,left:0,volumePct:share(placed,v)};
  }) as Answer<J>;
}
