// A volta enquanto acontece: atrasos, horas novas e o que fazer quando o dia muda.
import {minuteAt as minute, roadMinutes, roadRate, stopMinutes, stopRate, toMin, toTime, type Pace} from './clock';
import {packBoth} from './decks';
import {isHeavy} from './day';
import {fitted, unitsOf} from './plan';
import {extraMinutes, placeOf} from './places';
import {legOf, type Roads} from './roads';
import {distance, readSpot, ROAD, type Spot} from './route';
import type {Goods, Load, Order, Place, Placed, Stop, Vehicle} from './types';

export interface World { depot: Spot | null; pace: Pace; places: Place[]; roads?: Roads; end: string }
const GUESS = 12, STEER = 270, REST = 45, RELOAD = 15;
export const LATE = 15; // a partir daqui vale a pena avisar
const travel = (w: World, a: Spot | null, b: Spot | null) => { const known = a && b ? legOf(w.roads,a,b) : undefined; if (known) return known.min ?? roadMinutes(known.km); return roadMinutes(a && b ? distance(a,b) * ROAD * w.pace.km : a === b ? 0 : GUESS); };
const units = (l: Pick<Load,'lines'>, stopId: string) => l.lines.filter(x => x.stopId === stopId).reduce((s,x) => s + x.qty,0);
const work = (w: World, l: Pick<Load,'lines'>, s: Stop) => (s.service ?? Math.max(3,stopMinutes(units(l,s.id)) + (n => n ? extraMinutes(n,units(l,s.id)) : 0)(placeOf(w.places,s)))) * stopRate(w.pace,units(l,s.id));
export interface Next { stop: Stop; eta: number; leave: number; wait: number; late: number; miss: number } // late = minutos depois do combinado; miss = depois da janela
// Encadeia as paragens a partir de um sítio e de uma hora. depotFirst = passa primeiro pelo armazém.
export function chain(w: World, l: Load, v: Vehicle, stops: Stop[], from: {spot: Spot | null; at: number; wheel?: number; there?: boolean}, depotBefore = -1): {next: Next[]; back: number; drive: number} {
  let now = from.at, spot = from.spot, wheel = from.wheel ?? 0, driven = 0; const next: Next[] = [], heavy = isHeavy(v);
  const go = (to: Spot | null) => { const m = travel(w,spot,to) * roadRate(w.pace,now); if (heavy && wheel + m > STEER) { now += REST; wheel = 0; } wheel += m; now += m; driven += m; spot = to; };
  stops.forEach((stop,i) => {
    if (i === depotBefore) { go(w.depot); now += RELOAD; }
    if (!(i === 0 && from.there)) go(readSpot(stop.address));
    const open = toMin(stop.from), shut = toMin(stop.to), told = toMin(stop.eta), eta = i === 0 && from.there ? now : Math.max(now,open ?? 0);
    next.push({stop,eta,leave:eta + work(w,l,stop),wait:eta - now,late:told === null ? 0 : Math.max(0,eta - told),miss:shut === null ? 0 : Math.max(0,eta - shut)});
    now = next.at(-1)!.leave;
  });
  go(w.depot);
  return {next,back:now,drive:driven};
}
export interface Live { load: Load; done: number; total: number; next: Next[]; back: number; delay: number; state: 'waiting' | 'late' | 'ok' | 'back' | 'risk'; last: string; at: 'stop' | 'road' | 'base'; gps?: boolean }
// Onde vai uma volta agora, pelo que o motorista já marcou. Entre marcações não se sabe a posição: estima-se.
// fix = última posição partilhada pelo motorista: vale se for mais recente do que a última marcação e tiver menos de 20 minutos.
export interface Fix { spot: Spot; at: string }
export const FRESH = 20;
export function liveOf(w: World, l: Load, v: Vehicle, now: number, fix?: Fix): Live {
  const done = l.stops.filter(s => s.proof), rest = l.stops.filter(s => !s.proof), last = done.filter(s => s.left).sort((a,b) => a.left!.localeCompare(b.left!)).at(-1), here = rest.find(s => s.arrived);
  if (l.state !== 'out') {
    const start = toMin(l.start) ?? toMin(rest[0]?.eta) ?? now, r = chain(w,l,v,l.stops,{spot:w.depot,at:Math.max(start,Math.min(now,1440))}), delay = Math.max(0,now - start);
    return {load:l,done:0,total:l.stops.length,next:r.next,back:r.back,delay,state:r.next.some(n => n.miss > 0) ? 'risk' : delay > LATE ? 'late' : 'waiting',last:'',at:'base'};
  }
  const order = here ? [here,...rest.filter(s => s !== here)] : rest, since = last?.left ?? l.left, spot = here ? readSpot(here.address) : last ? readSpot(last.address) : w.depot;
  const seen = !here && fix && fix.at > (since ?? '') && now - minute(fix.at) <= FRESH && now >= minute(fix.at) - 1 ? fix : undefined;
  const from = seen ? {spot:seen.spot,at:minute(seen.at),there:false} : {spot,at:here ? minute(here.arrived!) : since ? minute(since) : now,there:Boolean(here)}, r = chain(w,l,v,order,from);
  // O relógio já passou da hora calculada: empurra tudo o que falta.
  const expected = here ? r.next[0]?.leave : r.next[0]?.eta ?? r.back, push = Math.max(0,now - (expected ?? now));
  const next = push ? chain(w,l,v,order,{...from,at:from.at + push}) : r, delay = Math.max(0,...next.next.map(n => n.late));
  const shown = here && push ? next.next.map((n,i) => i ? n : {...n,eta:minute(here.arrived!),late:Math.max(0,minute(here.arrived!) - (toMin(here.eta) ?? 1e4)),miss:0}) : next.next;
  return {load:l,done:done.length,total:l.stops.length,next:shown,back:next.back,delay,state:!rest.length ? 'back' : shown.some(n => n.miss > 0) ? 'risk' : delay > LATE ? 'late' : 'ok',last:here ? `Em ${here.name} desde as ${toTime(minute(here.arrived!))}` : last ? `Saiu de ${last.name} às ${toTime(minute(last.left!))}` : since ? `Saiu da base às ${toTime(minute(since))}` : '',at:here ? 'stop' : 'road',...(seen ? {gps:true} : {})};
}
export interface Replan { stops: Stop[]; next: Next[]; back: number; score: number; moves: number; warn: {stop: Stop; from: string; to: string; miss: number}[] }
// O que fica à frente ou por cima do que sai primeiro, se a ordem mudar com a carga já arrumada.
export function shuffled(l: Load, order: Stop[]) {
  const rank = new Map(order.map((s,i) => [s.id,i])), left = (l.plan?.placed ?? []).filter(b => rank.has(b.stopId));
  const over = (a: Placed, b: Placed) => (a.deck ?? 0) === (b.deck ?? 0) && Math.min(a.y + a.w,b.y + b.w) - Math.max(a.y,b.y) > 1 && (a.x >= b.x + b.l - 1 && Math.min(a.z + a.h,b.z + b.h) - Math.max(a.z,b.z) > 1 || Math.abs(b.z + b.h - a.z) < 1 && Math.min(a.x + a.l,b.x + b.l) - Math.max(a.x,b.x) > 1);
  return new Set(left.flatMap(b => left.filter(a => rank.get(a.stopId)! > rank.get(b.stopId)! && over(a,b)).map(a => a.key))).size;
}
const score = (r: ReturnType<typeof chain>, moves: number, end: number) => r.next.reduce((s,n) => s + n.miss * 12 + n.late,0) + r.drive + moves * 1.5 + Math.max(0,r.back - end) * 4;
function sum(w: World, l: Load, v: Vehicle, stops: Stop[], from: Parameters<typeof chain>[4], depotBefore = -1): Replan {
  const r = chain(w,l,v,stops,from,depotBefore), moves = shuffled(l,stops);
  return {stops,next:r.next,back:r.back,score:score(r,moves,toMin(w.end) ?? 1080),moves,warn:r.next.filter(n => n.miss > 0 || n.stop.eta && Math.abs(n.eta - toMin(n.stop.eta)!) >= LATE).map(n => ({stop:n.stop,from:n.stop.eta ?? '',to:toTime(n.eta),miss:Math.round(n.miss)}))};
}
// Refaz o que falta: a mesma ordem com horas novas e, se compensar, uma ordem melhor.
export function replan(w: World, l: Load, v: Vehicle, now: number, delay = 0): {same: Replan; better: Replan | null} {
  const live = liveOf(w,l,v,now), here = l.stops.find(s => s.arrived && !s.proof), rest = live.next.map(n => n.stop), last = l.stops.filter(s => s.left).sort((a,b) => a.left!.localeCompare(b.left!)).at(-1);
  // A meio da estrada não se sabe a posição: conta-se do último sítio marcado, com a hora que falta para o próximo.
  const spot = here ? readSpot(here.address) : last ? readSpot(last.address) : w.depot, at = here ? now + delay : Math.max(now - (rest[0] ? travel(w,spot,readSpot(rest[0].address)) * roadRate(w.pace,now) : 0),minuteOf(last?.left ?? l.left,now)) + delay, from = {spot,at,there:Boolean(here)};
  const same = sum(w,l,v,rest,from), fixed = here ? [rest[0]] : [], free = rest.slice(fixed.length);
  let best = same;
  const visit = (order: Stop[]) => { const r = sum(w,l,v,[...fixed,...order],from); if (r.score < best.score - .01) best = r; };
  if (free.length <= 6) { const turn = (done: Stop[], left: Stop[]) => { if (!left.length) visit(done); else left.forEach((s,i) => turn([...done,s],[...left.slice(0,i),...left.slice(i + 1)])); }; turn([],free); }
  else for (let moved = true, order = free; moved;) { moved = false; for (let i = 0; i < order.length && !moved; i++) for (let j = 0; j < order.length && !moved; j++) if (i !== j) { const n = [...order]; n.splice(j,0,...n.splice(i,1)); const was: number = best.score; visit(n); if (best.score < was - .01) { order = n; moved = true; } } }
  // Trocar a ordem só vale se poupar tempo que se note.
  return {same,better:same.score - best.score > 5 && best !== same ? best : null};
}
const minuteOf = (iso: string | undefined, now: number) => iso ? minute(iso) : now;
export interface Rescue { load: Load; plan: Replan; at: number; depot: boolean; room: boolean }
// Entrega urgente: em que volta entra melhor, passando pelo armazém para a carregar. Só onde couber.
export function urgent(w: (id: string) => World, o: Order, runs: {load: Load; v: Vehicle}[], goods: Map<string,Goods>, now: number): Rescue[] {
  const out: Rescue[] = [];
  for (const {load:l,v} of runs) {
    const base = replan(w(v.id),l,v,now).same, here = l.stops.find(s => s.arrived && !s.proof), rest = base.stops, stop: Stop = {id:'urgente',name:o.name,address:o.address,from:o.from,to:o.to,orderId:o.id}, lines = o.lines.map(x => ({...x,id:'u_' + x.id,stopId:stop.id})), plus: Load = {...l,lines:[...l.lines,...lines]};
    const gone = l.state === 'out', last = l.stops.filter(s => s.left).sort((a,b) => a.left!.localeCompare(b.left!)).at(-1), spot = here ? readSpot(here.address) : last ? readSpot(last.address) : w(v.id).depot, from = {spot,at:here ? now : Math.max(now - (rest[0] && gone ? travel(w(v.id),spot,readSpot(rest[0].address)) : 0),minuteOf(last?.left ?? l.left,now)),there:Boolean(here)};
    let best: Rescue | null = null;
    for (let i = here ? 1 : 0; i <= rest.length; i++) {
      const order = [...rest.slice(0,i),stop,...rest.slice(i)], plan = sum(w(v.id),plus,v,order,gone ? from : {...from,at:Math.max(now,toMin(l.start) ?? now)},gone ? i : -1);
      if (best && plan.score >= best.plan.score) continue;
      const ahead = new Set(order.slice(i).map(s => s.id)), aboard = (l.plan?.placed ?? []).filter(b => ahead.has(b.stopId)), units = unitsOf({stops:[stop],lines},goods);
      best = {load:l,plan,at:i,depot:gone,room:!packBoth({vehicle:fitted(v,l),units,fixed:aboard.map(b => ({...b})),respect:false,budget:300,tries:8}).left.length};
    }
    if (best) out.push({...best,plan:{...best.plan,score:best.plan.score - base.score}});
  }
  return out.sort((a,b) => Number(b.room) - Number(a.room) || a.plan.score - b.plan.score);
}
// Avaria: o que falta passa para outro veículo, que vai buscar a carga onde o primeiro parou.
export function takeover(w: World, l: Load, to: Vehicle, goods: Map<string,Goods>, now: number, at: Spot | null): {fits: boolean; meet: number; plan: Replan; stops: Stop[]} {
  const stops = l.stops.filter(s => !s.proof).map(s => ({...s,arrived:undefined})), ids = new Set(stops.map(s => s.id)), lines = l.lines.filter(x => ids.has(x.stopId)), count = lines.filter(x => !x.pick).reduce((s,x) => s + x.qty,0);
  const units = unitsOf({stops,lines},goods), meet = now + 10 + travel(w,w.depot,at) * roadRate(w.pace,now), ready = meet + 10 + count * .8;
  const fake: Load = {...l,stops,lines,plan:null};
  let best = sum(w,fake,to,stops,{spot:at,at:ready});
  if (stops.length <= 6) { const turn = (done: Stop[], left: Stop[]) => { if (!left.length) { const r = sum(w,fake,to,done,{spot:at,at:ready}); if (r.score < best.score) best = r; } else left.forEach((s,i) => turn([...done,s],[...left.slice(0,i),...left.slice(i + 1)])); }; turn([],stops); }
  const ranked = unitsOf({stops:best.stops,lines},goods);
  return {fits:!packBoth({vehicle:to,units:ranked.length ? ranked : units,budget:900,tries:24}).left.length,meet,plan:best,stops:best.stops};
}
// Mensagem pronta a enviar a quem espera. Só a pessoa a envia.
export const warning = (w: Replan['warn'][number], company: string) => `Bom dia. A sua entrega${company ? ` da ${company}` : ''} ${w.from ? `estava prevista para as ${w.from} e ` : ''}passa para perto das ${w.to}.${w.miss ? ' Diga-nos, por favor, se ainda pode receber a essa hora.' : ''} Obrigado.`;
