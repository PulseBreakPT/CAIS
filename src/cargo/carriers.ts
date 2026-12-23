// Transportadoras de fora: quanto levam por cada envio, pela tabela que deram, e quando compensa mais do que o veículo próprio.
import {adrOf} from './adr';
import type {DayPlan} from './day';
import {volume} from './pack';
import {distance, readSpot, ROAD, type Spot} from './route';
import type {Carrier, Goods, Order} from './types';

export interface Parcel { kg: number; m3: number; pallets: number; km: number | null; cold: boolean; adr: boolean; pick: boolean }
export function parcelOf(o: Order, goods: Map<string,Goods>, depot: Spot | null): Parcel {
  let kg = 0, m3 = 0, pallets = 0, cold = false; const spot = readSpot(o.address);
  for (const l of o.lines) { const g = goods.get(l.goodsId); if (!g) continue; kg += g.weight * l.qty; m3 += volume(g) * l.qty / 1e6; if (g.kind === 'palete') pallets += l.qty; if (g.temp && g.temp !== 'seco') cold = true; }
  return {kg,m3,pallets,km:depot && spot ? distance(depot,spot) * ROAD : null,cold,adr:Boolean(adrOf(o,goods)),pick:o.lines.some(l => l.pick)};
}
export interface Quote { carrier: Carrier; price: number; no: string } // no = porque não pode levar
export function quote(c: Carrier, p: Parcel): Quote {
  const no = p.pick ? 'Tem recolha no local' : p.cold && !c.cold ? 'Não transporta frio' : p.adr && !c.adr ? 'Não transporta matérias perigosas' : c.maxKg && p.kg > c.maxKg ? `Só leva até ${c.maxKg} kg` : c.maxKm && p.km !== null && p.km > c.maxKm ? `Só vai até ${c.maxKm} km` : p.km === null && (c.km > 0 || c.maxKm) ? 'Falta a distância' : '';
  const sum = c.base + p.kg * c.kg + p.m3 * c.m3 + p.pallets * c.pallet + (p.km ?? 0) * c.km;
  return {carrier:c,price:Math.round(Math.max(c.min,sum) * (1 + c.fuel / 100) * 100) / 100,no};
}
export const quotes = (list: Carrier[], p: Parcel) => list.map(c => quote(c,p)).sort((a,b) => Number(Boolean(a.no)) - Number(Boolean(b.no)) || a.price - b.price);
export interface Swap { trip: number; orders: {orderId: string; carrierId: string; price: number}[]; price: number; own: number; saves: number }
// Voltas inteiras que ficam mais baratas entregues a outros. Tirar só uma entrega raramente poupa: o veículo sai na mesma.
export function outsource(day: DayPlan, orders: Map<string,Order>, goods: Map<string,Goods>, depot: Spot | null, carriers: Carrier[]): Swap[] {
  return day.trips.flatMap((t,trip) => {
    const list = t.stops.map(s => ({orderId:s.orderId,best:quotes(carriers,parcelOf(orders.get(s.orderId)!,goods,depot)).find(q => !q.no)}));
    if (list.some(x => !x.best)) return [];
    const price = list.reduce((n,x) => n + x.best!.price,0);
    return [{trip,orders:list.map(x => ({orderId:x.orderId,carrierId:x.best!.carrier.id,price:x.best!.price})),price,own:t.cost,saves:t.cost - price}];
  });
}
