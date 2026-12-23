// O que várias páginas precisam de saber sobre uma carga.
import {useEffect, useMemo, useRef, useState} from 'react';
import {ask} from '../cargo/client';
import {allSteps, onDeck, whole} from '../cargo/decks';
import type {Box} from '../cargo/pack';
import {fitted, MAX_UNITS, signature} from '../cargo/plan';
import type {Goods, Load, LoadState, Placed, Vehicle} from '../cargo/types';
import {getData, patchLoad, save, useData} from '../data/store';
import {IsoView} from '../view/IsoView';

export const STATES: Record<LoadState,{title: string; tone: string}> = {prep:{title:'Em preparação',tone:'amber'},ready:{title:'Pronta a carregar',tone:'blue'},out:{title:'A caminho',tone:'red'},done:{title:'Entregue',tone:'green'}};
export const STOP_COLORS = ['#338ced','#e76624','#00a888','#d28e05','#e24d8b','#0aac23','#9887ef','#eb6263'];
export const stopColor = (i: number) => STOP_COLORS[i] ?? '#8a939c';
export type ColorBy = 'artigo' | 'entrega' | 'peso';
const RAMP = ['#cce3fd','#9dc8f7','#6aabf1','#338ced','#1b64be','#0e3d7e'];
export function colorer(by: ColorBy, goods: Goods[], load: Load) {
  const map = new Map(goods.map(g => [g.id,g])), heavy = Math.max(1,...load.lines.map(l => map.get(l.goodsId)?.weight ?? 0));
  return (b: Box & {goodsId?: string; stopId?: string}) => by === 'entrega' ? stopColor(load.stops.findIndex(s => s.id === (b as Placed).stopId)) : by === 'peso' ? RAMP[Math.min(5,Math.floor(Math.sqrt(b.weight / heavy) * 5.99))] : map.get(b.goodsId ?? '')?.color ?? '#d9a066';
}
// Ordem dos passos: o que já está carregado fica primeiro, pela ordem em que entrou.
export function stepsOf(load: Load, v: Vehicle | undefined): Placed[] {
  if (!load.plan || !v) return [];
  const rank = new Map(load.loaded.map((k,i) => [k,i])), all = allSteps(load.plan.placed,v);
  return [...all.filter(b => rank.has(b.key)).sort((a,b) => rank.get(a.key)! - rank.get(b.key)!),...all.filter(b => !rank.has(b.key))];
}
export const unitCount = (load: Load) => load.lines.reduce((s,l) => s + l.qty,0);
export const isOpen = (load: Load) => load.state === 'prep' || load.state === 'ready';
// Mantém o plano em dia com o que está escrito na carga.
export function usePlan(load: Load | undefined, vehicle: Vehicle | undefined, goods: Goods[]) {
  const [busy,setBusy] = useState(false), [error,setError] = useState(''), turn = useRef(0);
  const sign = useMemo(() => load && vehicle ? signature(load,vehicle,new Map(goods.map(g => [g.id,g]))) : '',[load,vehicle,goods]);
  const stale = Boolean(load && vehicle && isOpen(load) && load.plan?.signature !== sign);
  const run = (again = false) => {
    if (!load || !vehicle) return;
    if (unitCount(load) > MAX_UNITS) { setBusy(false); setError(`Cada carga leva até ${MAX_UNITS} volumes. Divida esta em duas.`); return; }
    const id = ++turn.current, keep = load.loaded.length ? 'loaded' : load.plan?.manual && !again ? 'all' : 'none';
    setBusy(true); setError('');
    ask({type:'plan',load,vehicle,goods,keep}).then(plan => { if (id === turn.current) { patchLoad(load.id,{plan}); setBusy(false); } }).catch(e => { if (id === turn.current) { setError((e as Error).message); setBusy(false); } });
  };
  useEffect(() => { if (!stale) return; const t = setTimeout(run,180); return () => clearTimeout(t); },[sign,stale]); // eslint-disable-line
  useEffect(() => () => { turn.current++; },[]);
  return {busy:busy || stale && !error,error,again:() => run(true)};
}
// Calcula em silêncio as cargas que ainda não têm plano, para as listas terem números.
export function usePending() {
  const {loads,vehicles,goods} = useData(d => d), next = loads.find(l => isOpen(l) && !l.plan && l.lines.length && vehicles.some(v => v.id === l.vehicleId) && unitCount(l) <= MAX_UNITS);
  useEffect(() => {
    if (!next) return;
    let alive = true;
    ask({type:'plan',load:next,vehicle:vehicles.find(v => v.id === next.vehicleId)!,goods,keep:'none'}).then(plan => {
      const now = getData().loads.find(l => l.id === next.id);
      if (alive && now && !now.plan) save('loads',{...now,plan},true);
    }).catch(() => {});
    return () => { alive = false; };
  },[next?.id]); // eslint-disable-line
}
export function useFigures(load: Load, vehicle?: Vehicle) { return useMemo(() => load.plan && vehicle ? whole(load.plan.placed,fitted(vehicle,load)) : null,[load.plan,vehicle]); }
export function Thumb({load, vehicle}: {load: Load; vehicle?: Vehicle}) {
  const goods = useData(d => d.goods);
  return vehicle ? <IsoView vehicle={fitted(vehicle,load)} boxes={onDeck(load.plan?.placed ?? [],0)} colorOf={colorer(load.stops.length > 1 ? 'entrega' : 'artigo',goods,load)}/> : null;
}
export const DeckPick = ({deck, onValue}: {deck: 0 | 1; onValue: (d: 0 | 1) => void}) => <div className="stage-pick" role="group" aria-label="Que caixa ver"><button type="button" aria-pressed={!deck} onClick={() => onValue(0)}>Camião</button><button type="button" aria-pressed={Boolean(deck)} onClick={() => onValue(1)}>Reboque</button></div>;
