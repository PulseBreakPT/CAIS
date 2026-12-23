// Combustível e despesas: o consumo medido de depósito cheio a depósito cheio e o custo verdadeiro de cada viagem.
import {CO2_PER_LITRE, type Costs} from './costs';
import type {Expense, Load, Spent, Vehicle} from './types';

export const SPENT: [Spent,string][] = [['fuel','Combustível'],['toll','Portagem'],['park','Estacionamento'],['meal','Refeição ou dormida'],['repair','Oficina'],['other','Outra']];
export const spentName = (k: Spent) => SPENT.find(x => x[0] === k)![1];
export interface Burn { l100: number | null; price: number | null; km: number; litres: number; fills: number }
// Só conta entre dois depósitos cheios; pelo meio, os abastecimentos parciais somam-se. Uma falha nos quilómetros parte a conta.
export function burnOf(vehicleId: string, list: Expense[]): Burn {
  const fuel = list.filter(e => e.kind === 'fuel' && e.vehicleId === vehicleId && e.litres && e.litres > 0).sort((a,b) => (a.odo ?? 0) - (b.odo ?? 0) || a.date.localeCompare(b.date)), priced = fuel.filter(e => e.amount > 0).slice(-6);
  let from: number | null = null, sum = 0, km = 0, litres = 0, fills = 0;
  for (const e of fuel) {
    if (!e.odo) { from = null; sum = 0; continue; }
    sum += e.litres!;
    if (!e.full) continue;
    if (from !== null) { const d = e.odo - from, rate = d > 0 ? sum / d * 100 : 0; if (d >= 30 && rate > 2 && rate < 90) { km += d; litres += sum; fills++; } }
    from = e.odo; sum = 0;
  }
  const paid = priced.reduce((s,e) => s + e.amount,0), got = priced.reduce((s,e) => s + e.litres!,0);
  return {l100:fills ? Math.round(litres / km * 1000) / 10 : null,price:got ? Math.round(paid / got * 1000) / 1000 : null,km,litres,fills};
}
// O veículo com o consumo medido, para os planos usarem o que ele gasta mesmo.
export const measured = (v: Vehicle, list: Expense[]): Vehicle => { const b = burnOf(v.id,list); return b.l100 ? {...v,fuel:b.l100} : v; };
export interface TrueCost { km: number; litres: number; fuel: number; wear: number; extra: number; crew: number; total: number; co2: number; real: {km: boolean; fuel: boolean; price: boolean}; list: Expense[] }
export function trueCost(load: Load, v: Vehicle, c: Costs & {hour: number}, all: Expense[]): TrueCost {
  const b = burnOf(v.id,all), km = load.realKm || load.km, litres = km * (b.l100 ?? v.fuel) / 100, fuel = litres * (b.price ?? c.fuelPrice), wear = km * c.kmCost;
  // O combustível já está nos litros gastos: um depósito atestado nesta viagem serve também as seguintes.
  const list = all.filter(e => e.loadId === load.id), extra = list.filter(e => e.kind !== 'fuel').reduce((s,e) => s + e.amount,0);
  const hours = load.left && load.back ? Math.max(0,(Date.parse(load.back) - Date.parse(load.left)) / 36e5) : 0, crew = hours < 24 ? hours * c.hour : 0;
  return {km,litres,fuel,wear,extra,crew,total:fuel + wear + extra + crew,co2:litres * CO2_PER_LITRE,real:{km:Boolean(load.realKm),fuel:b.l100 !== null,price:b.price !== null},list};
}
