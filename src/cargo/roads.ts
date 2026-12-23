// Distâncias por estrada vindas de um serviço de mapas. Sem ele, continua a estimativa em linha reta.
import type {Spot} from './route';
import type {Vehicle} from './types';

// km e min são tabelas de ponto para ponto; null = não há caminho para este veículo.
export interface Roads { points: string[]; km: (number | null)[][]; min: (number | null)[][]; limits: boolean }
export interface Outside { tall: number; wide: number; long: number; gross: number; axle: number; hazmat: boolean } // metros e toneladas
export const spotKey = (s: Spot) => `${s.lat.toFixed(5)},${s.lon.toFixed(5)}`;
const FLOOR: Record<Vehicle['body'],number> = {van:55,truck:100,semi:115,trailer:100}, CAB: Record<Vehicle['body'],number> = {van:200,truck:200,semi:300,trailer:0};
// Medidas por fora: as da ficha ou, sem elas, uma estimativa por cima das de dentro.
export function outside(v: Vehicle, hazmat = false): Outside {
  const gross = v.front.max + v.rear.max + (v.body === 'semi' ? 7500 : 0) || v.payload * 2, m = (n: number) => Math.round(n) / 100;
  return {tall:m(v.tall || Math.max(v.h + FLOOR[v.body] + 12,v.trailer ? v.trailer.h + 112 : 0)),wide:m(v.wide || Math.min(260,v.w + 20)),long:m(v.long || v.l + CAB[v.body] + (v.trailer ? v.trailer.l + 150 : 0)),gross:Math.round((v.trailer ? v.train || gross + v.trailer.front.max + v.trailer.rear.max : gross) / 10) / 100,axle:Math.round(Math.max(v.front.max,v.rear.max / (v.body === 'semi' ? 3 : 1)) / 10) / 100 || 0,hazmat};
}
export interface Leg { km: number; min: number | null } // min null = estima-se pelos quilómetros
export function legOf(roads: Roads | undefined, a: Spot, b: Spot): Leg | null | undefined {
  if (!roads) return undefined;
  const i = roads.points.indexOf(spotKey(a)), j = roads.points.indexOf(spotKey(b));
  if (i < 0 || j < 0) return undefined;
  if (i === j) return {km:0,min:0};
  const km = roads.km[i]?.[j], min = roads.min[i]?.[j];
  return km === null || km === undefined || min === null || min === undefined ? null : {km,min};
}
