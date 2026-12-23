// Motor de arrumação: pontos extremos, repetido com várias ordens, a guardar o melhor resultado.
import {clash} from './adr';
import type {Axes, Cut, Family, Left, Placed, Reason, Style, Temp, Unit, Vehicle} from './types';

const EPS = 0.01;
export const SUPPORT = 0.75; // parte da base que tem de assentar em alguma coisa
const HEAVIER = 1.25;        // sem limite indicado, em cima só vai o que pesa no máximo um quarto a mais

export interface Box { key: string; name: string; x: number; y: number; z: number; l: number; w: number; h: number; weight: number; maxTop: number | null; stop?: number; fixed?: boolean; wall?: boolean; goodsId?: string;
  axes?: Axes; spin?: number; cut?: Cut | null; round?: 0 | 2; temp?: Temp; pick?: boolean }
interface Rest { box: Work; share: number }
interface Work extends Box { on?: Rest[]; top?: number; unit?: Unit }
type Axis = 'x' | 'y' | 'z';
const SIZE = {x:'l',y:'w',z:'h'} as const;

const span = (a: number, b: number, c: number, d: number) => Math.min(b,d) - Math.max(a,c);
const along = (a: Box, b: Box, k: Axis) => span(a[k],a[k] + a[SIZE[k]],b[k],b[k] + b[SIZE[k]]);
const boxHits = (a: Box, b: Box) => along(a,b,'x') > EPS && along(a,b,'y') > EPS && along(a,b,'z') > EPS;
// Uma peça em L ocupa dois blocos; o canto que falta fica livre para outra coisa. spin = quartos de volta.
export function solids(b: Box): Box[] {
  if (!b.cut) return [b];
  const along0 = !b.axes || b.axes[0] === 0, nl = along0 ? b.cut.l : b.cut.w, nw = along0 ? b.cut.w : b.cut.l, spin = b.spin ?? 0, farX = spin === 0 || spin === 3, farY = spin < 2, plain = {...b,cut:null};
  return [{...plain,y:farY ? b.y : b.y + nw,w:b.w - nw},{...plain,x:farX ? b.x : b.x + nl,l:b.l - nl,y:farY ? b.y + b.w - nw : b.y,w:nw}];
}
// Tubos e rolos deitados: dizem ao longo de que eixo estão.
export const lying = (b: Box): 'x' | 'y' | null => { if (b.round === undefined || !b.axes) return null; const k = b.axes.indexOf(b.round); return k === 0 ? 'x' : k === 1 ? 'y' : null; };
function tubes(a: Box, b: Box) {
  const axis = lying(a);
  if (!axis || lying(b) !== axis) return null;
  const k = axis === 'x' ? 'y' : 'x', size = SIZE[k], side = a[k] + a[size] / 2 - b[k] - b[size] / 2, up = a.z + a.h / 2 - b.z - b.h / 2;
  return {side,up,gap:Math.hypot(side,up) - (a.h + b.h) / 2,run:along(a,b,axis) / (axis === 'x' ? a.l : a.w)};
}
// Pousado no vale entre dois tubos.
const cradled = (top: Box, under: Box) => { const t = tubes(top,under); return t !== null && t.up > EPS && t.run > .3 && Math.abs(t.gap) < .3 && Math.abs(t.side) > .5 ? t : null; };
function hits(a: Box, b: Box) {
  if (!boxHits(a,b)) return false;
  const round = tubes(a,b);
  if (round) return round.gap < -.1;
  return !a.cut && !b.cut || solids(a).some(p => solids(b).some(q => boxHits(p,q)));
}
const flat = (a: Box, b: Box) => Math.max(0,along(a,b,'x')) * Math.max(0,along(a,b,'y'));
const contact = (a: Box, b: Box) => a.cut || b.cut ? solids(a).reduce((sum,p) => sum + solids(b).reduce((n,q) => n + flat(p,q),0),0) : flat(a,b);
const base = (b: Box) => b.cut ? b.l * b.w - b.cut.l * b.cut.w : b.l * b.w;
// Espaço que a peça ocupa mesmo: sem o canto do L e sem os cantos à volta de um cilindro.
export const volume = (b: {l: number; w: number; h: number; cut?: Cut | null; round?: 0 | 2}) => (b.l * b.w - (b.cut ? b.cut.l * b.cut.w : 0)) * b.h * (b.round === undefined ? 1 : Math.PI / 4);

export interface Span { from: number; to: number; temp: Temp }
export function zonesOf(v: Pick<Vehicle,'l' | 'temp' | 'zones'>): Span[] {
  const list = (v.zones ?? []).filter(z => z.to > 0).sort((a,b) => a.to - b.to);
  if (!list.length) return [{from:0,to:v.l,temp:v.temp ?? 'seco'}];
  return list.map((z,i) => ({from:i ? list[i - 1].to : 0,to:i === list.length - 1 ? v.l : z.to,temp:z.temp})).filter(z => z.from < v.l);
}
// O frio é exigido; o que é seco só vai para o fresco se o veículo não tiver zona seca.
const suits = (temp: Temp, zone: Span, all: Span[]) => zone.temp === temp || temp === 'seco' && zone.temp === 'fresco' && !all.some(z => z.temp === 'seco');
const WALL = 4;

// O que já lá está: cavas das rodas, uma de cada lado, e divisórias entre zonas.
export function obstacles(v: Pick<Vehicle,'l' | 'w' | 'h' | 'arches' | 'temp' | 'zones'>): Box[] {
  const a = v.arches, out: Box[] = [];
  if (a && a.w > 0 && a.h > 0 && a.l > 0) {
    const block = {x:a.x,l:a.l,w:a.w,h:a.h,z:0,fixed:true,maxTop:null,weight:0,name:'cava da roda'};
    out.push({...block,key:'arch-a',y:0},{...block,key:'arch-b',y:v.w - a.w});
  }
  zonesOf(v).slice(0,-1).forEach((z,i) => out.push({key:'wall-' + i,name:'divisória',fixed:true,wall:true,x:z.to - WALL / 2,y:0,z:0,l:WALL,w:v.w,h:v.h,weight:0,maxTop:0}));
  return out;
}
// Posições permitidas: rodar no chão e, se puder, deitar. Cada uma diz que medida original fica em cada eixo.
export interface Pose { axes: Axes; spin?: number }
export function orientations(u: Pick<Unit,'l' | 'w' | 'h' | 'turn' | 'tip' | 'cut'>): Pose[] {
  // Um L não é igual depois de meia volta: contam os quatro quartos de volta, sempre de pé.
  if (u.cut) return [0,2,...(u.turn ? [1,3] : [])].map(spin => ({axes:(spin % 2 ? [1,0,2] : [0,1,2]) as Axes,spin}));
  const size = [u.l,u.w,u.h], all: Axes[] = [[0,1,2]];
  if (u.turn) all.push([1,0,2]);
  if (u.tip) all.push([0,2,1],[2,0,1],[1,2,0],[2,1,0]);
  return all.filter((a,i) => all.findIndex(b => b.every((v,k) => size[v] === size[a[k]])) === i).map(axes => ({axes}));
}
export function throughDoor(v: Vehicle, l: number, w: number, h: number) {
  const width = v.doorW || (v.door === 'side' ? v.l : v.w);
  return h <= (v.doorH || v.h) + EPS && Math.min(l,w) <= width + EPS;
}

// Em que assenta. O peso reparte-se pela área de contacto, até ao chão.
type Room = Pick<Vehicle,'l' | 'w'>;
function rests(box: Box, placed: Work[], room: Room, need = SUPPORT): {ok: boolean; on: Rest[]} {
  if (box.z <= EPS) return {ok:true,on:[]};
  const axis = lying(box);
  if (axis) {
    const beds = placed.flatMap(p => { const c = p !== box && cradled(box,p); return c ? [{p,side:c.side}] : []; }), left = beds.filter(b => b.side > 0), right = beds.filter(b => b.side < 0);
    // Encostado à parede, a parede faz de segundo apoio e o tubo de baixo leva o peso.
    const k = axis === 'x' ? 'y' : 'x', size = SIZE[k], low = box[k] < 2.5, high = box[k] + box[size] > room[axis === 'x' ? 'w' : 'l'] - 2.5;
    if (left.length && !right.length && high || right.length && !left.length && low) { const only = [...left,...right]; return {ok:true,on:only.map(b => ({box:b.p,share:1 / only.length}))}; }
    if (left.length && right.length) return {ok:true,on:[...left.map(b => ({box:b.p,share:.5 / left.length})),...right.map(b => ({box:b.p,share:.5 / right.length}))]};
  }
  // Um tubo em cima de outro, sem vale, rola: não conta como apoio.
  const on = placed.filter(p => p !== box && Math.abs(p.z + p.h - box.z) <= EPS && !(axis && lying(p) === axis) && contact(box,p) > EPS).map(p => ({box:p,share:contact(box,p)}));
  const area = on.reduce((sum,s) => sum + s.share,0);
  on.forEach(s => { s.share /= area || 1; });
  return {ok:area >= base(box) * need - EPS,on};
}
function weakest(on: Rest[], weight: number): Work | null {
  for (const {box,share} of on) {
    const part = weight * share;
    if (box.maxTop !== null && (box.top || 0) + part > box.maxTop + EPS) return box;
    const under = box.on?.length ? weakest(box.on,part) : null;
    if (under) return under;
  }
  return null;
}
function press(on: Rest[], weight: number) {
  for (const {box,share} of on) { box.top = (box.top || 0) + weight * share; if (box.on?.length) press(box.on,weight * share); }
}
function put(box: Work, placed: Work[], on: Rest[]) { box.on = on; box.top = 0; press(on,box.weight); placed.push(box); }

// O que sai primeiro não pode ficar tapado, na direção da porta, por carga que só sai depois.
const ahead = (front: Box, inner: Box, side: boolean) => side
  ? front.y >= inner.y + inner.w - EPS && along(front,inner,'x') > EPS && along(front,inner,'z') > EPS
  : front.x >= inner.x + inner.l - EPS && along(front,inner,'y') > EPS && along(front,inner,'z') > EPS;
const inFront = (front: Box, inner: Box, side: boolean) => front.cut || inner.cut ? solids(front).some(f => solids(inner).some(i => ahead(f,i,side))) : ahead(front,inner,side);
const onTop = (top: Box, under: Box) => Math.abs(under.z + under.h - top.z) <= EPS && contact(top,under) > EPS || cradled(top,under) !== null;
// Uma recolha entra quando os outros ainda lá estão: não pode tapar ninguém nem estar tapada.
const traps = (a: Box, b: Box, side: boolean) => (Boolean(a.pick) !== Boolean(b.pick) || !a.pick && a.stop! > b.stop!) && (inFront(a,b,side) || onTop(a,b));

interface World { l: number; w: number; h: number; side: boolean; zones: Span[] }
const TEMPS: Record<Temp,string> = {seco:'seca',fresco:'fresca',congelado:'de congelados'};
function check(box: Box, placed: Work[], v: World, need = SUPPORT): {ok: true; on: Rest[]} | {ok: false; reason: string} {
  if (box.x < -EPS || box.y < -EPS || box.z < -EPS || box.x + box.l > v.l + EPS || box.y + box.w > v.w + EPS || box.z + box.h > v.h + EPS) return {ok:false,reason:'Sai do espaço de carga'};
  const other = placed.find(p => p !== box && hits(box,p));
  if (other) return {ok:false,reason:other.fixed ? `Bate na ${other.name}` : `Ocupa o lugar de «${other.name}»`};
  const middle = box.x + box.l / 2, zone = v.zones.length > 1 || v.zones[0].temp !== 'seco' || box.temp && box.temp !== 'seco' ? v.zones.find(z => middle < z.to) ?? v.zones.at(-1)! : null;
  if (zone && !suits(box.temp ?? 'seco',zone,v.zones)) return {ok:false,reason:`Tem de ir na zona ${TEMPS[box.temp ?? 'seco']}`};
  const base = rests(box,placed,v,need);
  if (!base.ok) return {ok:false,reason:'Fica sem apoio por baixo'};
  const weak = weakest(base.on,box.weight);
  if (weak) return {ok:false,reason:weak.maxTop ? `«${weak.name}» só aguenta ${weak.maxTop} kg em cima` : `«${weak.name}» não pode ter nada em cima`};
  return {ok:true,on:base.on};
}

type Point = {x: number; y: number; z: number};
function slide(point: Point, axis: Axis, placed: Box[]): Point {
  let floor = 0;
  const others = (['x','y','z'] as Axis[]).filter(a => a !== axis);
  for (const p of placed.some(b => b.cut) ? placed.flatMap(solids) : placed) {
    const end = p[axis] + p[SIZE[axis]];
    if (end <= point[axis] + EPS && end > floor && others.every(a => point[a] >= p[a] - EPS && point[a] < p[a] + p[SIZE[a]] - EPS)) floor = end;
  }
  return {...point,[axis]:floor};
}
function corners(b: Box, placed: Box[]): Point[] {
  if (b.cut) return solids(b).flatMap(p => corners(p,placed));
  const next = {x:b.x + b.l,y:b.y,z:b.z}, right = {x:b.x,y:b.y + b.w,z:b.z}, top = {x:b.x,y:b.y,z:b.z + b.h};
  return [next,slide(next,'y',placed),slide(next,'z',placed),right,slide(right,'x',placed),slide(right,'z',placed),top,slide(top,'x',placed),slide(top,'y',placed)];
}
const same = (a: Point, b: Point) => Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS && Math.abs(a.z - b.z) < EPS;

// d = profundidade a partir do fundo, s = para o lado, t = tamanho em profundidade.
type Score = (d: number, s: number, z: number, t: number) => number;
const SCORES: Score[] = [
  (d,s,z,t) => (d + t) * 1e4 + z * 10 + s,        // paredes fechadas, a partir do fundo
  (d,s,z,t) => d * 1e4 + z * 10 + s + t * .5,     // encosta ao fundo e sobe
  (d,s,z,t) => d * 1e4 + z * 10 + s - t * .5,     // o mesmo, com o lado maior para o fundo
  (d,s,z,t) => z * 1e4 + (d + t) * 10 + s         // enche primeiro o chão
];
type Order = (a: Unit, b: Unit) => number;
const ORDERS: Order[] = [
  (a,b) => b.l * b.w - a.l * a.w || volume(b) - volume(a),
  (a,b) => b.weight - a.weight || volume(b) - volume(a),
  (a,b) => volume(b) - volume(a) || b.weight - a.weight,
  (a,b) => b.h - a.h || b.l * b.w - a.l * a.w
];
// Quem não aguenta peso fica para o fim, para ir por cima.
const late = (u: Unit) => u.maxTop === 0 ? 2 : u.maxTop !== null && u.maxTop < u.weight ? 1 : 0;

// Famílias que não podem ir no mesmo veículo.
export const APART: [Family, Family][] = [['alimentos','quimicos']];
export const apart = (a?: Family, b?: Family) => APART.some(([f,g]) => a === f && b === g || a === g && b === f);
const quarrel = (a: Unit, b: Unit): 'mix' | 'adr' | null => apart(a.family,b.family) ? 'mix' : clash(a,b) ? 'adr' : null;
// Fica quem já está carregado; depois, quem ocupa mais. O resto só entra se se der com todos os que ficaram.
function separate(units: Unit[], fixed: Placed[]) {
  const out = new Map<Unit,Reason>(), groups = new Map<string,Unit[]>(), name = (u: Unit) => u.family + '|' + (u.adr ? [u.adr.un,u.adr.label,u.adr.sub.join(),u.adr.lq ? 1 : 0].join('/') : '');
  if (![...units,...fixed].some(u => u.adr || u.family === 'quimicos')) return out;
  for (const u of units) { const list = groups.get(name(u)); if (list) list.push(u); else groups.set(name(u),[u]); }
  const size = (list: Unit[]) => list.reduce((sum,u) => sum + volume(u),0), kept: Unit[] = [...new Map(fixed.map(u => [name(u),u as Unit])).values()];
  for (const list of [...groups.values()].sort((a,b) => size(b) - size(a))) {
    const why = kept.map(k => quarrel(k,list[0])).find(Boolean);
    if (why) list.forEach(u => out.set(u,why)); else kept.push(list[0]);
  }
  return out;
}
// Centro de um tubo de raio r pousado nos tubos a e b: corte de duas circunferências, o ponto de cima.
function valley(a: Work, b: Work, r: number) {
  const k = lying(a) === 'x' ? 'y' : 'x', size = SIZE[k], as = a[k] + a[size] / 2, az = a.z + a.h / 2, bs = b[k] + b[size] / 2, bz = b.z + b.h / 2;
  const ra = a.h / 2 + r, rb = b.h / 2 + r, ds = bs - as, dz = bz - az, d = Math.hypot(ds,dz);
  if (d < EPS || d > ra + rb - EPS) return null;
  const m = (ra * ra - rb * rb + d * d) / (2 * d), high = Math.sqrt(Math.max(0,ra * ra - m * m)), one = {s:as + ds * m / d - dz * high / d,z:az + dz * m / d + ds * high / d}, two = {s:as + ds * m / d + dz * high / d,z:az + dz * m / d - ds * high / d};
  return one.z > two.z ? one : two;
}
interface Lost { unit: Unit; reason: Reason }
function attempt(v: Vehicle, units: Unit[], fixed: Work[], respect: boolean, order: Order, scoreOf: (stop: number) => Score) {
  const gap = v.gap, side = v.door === 'side', world: World = {l:v.l,w:v.w,h:v.h - gap,side,zones:zonesOf(v)};
  const placed: Work[] = [], left: Lost[] = [];
  for (const b of [...obstacles(v),...fixed].map(b => ({...b}) as Work).sort((a,b) => a.z - b.z)) put(b,placed,rests(b,placed,v).on);
  let points: Point[] = [{x:0,y:0,z:0}], weight = fixed.reduce((sum,b) => sum + b.weight,0), stamp = 0;
  const pairs: [Work,Work][] = [];
  const pair = (b: Work) => { if (lying(b)) for (const p of placed) { const t = p !== b && tubes(b,p); if (t && t.run > .3 && Math.abs(t.side) < (b.h + p.h) * 1.5) pairs.push([b,p]); } };
  for (const p of placed) { points.push(...corners(p,placed)); pair(p); }
  points = points.filter((p,i) => points.findIndex(q => same(p,q)) === i);
  const failed = new Map<string,number>();
  const queue = [...units].sort((a,b) => (respect ? b.stop - a.stop : 0) || late(a) - late(b) || order(a,b) || (a.goodsId < b.goodsId ? -1 : a.goodsId > b.goodsId ? 1 : 0));
  for (const unit of queue) {
    const size = [unit.l,unit.w,unit.h], kind = unit.goodsId + '|' + unit.stop;
    const inside = orientations(unit).map(({axes,spin}) => ({axes,spin,l:size[axes[0]] + gap,w:size[axes[1]] + gap,h:size[axes[2]]})).filter(t => t.l <= world.l + EPS && t.w <= world.w + EPS && t.h <= world.h + EPS);
    if (!inside.length) { left.push({unit,reason:'size'}); continue; }
    const usable = inside.filter(t => throughDoor(v,t.l - gap,t.w - gap,t.h));
    if (!usable.length) { left.push({unit,reason:'door'}); continue; }
    if (unit.temp && !world.zones.some(z => suits(unit.temp!,z,world.zones))) { left.push({unit,reason:'temp'}); continue; }
    if (weight + unit.weight > v.payload + EPS) { left.push({unit,reason:'weight'}); continue; }
    if (failed.get(kind) === stamp) { left.push({unit,reason:'space'}); continue; }
    const score = scoreOf(unit.stop), options: {p: Point; t: typeof usable[number]; value: number}[] = [];
    const tryAt = (p: Point, t: typeof usable[number]) => { if (p.x < -EPS || p.y < -EPS || p.x + t.l > world.l + EPS || p.y + t.w > world.w + EPS || p.z + t.h > world.h + EPS) return; options.push({p,t,value:side ? score(p.y,p.x,p.z,t.w) : score(p.x,p.y,p.z,t.l)}); };
    // Um L pode abraçar o que já lá está: experimenta com o canto vazio em cima de cada ponto.
    if (unit.cut) for (const p of points) for (const t of usable) {
      const nl = t.axes[0] === 0 ? unit.cut.l : unit.cut.w, nw = t.axes[0] === 0 ? unit.cut.w : unit.cut.l, near = {x:Math.max(0,p.x - nl),y:Math.max(0,p.y - nw)};
      if (t.spin === 1 || t.spin === 2) tryAt({...p,x:near.x},t);
      if (t.spin === 2 || t.spin === 3) tryAt({...p,y:near.y},t);
      if (t.spin === 2) tryAt({...p,...near},t);
    }
    for (const p of points) for (const t of usable) {
      if (p.x + t.l > world.l + EPS || p.y + t.w > world.w + EPS || p.z + t.h > world.h + EPS) continue;
      options.push({p,t,value:side ? score(p.y,p.x,p.z,t.w) : score(p.x,p.y,p.z,t.l)});
    }
    // Tubos deitados encaixam no vale entre os dois de baixo.
    if (unit.round !== undefined) for (const t of usable) {
      const axis = lying({...unit,...t,x:0,y:0,z:0}), across = axis === 'x' ? 'y' : 'x';
      if (!axis) continue;
      const wide = world[axis === 'x' ? 'w' : 'l'], rest = (start: number, at: {s: number; z: number}) => tryAt({[axis]:start,[across]:at.s - (t.h + gap) / 2,z:at.z - t.h / 2} as unknown as Point,t);
      for (const [a,b] of pairs) { const at = lying(a) === axis && valley(a,b,t.h / 2); if (at) rest(Math.max(a[axis],b[axis]),at); }
      // E no vale entre um tubo e a parede.
      const half = (t.h + gap) / 2, size = SIZE[across];
      for (const a of placed) if (lying(a) === axis) for (const at of [half,wide - half]) { const off = Math.abs(at - a[across] - a[size] / 2), reach = (a.h + t.h) / 2; if (off > 1 && off < reach) rest(a[axis],{s:at,z:a.z + a.h / 2 + Math.sqrt(reach * reach - off * off)}); }
    }
    options.sort((a,b) => a.value - b.value);
    let done = false;
    for (const {p,t} of options) {
      const box: Work = {key:unit.key,name:unit.name,goodsId:unit.goodsId,stop:unit.stop,weight:unit.weight,maxTop:unit.maxTop,unit,axes:t.axes,spin:t.spin,cut:unit.cut,round:unit.round,temp:unit.temp,pick:unit.pick,x:p.x,y:p.y,z:p.z,l:t.l,w:t.w,h:t.h};
      const result = check(box,placed,world,SUPPORT + .05); // a folga também não apoia
      if (!result.ok || result.on.some(s => !s.box.fixed && s.box.maxTop === null && unit.weight * s.share > s.box.weight * HEAVIER)) continue;
      if (respect && placed.some(q => !q.fixed && (traps(q,box,side) || traps(box,q,side)))) continue;
      put(box,placed,result.on); weight += unit.weight; stamp++; done = true; pair(box);
      const parts = solids(box);
      points = points.filter(q => !parts.some(b => q.x >= b.x - EPS && q.x < b.x + b.l - EPS && q.y >= b.y - EPS && q.y < b.y + b.w - EPS && q.z >= b.z - EPS && q.z < b.z + b.h - EPS));
      for (const q of corners(box,placed)) if (q.x < world.l - EPS && q.y < world.w - EPS && q.z < world.h - EPS && !points.some(o => same(o,q))) points.push(q);
      break;
    }
    if (!done) { failed.set(kind,stamp); left.push({unit,reason:'space'}); }
  }
  return {placed:placed.filter(p => !p.fixed && p.unit),left};
}
const tilt = (list: Box[], width: number) => list.reduce((sum,b) => sum + b.weight * (b.y + b.w / 2 - width / 2),0);
// Espelha troços inteiros da carga quando isso equilibra os dois lados.
function level(placed: Work[], v: Vehicle, respect: boolean) {
  if (v.door === 'side') return;
  const cuts = [...new Set(placed.map(b => b.x))].sort((a,b) => a - b).filter(x => placed.every(b => b.x >= x - EPS || b.x + b.l <= x + EPS));
  for (let i = cuts.length - 1; i >= 0; i--) {
    const slab = placed.filter(b => b.x >= cuts[i] - EPS && (i === cuts.length - 1 || b.x < cuts[i + 1] - EPS)), total = tilt(placed,v.w), part = tilt(slab,v.w);
    if (slab.some(b => b.cut)) continue; // o espelho de um L não é uma volta do mesmo L
    if (Math.abs(total - 2 * part) >= Math.abs(total) - EPS) continue;
    const flip = () => slab.forEach(b => { b.y = v.w - b.y - b.w; });
    flip();
    if (respect && blocked(placed,v).length) flip();
  }
}
const grow = (b: Box, gap: number): Work => ({...b,x:b.x - gap / 2,y:b.y - gap / 2,l:b.l + gap,w:b.w + gap});
const round = (n: number) => Math.round(n * 100) / 100;
// Sorteio repetível: a mesma carga dá sempre a mesma arrumação.
function dice(seed: number) { return () => { seed = seed * 1664525 + 1013904223 >>> 0; return seed / 2 ** 32; }; }

export interface PackInput { vehicle: Vehicle; units: Unit[]; fixed?: Placed[]; respect?: boolean; budget?: number; tries?: number; style?: Style }
export interface PackResult { placed: Placed[]; left: Left[]; tries: number; ms: number }
// Peso de cada qualidade: comprimento gasto, altura do peso, desvio para os lados, altura a que se trabalha e entregas espalhadas.
const TASTE: Record<Style,{end: number; high: number; tilt: number; reach: number; spread: number}> = {
  normal:{end:1e3,high:600,tilt:400,reach:0,spread:0}, cheio:{end:6e3,high:200,tilt:150,reach:0,spread:0}, facil:{end:300,high:200,tilt:300,reach:2500,spread:2500}, estavel:{end:200,high:4e3,tilt:3e3,reach:600,spread:0}
};
export const HANDY = 150; // acima desta altura já se trabalha com os braços no ar
// Comprimento que cada entrega ocupa a mais do que precisava.
export function spreadOf(all: Box[], length: number) { const by = new Map<number,[number,number,number]>(); for (const b of all) { const r = by.get(b.stop ?? 0) ?? [Infinity,0,0]; by.set(b.stop ?? 0,[Math.min(r[0],b.x),Math.max(r[1],b.x + b.l),r[2]]); } return [...by.values()].reduce((s,[a,b]) => s + b - a,0) / length; }
export const reachOf = (all: Box[]) => all.length ? all.filter(b => b.z + b.h > HANDY && b.z > 1).length / all.length : 0;
export function pack({vehicle:v, units:asked, fixed = [], respect = true, budget = 2500, tries, style = 'normal'}: PackInput): PackResult {
  const apart = separate(asked,fixed), units = asked.filter(u => !apart.has(u));
  const taste = TASTE[style], start = performance.now(), total = units.reduce((sum,u) => sum + volume(u),0) || 1, stuck = fixed.map(b => grow(b,v.gap));
  const plans: [Order, Score][] = SCORES.flatMap(score => ORDERS.map(order => [order,score] as [Order,Score]));
  const known = plans.length, limit = tries ?? Math.min(400,Math.max(known,Math.round(20000 / Math.max(1,units.length)))), squeak = new Map<string,number>();
  const random = dice(units.length + 7);
  let best: ReturnType<typeof attempt> | null = null, bestValue = Infinity, count = 0;
  while (count < limit) {
    let order: Order, scoreOf: (stop: number) => Score;
    if (count < known) { const [o,s] = plans[count]; order = o; scoreOf = () => s; }
    else {
      // Depois das ordens conhecidas, baralha-as, muda a estratégia de cada entrega e dá prioridade a quem costuma ficar de fora.
      const rank = new Map<string,number>(), chosen = new Map<number,Score>();
      units.forEach(u => { const id = u.goodsId + '|' + u.stop; if (!rank.has(id)) rank.set(id,volume(u) * u.weight ** .3 * (.5 + random()) * (1 + (squeak.get(id) ?? 0) * random())); });
      order = (a,b) => rank.get(b.goodsId + '|' + b.stop)! - rank.get(a.goodsId + '|' + a.stop)!;
      scoreOf = stop => { if (!chosen.has(stop)) chosen.set(stop,SCORES[Math.floor(random() * SCORES.length)]); return chosen.get(stop)!; };
    }
    const result = attempt(v,units,stuck,respect,order,scoreOf), all = [...stuck,...result.placed];
    count++;
    new Set(result.left.map(x => x.unit.goodsId + '|' + x.unit.stop)).forEach(id => squeak.set(id,Math.min(6,(squeak.get(id) ?? 0) + .5)));
    const weight = all.reduce((sum,b) => sum + b.weight,0) || 1, lost = result.left.reduce((sum,x) => sum + volume(x.unit),0);
    const end = all.reduce((max,b) => Math.max(max,b.x + b.l),0), high = all.reduce((sum,b) => sum + b.weight * b.z,0) / weight, axles = axleLoad(all,v);
    const over = Math.max(0,axles.front.pct - 100) + Math.max(0,axles.rear.pct - 100);
    // Primeiro, que caiba tudo; depois, eixos dentro do limite; por fim, carga curta, pesados em baixo e lados iguais.
    const value = lost / total * 1e6 + over * 200 + end / v.l * taste.end + high / v.h * taste.high + Math.abs(tilt(all,v.w)) / weight / v.w * taste.tilt + (taste.reach && reachOf(all) * taste.reach) + (taste.spread && spreadOf(all,v.l) * taste.spread);
    if (value < bestValue) { best = result; bestValue = value; }
    // Se já cabe tudo, bastam mais algumas voltas para afinar o equilíbrio.
    if (performance.now() - start > budget || !best!.left.length && count >= known + 24) break;
  }
  if (!fixed.length) level(best!.placed,v,respect);
  const placed = best!.placed.map(b => ({...b.unit!,axes:b.axes!,...(b.spin === undefined ? {} : {spin:b.spin}),x:round(b.x + v.gap / 2),y:round(b.y + v.gap / 2),z:round(b.z),l:round(b.l - v.gap),w:round(b.w - v.gap),h:b.h}));
  return {placed:[...fixed,...placed],left:[...best!.left,...[...apart].map(([unit,reason]) => ({unit,reason}))].map(({unit:u,reason}) => ({key:u.key,goodsId:u.goodsId,stopId:u.stopId,reason})),tries:count,ms:Math.round(performance.now() - start)};
}

// Pares em que carga de uma entrega posterior tapa a de uma anterior.
export function blocked<T extends Box>(placed: T[], v: Pick<Vehicle,'door'>) {
  const out: {inner: T; front: T}[] = [];
  for (const inner of placed) { const front = placed.find(p => traps(p,inner,v.door === 'side')); if (front) out.push({inner,front}); }
  return out;
}
// Ordem física: o que apoia vai antes do que assenta, e o fundo antes da porta.
export function sequence<T extends Box>(placed: T[], v: Pick<Vehicle,'door'>): T[] {
  const side = v.door === 'side', depth: Axis = side ? 'y' : 'x', across: Axis = side ? 'x' : 'y';
  const waiting = placed.map(box => ({box,needs:new Set(placed.filter(a => a !== box && (onTop(box,a) || inFront(box,a,side))))})), out: T[] = [];
  while (waiting.length) {
    const free = waiting.filter(w => !w.needs.size), last = out.at(-1);
    const next = (free.length ? free : waiting).sort((a,b) => Math.round((a.box[depth] - b.box[depth]) / 30) || a.box.z - b.box.z ||
      Number(b.box.goodsId === last?.goodsId) - Number(a.box.goodsId === last?.goodsId) || a.box[across] - b.box[across] || a.box[depth] - b.box[depth])[0];
    waiting.splice(waiting.indexOf(next),1); out.push(next.box);
    waiting.forEach(w => w.needs.delete(next.box));
  }
  return out;
}
export const carries = <T extends Box>(box: Box, placed: T[]) => placed.filter(p => p.key !== box.key && onTop(p,box));
export function inspect(box: Box, others: Box[], v: Vehicle): {ok: boolean; reason: string} {
  const stack: Work[] = [];
  for (const p of [...obstacles(v),...others.filter(o => o.key !== box.key)].map(o => ({...o}) as Work).sort((a,b) => a.z - b.z)) put(p,stack,rests(p,stack,v).on);
  const result = check({...box},stack,{l:v.l,w:v.w,h:v.h,side:v.door === 'side',zones:zonesOf(v)});
  return result.ok ? {ok:true,reason:''} : result;
}
// Pousa uma peça num sítio à escolha: encosta ao vizinho com a folga e assenta no que estiver por baixo.
export function drop<T extends Box>(box: T, x: number, y: number, placed: Box[], v: Vehicle, snap = 7) {
  const others = [...obstacles(v),...placed.filter(p => p.key !== box.key)];
  const moved: T = {...box,x:Math.max(0,Math.min(v.l - box.l,x)),y:Math.max(0,Math.min(v.w - box.w,y))};
  const pull = (axis: 'x' | 'y', limit: number) => {
    const size = box[SIZE[axis]], edges = [v.gap / 2,limit - size - v.gap / 2,...others.flatMap(p => [p[axis],p[axis] + p[SIZE[axis]] - size,p[axis] + p[SIZE[axis]] + v.gap,p[axis] - size - v.gap])].filter(e => e >= -EPS && e <= limit - size + EPS);
    const near = edges.sort((a,b) => Math.abs(a - moved[axis]) - Math.abs(b - moved[axis]))[0];
    if (near !== undefined && Math.abs(near - moved[axis]) <= snap) moved[axis] = near;
  };
  pull('x',v.l); pull('y',v.w);
  moved.x = round(moved.x); moved.y = round(moved.y);
  const axis = lying(moved), across = axis === 'x' ? 'y' : 'x', bed = axis && others.flatMap((a,i) => others.slice(i + 1).flatMap(b => lying(a) === axis && lying(b) === axis ? valley(a,b,box.h / 2) ?? [] : [])).filter(p => Math.abs(p.s - moved[across] - box.h / 2) <= snap && !others.some(o => hits({...moved,[across]:p.s - box.h / 2,z:p.z - box.h / 2},o))).sort((a,b) => b.z - a.z)[0];
  if (bed) { const next = {...moved,[across]:round(bed.s - box.h / 2),z:round(bed.z - box.h / 2)}, seen = inspect(next,others.filter(o => !o.fixed),v); if (seen.ok) return {box:next,...seen}; }
  moved.z = others.reduce((z,p) => contact(moved,p) > EPS ? Math.max(z,p.z + p.h) : z,0);
  return {box:moved,...inspect(moved,others.filter(o => !o.fixed),v)};
}

// Peso em cada eixo: a carga reparte-se como numa viga apoiada nos dois eixos, mais a tara de cada um.
export function axleLoad(placed: Box[], v: Vehicle) {
  const pull = v.pull?.load ?? 0, weight = placed.reduce((sum,b) => sum + b.weight,0) + pull, cx = weight ? (placed.reduce((sum,b) => sum + b.weight * (b.x + b.l / 2),0) + pull * (v.pull?.x ?? 0)) / weight : 0;
  const rear = weight ? weight * (cx - v.front.x) / (v.rear.x - v.front.x || 1) : 0;
  const side = (load: number, axle: Vehicle['front']) => ({load,total:load + axle.tare,max:axle.max,pct:axle.max ? (load + axle.tare) / axle.max * 100 : 0});
  return {front:side(weight - rear,v.front),rear:side(rear,v.rear)};
}
export function measure(placed: Box[], v: Vehicle) {
  const weight = placed.reduce((sum,b) => sum + b.weight,0), used = placed.reduce((sum,b) => sum + volume(b),0);
  const room = volume(v) - obstacles(v).reduce((sum,b) => sum + volume(b),0);
  const centre = (k: Axis) => weight ? placed.reduce((sum,b) => sum + b.weight * (b[k] + b[SIZE[k]] / 2),0) / weight : null;
  const x = centre('x'), y = centre('y'), cells = 10, floor = new Set<number>();
  for (const b of placed) if (b.z < 1) for (let i = Math.round(b.x / cells); i < Math.round((b.x + b.l) / cells); i++) for (let j = Math.round(b.y / cells); j < Math.round((b.y + b.w) / cells); j++) floor.add(i * 1000 + j);
  return {weight,volume:used / 1e6,room:room / 1e6,volumePct:used / room * 100,weightPct:v.payload ? weight / v.payload * 100 : 0,
    floorPct:Math.min(100,floor.size * cells * cells / (v.l * v.w) * 100),length:placed.reduce((max,b) => Math.max(max,b.x + b.l),0),x,y,axles:axleLoad(placed,v)};
}
