// Entrega dada a uma transportadora: a mercadoria sai do armazém e dos lotes; se se anular, volta.
import {allocate} from '../cargo/lots';
import {goodsMap} from '../cargo/plan';
import type {LotUse, Order} from '../cargo/types';
import {contents, getData, save, shift, today} from './store';

const takes = (o: Order) => { const n: Record<string,number> = {}; o.lines.filter(l => !l.pick).forEach(l => contents(l.goodsId,l.qty,n)); return Object.entries(n); };
const lots = (uses: LotUse[], sign: 1 | -1) => uses.forEach(u => { const l = getData().lots.find(x => x.id === u.lotId); if (l) save('lots',{...l,qty:Math.max(0,l.qty + sign * u.qty)}); });
export function ship(o: Order, carrierId: string, price: number, ref: string) {
  const d = getData(), name = d.carriers.find(c => c.id === carrierId)?.name ?? 'Transportadora', uses = allocate({stops:[{id:o.id,name:o.name,address:''}],lines:o.lines.map(l => ({...l,stopId:o.id})),plan:null},d.lots,goodsMap(d.goods),today()).uses;
  takes(o).forEach(([id,n]) => shift(id,-n,'saida',`${o.number}, por ${name}`,o.id)); lots(uses,-1);
  save('orders',{...o,ship:{carrierId,price,at:new Date().toISOString(),ref:ref.trim(),...(uses.length ? {lots:uses} : {})}});
}
export function unship(o: Order) { takes(o).forEach(([id,n]) => shift(id,n,'acerto',`${o.number} já não segue por transportadora`,o.id)); lots(o.ship?.lots ?? [],1); save('orders',{...o,ship:null}); }
export const shipped = (o: Order, by: string) => save('orders',{...o,ship:{...o.ship!,done:new Date().toISOString(),by:by.trim()}});
