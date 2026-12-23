// Camião com reboque: duas caixas, um só plano. O que o reboque pesa no engate conta nos eixos do camião.
import {axleLoad, measure, pack, sequence, volume, type PackInput} from './pack';
import type {Left, Load, Placed, Style, Unit, Vehicle} from './types';

export const hasTrailer = (v: Vehicle | undefined, load?: Pick<Load,'solo'>) => Boolean(v?.trailer) && !load?.solo;
export const trailerOf = (v: Vehicle): Vehicle => { const t = v.trailer!; return {id:v.id + '-r',name:'Reboque',plate:t.plate,body:'trailer',l:t.l,w:t.w,h:t.h,payload:t.payload,gap:v.gap,door:'rear',doorW:t.doorW,doorH:t.doorH,fuel:0,arches:null,front:t.front,rear:t.rear,temp:t.temp}; };
export const onDeck = <T extends {deck?: 1}>(placed: T[], deck: 0 | 1) => placed.filter(b => (b.deck ?? 0) === deck);
// A caixa que se está a ver, com a força do reboque já posta no engate quando é o camião.
export function deckOf(v: Vehicle, deck: 0 | 1, placed: Placed[], load?: Pick<Load,'solo'>): Vehicle {
  if (!hasTrailer(v,load)) return v;
  const t = trailerOf(v);
  if (deck) return t;
  return v.trailer!.centre ? {...v,pull:{x:v.trailer!.hitch,load:axleLoad(onDeck(placed,1),t).front.total}} : v;
}
// Ocupação das duas caixas somada, para listas, relatórios e folhas.
export function whole(placed: Placed[], v: Vehicle) {
  if (!v.trailer) return measure(placed,v);
  const a = measure(onDeck(placed,0),v), b = measure(onDeck(placed,1),trailerOf(v)), room = a.room + b.room, volume = a.volume + b.volume, weight = a.weight + b.weight, base = [v.l * v.w,v.trailer.l * v.trailer.w];
  return {...a,room,volume,weight,volumePct:volume / room * 100,weightPct:weight / (v.payload + v.trailer.payload) * 100,floorPct:(a.floorPct * base[0] + b.floorPct * base[1]) / (base[0] + base[1])};
}
// Primeiro enche-se o camião, com o reboque desengatado; depois o reboque.
export const allSteps = (placed: Placed[], v: Vehicle) => v.trailer ? [...sequence(onDeck(placed,0),v),...sequence(onDeck(placed,1),trailerOf(v))] : sequence(placed,v);
const tare = (v: Pick<Vehicle,'front' | 'rear'>) => v.front.tare + v.rear.tare;
// Peso do conjunto, carregado. null quando não se sabe a tara ou o limite.
export function trainOf(v: Vehicle, placed: Placed[]) { return v.train && v.trailer && tare(v) ? {total:tare(v) + tare(v.trailer) + placed.reduce((s,b) => s + b.weight,0),max:v.train} : null; }
const over = (a: ReturnType<typeof axleLoad>) => Math.max(0,a.front.pct - 100) + Math.max(0,a.rear.pct - 100);
export interface Both { placed: Placed[]; left: Left[]; tries: number; ms: number }
export function packBoth({vehicle:v,units,fixed = [],respect = true,budget = 2500,tries,style}: PackInput & {style?: Style}): Both {
  if (!v.trailer) return pack({vehicle:v,units,fixed,respect,budget,tries,style});
  const t = trailerOf(v), started = performance.now(), at = [onDeck(fixed,0),onDeck(fixed,1)], room = volume(v), all = room + volume(t);
  const total = units.reduce((s,u) => s + volume(u),0), mass = units.reduce((s,u) => s + u.weight,0), stops = [...new Set(units.map(u => u.stop))].sort((a,b) => a - b);
  // Quem vai primeiro para o camião: por entrega, por peso ou por tamanho. O que não couber passa para a outra caixa.
  const by = (list: Unit[], share: number) => { const out = new Set<string>(); let vol = 0, w = 0; for (const u of list) { if (vol + volume(u) > total * share || w + u.weight > mass * share * 1.1) continue; vol += volume(u); w += u.weight; out.add(u.key); } return out; };
  const share = room / all, heavy = [...units].sort((a,b) => b.weight - a.weight), early = [...units].sort((a,b) => a.stop - b.stop), lateFirst = [...units].sort((a,b) => b.stop - a.stop);
  const picks: Set<string>[] = [new Set(units.map(u => u.key)),new Set<string>(),by(early,share),by(lateFirst,share),by(heavy,v.payload / (v.payload + t.payload)),...(stops.length > 1 ? stops.slice(1).map(s => new Set(units.filter(u => u.stop < s).map(u => u.key))) : [] as Set<string>[])].slice(0,8);
  let best: Both | null = null, value = Infinity, count = 0;
  for (const lorry of picks) {
    if (best && performance.now() - started > budget) break;
    const slice = Math.max(120,budget / picks.length / 3), first = lorry.size >= units.length || lorry.size && lorry.size * 2 >= units.length ? 0 : 1, boxes = [v,t];
    const run = (deck: 0 | 1, list: Unit[], keep: Placed[]) => pack({vehicle:deck ? t : v,units:list,fixed:keep,respect,budget:slice,tries,style});
    const mine = [units.filter(u => lorry.has(u.key)),units.filter(u => !lorry.has(u.key))], other = (1 - first) as 0 | 1;
    const a = run(first as 0 | 1,mine[first],at[first]), again = new Set(a.left.map(x => x.key)), b = run(other,[...mine[other],...mine[first].filter(u => again.has(u.key))],at[other]);
    // O que sobrou da segunda caixa ainda tenta entrar na primeira.
    const rest = new Map(b.left.map(x => [x.key,x])), c = rest.size ? pack({vehicle:boxes[first],units:units.filter(u => rest.has(u.key) && !again.has(u.key)),fixed:a.placed,respect,budget:slice,tries,style}) : null;
    const sides: Placed[][] = []; sides[first] = c?.placed ?? a.placed; sides[other] = b.placed;
    const trailed = sides[1].map(x => ({...x,deck:1 as const})), placed = [...sides[0].map(({deck:_,...x}) => x as Placed),...trailed], done = new Set(placed.map(x => x.key));
    const left = units.filter(u => !done.has(u.key)).map(u => rest.get(u.key) ?? a.left.find(x => x.key === u.key) ?? {key:u.key,goodsId:u.goodsId,stopId:u.stopId,reason:'space' as const});
    const lost = units.filter(u => !done.has(u.key)).reduce((s,u) => s + volume(u),0), axles = over(axleLoad(sides[0],deckOf(v,0,placed))) + over(axleLoad(sides[1],t)), train = trainOf(v,placed);
    // Uma entrega repartida pelas duas caixas obriga a abrir duas portas.
    const torn = stops.filter(s => sides[0].some(x => x.stop === s) && sides[1].some(x => x.stop === s)).length, uneven = Math.abs(sides[0].reduce((s,x) => s + x.weight,0) / v.payload - sides[1].reduce((s,x) => s + x.weight,0) / t.payload);
    const now = lost / (total || 1) * 1e6 + axles * 200 + (train ? Math.max(0,train.total / train.max - 1) * 2e4 : 0) + torn * 90 + uneven * 120;
    count += a.tries + b.tries + (c?.tries ?? 0);
    if (now < value) { value = now; best = {placed,left,tries:0,ms:0}; }
  }
  return {...best!,tries:count,ms:Math.round(performance.now() - started)};
}
