import type {Load, Vehicle} from './types';

export const CO2_PER_LITRE = 2.68; // kg por litro de gasóleo queimado
export interface Costs { fuelPrice: number; kmCost: number }
export function tripCost(km: number, v: Pick<Vehicle,'fuel'>, c: Costs) {
  const litres = km * v.fuel / 100;
  return {litres,fuel:litres * c.fuelPrice,total:litres * c.fuelPrice + km * c.kmCost,co2:litres * CO2_PER_LITRE};
}
// Só conta como poupança o que a pessoa indicou que fazia antes.
export function saving(load: Pick<Load,'km' | 'before'>, v: Pick<Vehicle,'fuel'>, c: Costs) {
  const trips = Math.max(0,load.before - 1), one = tripCost(load.km,v,c);
  return {trips,km:trips * load.km,euros:trips * one.total,co2:trips * one.co2,litres:trips * one.litres};
}
export interface Rates { base: number; m3: number; km: number; floor: number; vat: number }
export function movePrice(m3: number, km: number, floors: number, r: Rates) {
  const lines = [{name:'Saída e equipa',value:r.base},{name:`Volume (${m3.toFixed(1).replace('.',',')} m³)`,value:m3 * r.m3},{name:`Distância (${km} km)`,value:km * r.km},{name:`Andares sem elevador (${floors})`,value:floors * r.floor}].filter(x => x.value > 0);
  const net = lines.reduce((sum,x) => sum + x.value,0);
  return {lines,net,vat:net * r.vat / 100,total:net * (1 + r.vat / 100)};
}
