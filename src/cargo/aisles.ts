// Planta do armazém: onde fica cada lugar, o caminho mais curto para recolher uma carga e onde arrumar o que chega.
import {apart} from './pack';
import type {Goods, Layout, Move} from './types';

export const LAYOUT: Layout = {aisles:[{code:'A',bays:10},{code:'B',bays:10},{code:'C',bays:10}],bay:1.2,gap:4,back:true,dock:1};
export interface Place2 { aisle: number; bay: number; side: -1 | 1; x: number; y: number }
// «A-12» ou «A12-3»: corredor A, posição 12. As ímpares ficam à esquerda e as pares à direita; o último número é a altura.
export function readPlace(spot: string | undefined, m: Layout): Place2 | null {
  const f = /^\s*([a-zç]+)[\s.\-/]*(\d+)(?:[\s.\-/]+\w+)?\s*$/i.exec(spot ?? ''); if (!f) return null;
  const aisle = m.aisles.findIndex(a => a.code.toLowerCase() === f[1].toLowerCase()), n = Number(f[2]), bay = Math.ceil(n / 2);
  return aisle < 0 || n < 1 || bay > m.aisles[aisle].bays ? null : {aisle,bay,side:n % 2 ? -1 : 1,x:aisle * m.gap,y:(bay - .5) * m.bay};
}
export const depth = (m: Layout) => Math.max(1,...m.aisles.map(a => a.bays)) * m.bay;
type Point = {x: number; y: number; aisle: number};
const FRONT = 2; // metros entre o cais e a primeira prateleira
const dockAt = (m: Layout): Point => ({x:m.dock * m.gap,y:-FRONT,aisle:-1});
// Entre corredores só se passa pela frente ou, havendo passagem, pelo fundo.
export const walk = (m: Layout, a: Point, b: Point) => a.aisle === b.aisle && a.aisle >= 0 ? Math.abs(a.y - b.y) : Math.abs(a.x - b.x) + (a.aisle < 0 || b.aisle < 0 ? Math.abs(a.y) + Math.abs(b.y) : Math.min(a.y + b.y,m.back ? 2 * depth(m) - a.y - b.y : Infinity));
export interface Tour { order: number[]; metres: number; line: [number,number][]; lost: number[] } // índices dos lugares pedidos; lost = sem lugar na planta
// Sai do cais, passa por todos e volta. Até 11 lugares dá o caminho certo; acima disso, um muito bom.
export function tour(spots: (string | undefined)[], m: Layout): Tour {
  const at = spots.map(s => readPlace(s,m)), lost = at.flatMap((p,i) => p ? [] : [i]), groups = new Map<string,number[]>();
  at.forEach((p,i) => { if (p) { const k = p.aisle + ':' + p.bay; groups.set(k,[...groups.get(k) ?? [],i]); } });
  const keys = [...groups.values()], pts = keys.map(g => at[g[0]]!), n = pts.length, dock = dockAt(m), d = (a: number, b: number) => walk(m,a < 0 ? dock : pts[a],b < 0 ? dock : pts[b]);
  if (!n) return {order:[],metres:0,line:[],lost};
  let best: number[] = [];
  if (n <= 11) {
    const full = 1 << n, cost = Array.from({length:full},() => new Float64Array(n).fill(Infinity)), from = Array.from({length:full},() => new Int8Array(n).fill(-1));
    for (let i = 0; i < n; i++) cost[1 << i][i] = d(-1,i);
    for (let s = 1; s < full; s++) for (let i = 0; i < n; i++) if (cost[s][i] < Infinity) for (let j = 0; j < n; j++) if (!(s & 1 << j)) { const c = cost[s][i] + d(i,j), t = s | 1 << j; if (c < cost[t][j] - 1e-9) { cost[t][j] = c; from[t][j] = i; } }
    let s = full - 1, i = 0; for (let j = 1; j < n; j++) if (cost[s][j] + d(j,-1) < cost[s][i] + d(i,-1) - 1e-9) i = j;
    while (i >= 0) { best.unshift(i); const p = from[s][i]; s ^= 1 << i; i = p; }
  } else {
    const len = (o: number[]) => o.reduce((t,x,i) => t + d(i ? o[i - 1] : -1,x),0) + d(o.at(-1)!,-1), rest = new Set(pts.keys()); let now = -1;
    while (rest.size) { const next = [...rest].sort((a,b) => d(now,a) - d(now,b))[0]; best.push(next); rest.delete(next); now = next; }
    for (let moved = true, c = len(best); moved;) { moved = false; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (const o of [[...best.slice(0,i),...best.slice(i,j + 1).reverse(),...best.slice(j + 1)],[...best.slice(0,i),...best.slice(i + 1,j + 1),best[i],...best.slice(j + 1)],[...best.slice(0,i),best[j],...best.slice(i,j),...best.slice(j + 1)]]) { const l = len(o); if (l < c - 1e-6) { best = o; c = l; moved = true; } } }
  }
  const line: [number,number][] = [[dock.x,dock.y]]; let metres = 0, a: Point = dock;
  for (const b of [...best.map(i => pts[i] as Point),dock]) { metres += walk(m,a,b); if (a.aisle !== b.aisle) { const back = a.aisle >= 0 && b.aisle >= 0 && m.back && 2 * depth(m) - a.y - b.y < a.y + b.y, y = back ? depth(m) + .8 : -.8; line.push([a.x,y],[b.x,y]); } line.push([b.x,b.y]); a = b; }
  return {order:best.flatMap(i => keys[i].sort((x,y) => (spots[x] ?? '').localeCompare(spots[y] ?? '','pt',{numeric:true}))),metres,line,lost};
}
export const far = (spot: string | undefined, m: Layout) => { const p = readPlace(spot,m); return p ? walk(m,dockAt(m),p) : null; };
const taken = (goods: Goods[], m: Layout) => new Map(goods.flatMap(g => { const p = readPlace(g.spot,m); return p ? [[`${p.aisle}:${p.bay}:${p.side}`,g] as const] : []; }));
// Onde arrumar: o lugar que já tem ou os livres mais perto do cais, longe do que não pode ficar ao lado.
export function whereTo(g: Goods, goods: Goods[], m: Layout, busy: string[] = []): string[] {
  if (g.spot) return [g.spot];
  const used = taken(goods,m), bad = (p: {aisle: number; bay: number}) => [...used.entries()].some(([k,o]) => { const [a,b] = k.split(':').map(Number); return a === p.aisle && Math.abs(b - p.bay) <= 2 && apart(g.family,o.family); }), out: {spot: string; d: number}[] = [];
  m.aisles.forEach((a,aisle) => { for (let n = 1; n <= a.bays * 2; n++) { const spot = `${a.code}-${String(n).padStart(2,'0')}`, p = readPlace(spot,m)!; if (!used.has(`${aisle}:${p.bay}:${p.side}`) && !busy.includes(spot) && !bad(p)) out.push({spot,d:far(spot,m)!}); } });
  return out.sort((a,b) => a.d - b.d).slice(0,3).map(x => x.spot);
}
export interface Hint { goods: Goods; other: Goods | null; to: string; metres: number } // metros poupados por mês
// O que sai muito e está longe troca com o que sai pouco e está à porta. Conta quantas cargas o levaram, não quantas unidades.
export function moveHints(goods: Goods[], moves: Move[], m: Layout, since: string): Hint[] {
  const days = Math.max(14,(Date.now() - Date.parse(since)) / 864e5), trips = new Map<string,Set<string>>();
  for (const x of moves) if (x.why === 'saida' && x.at >= since) trips.set(x.goodsId,(trips.get(x.goodsId) ?? new Set()).add(x.loadId ?? x.id));
  const n = (g: Goods) => trips.get(g.id)?.size ?? 0, list = goods.filter(g => readPlace(g.spot,m)), used = new Set<string>(), out: Hint[] = [];
  for (const g of [...list].sort((a,b) => n(b) * far(b.spot,m)! - n(a) * far(a.spot,m)!)) {
    if (n(g) < 3 || used.has(g.id) || out.length >= 3) continue;
    const here = far(g.spot,m)!, free = whereTo({...g,spot:''},goods,m).map(to => ({goods:g,other:null,to,metres:2 * n(g) * (here - far(to,m)!)}));
    const swap = list.filter(o => o !== g && !used.has(o.id) && !apart(o.family,g.family)).map(o => ({goods:g,other:o,to:o.spot!,metres:2 * (n(g) - n(o)) * (here - far(o.spot,m)!)}));
    const best = [...free,...swap].sort((a,b) => b.metres - a.metres)[0];
    if (best && best.metres / days * 30 >= 60) { used.add(g.id); if (best.other) used.add(best.other.id); out.push({...best,metres:best.metres / days * 30}); }
  }
  return out;
}
