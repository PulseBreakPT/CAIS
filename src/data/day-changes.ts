// Mudar uma volta que já está na estrada: horas, ordem, entrega urgente e passagem para outro veículo.
import {ask} from '../cargo/client';
import {toTime} from '../cargo/clock';
import {allocate} from '../cargo/lots';
import {packBoth} from '../cargo/decks';
import type {Replan} from '../cargo/live';
import {fitted, goodsMap, unitsOf} from '../cargo/plan';
import type {Load, Order, Placed, Stop} from '../cargo/types';
import {contents, getData, newLoad, patchLoad, save, shift, today, uid} from './store';

// A posição na lista muda, e o plano guarda-a em cada volume.
const renumber = <T extends {stopId: string; stop: number}>(list: T[], stops: Stop[]) => list.map(b => ({...b,stop:Math.max(0,stops.findIndex(s => s.id === b.stopId))}));
export function applyPlan(loadId: string, plan: Replan) {
  patchLoad(loadId,l => {
    const eta = new Map(plan.next.map(n => [n.stop.id,toTime(n.eta)])), rest = plan.stops.map(s => l.stops.find(x => x.id === s.id)!), stops = [...l.stops.filter(s => !rest.includes(s)),...rest].map(s => eta.has(s.id) ? {...s,eta:eta.get(s.id)} : s);
    return {stops,plan:l.plan && {...l.plan,placed:renumber(l.plan.placed,stops),stages:l.plan.stages?.map(s => ({...s,placed:renumber(s.placed,stops)}))}};
  });
}
export function addUrgent(loadId: string, o: Order, plan: Replan) {
  const l = getData().loads.find(x => x.id === loadId)!, id = uid(), stop: Stop = {id,name:o.name,address:o.address,phone:o.phone,note:o.note,orderId:o.id,from:o.from,to:o.to}, lines = o.lines.map(x => ({id:uid(),goodsId:x.goodsId,qty:x.qty,stopId:id,...(x.pick ? {pick:true} : {})})), at = plan.stops.findIndex(s => s.id === 'urgente');
  const order = plan.stops.map(s => s.id === 'urgente' ? stop : l.stops.find(x => x.id === s.id)!), eta = new Map(plan.next.map((n,i) => [order[i].id,toTime(n.eta)])), stops = [...l.stops.filter(s => !order.includes(s)),...order].map(s => ({...s,eta:eta.get(s.id) ?? s.eta}));
  let more: Partial<Load> = {stops,lines:[...l.lines,...lines]};
  if (l.state === 'out' && l.plan) {
    const map = goodsMap(getData().goods), v = fitted(getData().vehicles.find(x => x.id === l.vehicleId)!,l), ahead = new Set(order.slice(at).map(s => s.id)), old = renumber(l.plan.placed,stops), fixed = old.filter(b => ahead.has(b.stopId)), units = unitsOf({stops,lines},map);
    const r = packBoth({vehicle:v,units,fixed,respect:false,budget:900}), now = r.placed.filter(b => b.stopId === id), out: Record<string,number> = {};
    now.forEach(b => contents(b.goodsId,1,out)); Object.entries(out).forEach(([g,n]) => shift(g,-n,'saida',l.number,l.id));
    const uses = allocate({stops:[stop],lines,plan:{...l.plan,placed:now}},getData().lots,map,today()).uses;
    uses.forEach(u => { const lot = getData().lots.find(x => x.id === u.lotId)!; save('lots',{...lot,qty:Math.max(0,lot.qty - u.qty)}); });
    const sum = {...l.dispatched}; Object.entries(out).forEach(([g,n]) => { sum[g] = (sum[g] ?? 0) + n; });
    more = {...more,dispatched:sum,plan:{...l.plan,placed:[...old,...now],left:[...l.plan.left,...r.left],stages:l.plan.stages?.map(s => ({...s,placed:renumber(s.placed,stops)}))},...(uses.length ? {lots:[...(l.lots ?? []),...uses]} : {})};
  }
  patchLoad(loadId,more); save('orders',{...o,loadId});
}
// O que falta entregar passa para outro veículo. O que já foi feito fica na carga de origem, com as provas.
export async function handOver(loadId: string, vehicleId: string, driverId: string, plan: Replan, note: string): Promise<string> {
  const d = getData(), l = d.loads.find(x => x.id === loadId)!, v = d.vehicles.find(x => x.id === vehicleId)!, driver = d.drivers.find(x => x.id === driverId), who = {driver:driver?.name ?? '',driverId:driver?.id};
  const done = l.stops.filter(s => s.proof), eta = new Map(plan.next.map(n => [n.stop.id,toTime(n.eta)])), stops = plan.stops.map(s => ({...l.stops.find(x => x.id === s.id)!,arrived:undefined,eta:eta.get(s.id)})), ids = new Set(stops.map(s => s.id)), lines = l.lines.filter(x => ids.has(x.stopId));
  const base: Load = {...l,...who,vehicleId,stops,lines,plan:null,loaded:[],aside:[],zones:null,solo:undefined,seen:null}, fresh = await ask({type:'plan',load:base,vehicle:v,goods:d.goods,keep:'none'});
  if (!done.length) { save('loads',{...base,plan:fresh}); return l.id; }
  const mine: Record<string,number> = {}; l.plan?.placed.filter(b => ids.has(b.stopId)).forEach((b: Placed) => contents(b.goodsId,1,mine));
  const kept = {...l.dispatched}; Object.entries(mine).forEach(([g,n]) => { kept[g] = Math.max(0,(kept[g] ?? 0) - n); });
  const next = newLoad({...base,id:uid(),number:'',name:`${l.name || l.number}, continuação`,plan:fresh,from:l.id,photos:[],dispatched:mine,lots:l.lots?.filter(u => ids.has(u.stopId)),left:new Date().toISOString(),state:'out',km:0,realKm:null});
  next.number = 'C' + String(Math.max(0,...d.loads.map(x => Number(x.number.slice(1)) || 0)) + 1).padStart(3,'0');
  save('loads',next);
  save('loads',{...l,stops:done.map(s => ({...s})),lines:l.lines.filter(x => !ids.has(x.stopId)),dispatched:kept,lots:l.lots?.filter(u => !ids.has(u.stopId)),plan:l.plan && {...l.plan,placed:renumber(l.plan.placed.filter(b => !ids.has(b.stopId)),done),stages:l.plan.stages?.filter(s => !ids.has(s.stopId))},name:`${l.name || l.number}${note ? ` (${note})` : ''}`});
  stops.forEach(s => { const o = getData().orders.find(x => x.id === s.orderId); if (o) save('orders',{...o,loadId:next.id}); });
  return next.id;
}
