// Da carga escrita pela pessoa ao plano: unidades, avisos e instruções.
import {deckOf, hasTrailer, onDeck, packBoth, trailerOf, trainOf} from './decks';
import {blocked, lying, measure, zonesOf, type Box} from './pack';
import type {Goods, Left, Load, Placed, Reason, Stage, Temp, Unit, Vehicle} from './types';

export const MAX_UNITS = 600;
export const REASONS: Record<Reason,string> = {
  temp:'Precisa de frio e este veículo não tem uma zona a essa temperatura',
  size:'Não cabe neste veículo, em nenhuma posição permitida', door:'Não passa na porta', weight:'Passava o peso máximo do veículo',
  space:'Já não há lugar que cumpra as regras', adr:'O ADR não deixa ir no mesmo veículo que o resto', mix:'Não pode viajar com o resto: alimentos e químicos vão separados', manual:'Retirado à mão'
};
export const goodsMap = (goods: Goods[]) => new Map(goods.map(g => [g.id,g]));
export const TEMP_NAMES: Record<Temp,string> = {seco:'Seco',fresco:'Fresco',congelado:'Congelado'};
// Que medida é o eixo de um cilindro. Só conta como redondo se as outras duas forem iguais.
export const roundOf = (g: Pick<Goods,'kind' | 'l' | 'w' | 'h'>): 0 | 2 | undefined => g.kind === 'tubo' && g.w === g.h ? 0 : (g.kind === 'rolo' || g.kind === 'bidao') && g.l === g.w ? 2 : undefined;
// As zonas podem mudar de carga para carga, quando a divisória é móvel.
export const fitted = (v: Vehicle, load: Pick<Load,'zones' | 'solo'>): Vehicle => load.zones || load.solo && v.trailer ? {...v,...(load.zones ? {zones:load.zones} : {}),...(load.solo ? {trailer:null} : {})} : v;
export function unitsOf(load: Pick<Load,'lines' | 'stops'>, goods: Map<string,Goods>, picks = false): Unit[] {
  return load.lines.flatMap(line => {
    const g = goods.get(line.goodsId);
    if (!g || Boolean(line.pick) !== picks) return [];
    const round = roundOf(g);
    const stop = Math.max(0,load.stops.findIndex(s => s.id === line.stopId));
    return Array.from({length:line.qty},(_,i) => ({key:`${line.id}-${i}`,goodsId:g.id,name:g.name,stopId:load.stops[stop]?.id ?? '',stop,family:g.family,
      l:g.l,w:g.w,h:g.h,weight:g.weight,maxTop:g.fragile ? 0 : g.maxTop,turn:g.turn,tip:g.tip,
      ...(g.temp && g.temp !== 'seco' ? {temp:g.temp} : {}),...(g.kind === 'canto' && g.cut ? {cut:g.cut} : {}),...(round === undefined ? {} : {round}),...(g.adr ? {adr:g.adr} : {}),...(picks ? {pick:true} : {})}));
  });
}
// Num conjunto, as recolhas usam o espaço livre das duas caixas.
// Paragem a paragem: sai o que se entrega, entra o que se recolhe no espaço que ficou livre.
export function stagesOf(load: Pick<Load,'lines' | 'stops'>, v: Vehicle, goods: Map<string,Goods>, placed: Placed[], tries = 24): Stage[] {
  const picks = unitsOf(load,goods,true);
  if (!picks.length) return [];
  const out: Stage[] = [], taken: Placed[] = [];
  load.stops.forEach((s,i) => {
    const units = picks.filter(u => u.stop === i);
    if (!units.length) return;
    const fixed = [...placed.filter(b => b.stop > i),...taken];
    let result = packBoth({vehicle:v,units,fixed,budget:700,tries}), moves = false;
    // Sem caminho livre até à porta, tenta com a hipótese de desviar carga.
    if (result.left.length) { const loose = packBoth({vehicle:v,units,fixed,respect:false,budget:700,tries}); if (loose.left.length < result.left.length) { result = loose; moves = true; } }
    const now = result.placed.filter(b => !fixed.some(f => f.key === b.key));
    taken.push(...now); out.push({stopId:s.id,placed:now,left:result.left,moves});
  });
  return out;
}
// Muda sempre que muda alguma coisa que altera a arrumação.
export function signature(load: Load, raw: Vehicle, goods: Map<string,Goods>) {
  const v = fitted(raw,load);
  const text = JSON.stringify([v.l,v.w,v.h,v.payload,v.gap,v.door,v.doorW,v.doorH,v.arches,v.front,v.rear,v.zones?.length ? v.zones : v.temp ?? 'seco',load.respect,load.aside,load.stops.map(s => s.id),
    load.lines.map(n => { const g = goods.get(n.goodsId); return [n.id,n.qty,n.stopId,n.pick ? 1 : 0,g && [g.l,g.w,g.h,g.weight,g.turn,g.tip,g.fragile,g.maxTop,g.name,g.family,g.temp ?? 'seco',g.kind === 'canto' ? g.cut : null,roundOf(g) ?? -1,...(g.adr ? [[g.adr.un,g.adr.label,g.adr.sub,g.adr.lq ? 1 : 0]] : [])]]; }),
    ...(load.style && load.style !== 'normal' ? [load.style] : []),...(hasTrailer(v,load) ? [v.trailer!.l,v.trailer!.w,v.trailer!.h,v.trailer!.payload,v.trailer!.doorW,v.trailer!.doorH,v.trailer!.front,v.trailer!.rear,v.trailer!.centre,v.trailer!.hitch,v.trailer!.temp ?? 'seco',v.train ?? 0] : [])]);
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = hash * 33 + text.charCodeAt(i) >>> 0;
  return hash.toString(36) + '-' + text.length;
}
export interface Notice { tone: 'red' | 'amber'; title: string; text: string }
const kg = (n: number) => Math.round(n).toLocaleString('pt-PT') + ' kg';
export function notices(placed: Placed[], v: Vehicle): Notice[] {
  if (!placed.length) return [];
  const m = measure(placed,v), out: Notice[] = [], [front,rear] = axleNames(v);
  if (m.weight > v.payload) out.push({tone:'red',title:'Peso a mais',text:`A carga pesa ${kg(m.weight)} e o veículo leva ${kg(v.payload)}.`});
  for (const [name,a] of [[front,m.axles.front],[rear,m.axles.rear]] as const) {
    if (a.max && a.total > a.max) out.push({tone:'red',title:`${name}: peso a mais`,text:`Fica com ${kg(a.total)}, o limite é ${kg(a.max)}.`});
    else if (a.load < -1 && a.load < (a.load - a.total) * .2) out.push({tone:'amber',title:`${name}: pouco peso`,text:'A carga está muito atrás e alivia este eixo.'});
  }
  const offset = (m.y! / v.w - .5) * 100;
  if (Math.abs(offset) > 6) out.push({tone:'amber',title:`Mais peso do lado ${offset < 0 ? 'esquerdo' : 'direito'}`,text:`O centro da carga está ${Math.round(Math.abs(offset) * v.w / 100)} cm fora do meio.`});
  const trapped = blocked(placed,v);
  if (trapped.length) out.push({tone:'amber',title:trapped.length === 1 ? '1 volume tapado' : `${trapped.length} volumes tapados`,text:`«${trapped[0].inner.name}» sai antes de «${trapped[0].front.name}», que está à frente ou por cima.`});
  const rolls = placed.filter(b => lying(b));
  if (rolls.length) out.push({tone:'amber',title:'Calçar o que rola',text:`${rolls.length === 1 ? 'Há 1 volume redondo deitado' : `Há ${rolls.length} volumes redondos deitados`}. Ponha calços dos dois lados de cada camada.`});
  return out;
}
// Avisos das duas caixas e do conjunto.
export function allNotices(placed: Placed[], v: Vehicle): Notice[] {
  if (!v.trailer) return notices(placed,v);
  const train = trainOf(v,placed), out = ([0,1] as const).flatMap(d => notices(onDeck(placed,d),deckOf(v,d,placed)).map(n => ({...n,title:`${d ? 'Reboque' : 'Camião'}: ${n.title[0].toLowerCase() + n.title.slice(1)}`})));
  if (train && train.total > train.max) out.unshift({tone:'red',title:'Conjunto com peso a mais',text:`Camião e reboque ficam com ${kg(train.total)}, o limite é ${kg(train.max)}.`});
  return out;
}
export const axleNames = (v: Vehicle): [string,string] => v.body === 'trailer' ? [v.front.x < 0 ? 'Engate' : 'Eixo da frente','Eixos de trás'] : v.body === 'semi' ? ['Engate do trator','Eixos do reboque'] : ['Eixo da frente','Eixo de trás'];

// Explica o lugar como se fala no armazém. Esquerda e direita são as de quem olha da porta de trás para a cabina.
export function where(box: Box & {deck?: 1}, all: (Box & {deck?: 1})[], raw: Vehicle): string {
  const both = Boolean(raw.trailer), v = both && box.deck ? trailerOf(raw) : raw, placed = both ? onDeck(all,box.deck ?? 0) : all;
  const parts: string[] = [], near = (a: number, b: number) => Math.abs(a - b) <= 3 + v.gap;
  parts.push(near(box.x,0) ? v.body === 'trailer' ? 'encostado à frente' : 'encostado à cabina' : near(box.x + box.l,v.l) ? 'junto à porta de trás' : `a ${Math.round(box.x)} cm da ${v.body === 'trailer' ? 'frente' : 'cabina'}`);
  const zones = zonesOf(v);
  if (zones.length > 1) parts.unshift(`zona ${TEMP_NAMES[(zones.find(z => box.x + box.l / 2 < z.to) ?? zones[0]).temp].toLowerCase()}`);
  parts.push(near(box.y,0) ? 'lado esquerdo' : near(box.y + box.w,v.w) ? 'lado direito' : Math.abs(box.y + box.w / 2 - v.w / 2) < 12 ? 'ao meio' : `a ${Math.round(box.y)} cm da esquerda`);
  const under = [...new Set(placed.filter(p => p.key !== box.key && Math.abs(p.z + p.h - box.z) < 1 && p.x < box.x + box.l && p.x + p.l > box.x && p.y < box.y + box.w && p.y + p.w > box.y).map(p => p.name))];
  parts.push(box.z < 1 ? 'no chão' : under.length ? `em cima de ${under.join(' e ')}` : `a ${Math.round(box.z)} cm do chão`);
  if (both) parts.unshift(box.deck ? 'no reboque' : 'no camião');
  const text = parts.join(', ');
  return text[0].toUpperCase() + text.slice(1);
}
export function poseText(box: Placed): string {
  if (box.spin !== undefined) return ['Ao comprido','Rodado um quarto de volta','Rodado meia volta','Rodado três quartos de volta'][box.spin];
  if (box.round === 0) return box.axes[2] === 0 ? 'Ao alto' : box.axes[0] === 0 ? 'Ao comprido' : 'Atravessado';
  if (box.axes[2] !== 2) return 'Deitado';
  return box.axes[0] === 1 ? 'Rodado' : 'Ao comprido';
}
export interface Group { goodsId: string; stopId: string; name: string; count: number; from: number; to: number; first: Placed }
// Volumes iguais e seguidos carregam-se como um só passo.
export function groups(order: Placed[]): Group[] {
  const out: Group[] = [];
  order.forEach((b,i) => {
    const last = out.at(-1);
    if (last && last.goodsId === b.goodsId && last.stopId === b.stopId && last.first.deck === b.deck) { last.count++; last.to = i + 1; }
    else out.push({goodsId:b.goodsId,stopId:b.stopId,name:b.name,count:1,from:i + 1,to:i + 1,first:b});
  });
  return out;
}
export function leftGroups(left: Left[]) {
  const out = new Map<string,{goodsId: string; stopId: string; reason: Reason; count: number; keys: string[]}>();
  for (const x of left) {
    const id = [x.goodsId,x.stopId,x.reason].join('|'), row = out.get(id) ?? {goodsId:x.goodsId,stopId:x.stopId,reason:x.reason,count:0,keys:[]};
    row.count++; row.keys.push(x.key); out.set(id,row);
  }
  return [...out.values()];
}
