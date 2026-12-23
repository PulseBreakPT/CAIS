// Pede ao servidor os caminhos por estrada. Sem servidor ou sem serviço de mapas, devolve vazio e fica a estimativa.
import {useEffect, useState} from 'react';
import {outside, spotKey, type Roads} from '../cargo/roads';
import type {Spot} from '../cargo/route';
import type {Vehicle} from '../cargo/types';
import {api, isIn, useCloud} from './cloud';

export interface RoadState { on: boolean; limits: boolean }
let state: RoadState | null = null;
export async function roadState(): Promise<RoadState> { if (!isIn()) return {on:false,limits:false}; try { state ??= await api<RoadState>('/roads'); } catch { return {on:false,limits:false}; } return state; }
const kept = new Map<string,Roads>();
export async function roadsFor(spots: (Spot | null)[], vehicles: {v: Vehicle; hazmat: boolean}[]): Promise<Record<string,Roads> | undefined> {
  const list = [...new Map(spots.filter(s => s !== null).map(s => [spotKey(s),s])).values()];
  if (list.length < 2 || list.length > 120 || !(await roadState()).on) return undefined;
  const out: Record<string,Roads> = {};
  // Veículos com as mesmas medidas por fora partilham a resposta.
  for (const {v,hazmat} of vehicles) {
    const size = outside(v,hazmat), key = JSON.stringify([list.map(spotKey),size]);
    if (!kept.has(key)) { const r = await api<Omit<Roads,'points'>>('/roads',{points:list.map(s => [s.lat,s.lon]),vehicle:size}); if (kept.size > 40) kept.clear(); kept.set(key,{...r,points:list.map(spotKey)}); }
    out[v.id] = kept.get(key)!;
  }
  return out;
}
// Caminhos de um veículo entre estes pontos, para ecrãs que se atualizam sozinhos.
export function useRoads(spots: (Spot | null)[], v: Vehicle | undefined, hazmat = false) {
  const cloud = useCloud(), [roads,setRoads] = useState<Roads | undefined>(), key = spots.map(s => s ? spotKey(s) : '').join() + v?.id;
  useEffect(() => { let on = true; setRoads(undefined); if (cloud.mode === 'in' && v) roadsFor(spots,[{v,hazmat}]).then(r => { if (on) setRoads(r?.[v.id]); }).catch(() => { /* fica a estimativa */ }); return () => { on = false; }; },[key,cloud.mode]); // eslint-disable-line
  return roads;
}
